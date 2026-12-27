"""방문자 현장 확인(2026-12-27 · 보고서 추가 1) — 셋 중 하나를 누른 횟수만 달마다 남는다. 누가 · 언제 · 어디서는 담을 칸이 없다."""
from __future__ import annotations

from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models.visit_check import VisitCheck
from app.services import floor_vacancy
from app.services import visit_checks as service

URL = "/api/v1/visits"
ADMIN = {"X-Admin-Token": "visit-test"}
PNU = "1120011400106560103"
UNITS = [{"building_id": f"{PNU}-1", "pnu": PNU, "floor": 1, "n": "성수동1가 656-103", "certainty": "probable"},
         {"building_id": f"{PNU}-1", "pnu": PNU, "floor": 3, "n": "성수동1가 656-103", "certainty": "confirmed"}]


@pytest.fixture()
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    sessions = sessionmaker(bind=engine)
    Base.metadata.create_all(engine)

    def dependency():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = dependency
    monkeypatch.setenv("ADMIN_TOKEN", "visit-test")
    monkeypatch.setattr(floor_vacancy, "load", lambda d: {"units": UNITS} if d == "seoulsup" else None)
    monkeypatch.setattr(floor_vacancy, "counts", lambda d: {"confirmed": 107, "probable": 18})
    monkeypatch.setattr(service, "today_kst", lambda: date(2026, 12, 27))
    with TestClient(app) as c:
        yield c, engine, monkeypatch
    app.dependency_overrides.pop(get_db, None)
    engine.dispose()


def _body(seen: str = "empty", floor: int = 1, **more) -> dict:
    return {"district_id": "seoulsup", "building_id": f"{PNU}-1", "floor": floor, "seen": seen, **more}


def test_pressing_adds_one_and_the_next_visitor_reads_it(client):
    c, _, _ = client
    assert c.get(f"{URL}/{PNU}-1").json() == {"ready": True, "floors": {}}
    c.post(URL, json=_body())
    got = c.post(URL, json=_body()).json()
    assert got == {"ready": True, "month": "2026-12", "floors": {"1": {"empty": {"n": 2, "last": "2026-12"}}}}
    # 자리 id(vfu-…-층) · 지번만 적어도 같은 땅이다
    for ref in (f"{PNU}-1", f"vfu-{PNU}-3", PNU):
        assert c.get(f"{URL}/{ref}").json()["floors"] == got["floors"]


def test_changing_the_answer_moves_the_count(client):
    """한 브라우저는 한 층에 한 명이다 — 고쳐 눌러도 둘이 되지 않는다. 달이 바뀌어 다시 가 봐도 그렇다."""
    c, engine, monkeypatch = client
    c.post(URL, json=_body("empty"))
    got = c.post(URL, json=_body("open", was={"seen": "empty", "month": "2026-12"})).json()
    assert got["floors"] == {"1": {"open": {"n": 1, "last": "2026-12"}}}
    monkeypatch.setattr(service, "today_kst", lambda: date(2027, 1, 3))
    got = c.post(URL, json=_body("open", was={"seen": "open", "month": "2026-12"})).json()
    assert (got["month"], got["floors"]) == ("2027-01", {"1": {"open": {"n": 1, "last": "2027-01"}}})
    # 없던 것을 뺐다고 해도 0 아래로 내려가지 않는다
    c.post(URL, json=_body("unsure", floor=3, was={"seen": "empty", "month": "2020-01"}))
    with sessionmaker(bind=engine)() as db:
        assert min(r.n for r in db.query(VisitCheck)) == 0


@pytest.mark.parametrize("change", [{"floor": 7}, {"building_id": "1120011400199999999-1"}, {"district_id": "nowhere"}])
def test_only_floors_on_the_vacant_list_are_taken(client, change):
    """화면에 보이는 빈 층만 받는다 — 지어낸 자리로 표가 자라지 않는다."""
    c, engine, _ = client
    assert c.post(URL, json={**_body(), **change}).status_code == 404
    with sessionmaker(bind=engine)() as db:
        assert db.query(VisitCheck).count() == 0


def test_the_table_has_no_place_for_a_person_a_place_or_a_time():
    assert set(VisitCheck.__table__.columns.keys()) == {"pnu", "floor", "seen", "month", "district_id", "n"}


@pytest.mark.parametrize("more", [
    {"name": "김철수"}, {"memo": "문이 잠겨 있었어요"}, {"photo": "data:image/png;base64,"}, {"lat": 37.5}, {"at": "2026-12-27T10:00:00"},
    {"seen": "closed"}, {"was": {"seen": "empty", "month": "2026-12", "id": "x"}}, {"was": {"seen": "empty", "month": "2026-13"}},
])
def test_anything_besides_the_three_answers_is_refused(client, more):
    c, engine, _ = client
    assert c.post(URL, json={**_body(), **more}).status_code == 422
    with sessionmaker(bind=engine)() as db:
        assert db.query(VisitCheck).count() == 0


def test_without_the_table_the_screen_does_not_ask(client):
    """배포는 자동이고 마이그레이션은 수동이다 — 표가 생기기 전에는 묻지 않을 뿐 나머지는 그대로 선다."""
    c, engine, _ = client
    VisitCheck.__table__.drop(engine)
    assert c.get(f"{URL}/{PNU}-1").json() == {"ready": False, "floors": {}}
    assert c.post(URL, json=_body()).status_code == 503
    r = c.get("/api/v1/admin/visits", headers=ADMIN)
    assert (r.status_code, r.json()["ready"], r.json()["districts"]) == (200, False, [])


def test_admin_sees_checked_floors_and_the_ones_to_fix(client):
    c, _, _ = client
    c.post(URL, json=_body("empty"))
    c.post(URL, json=_body("open"))
    c.post(URL, json=_body("unsure", floor=3))
    assert c.get("/api/v1/admin/visits").status_code in (401, 403)
    got = c.get("/api/v1/admin/visits", headers=ADMIN).json()
    assert "맞는지는 말하지 못합니다" in got["note"]
    [row] = got["districts"]
    assert (row["id"], row["vacant"], row["checked"], row["empty"], row["open"], row["unsure"]) == ("seoulsup", 125, 2, 1, 1, 1)
    assert row["wrong"] == [{"pnu": PNU, "floor": 1, "name": "성수동1가 656-103", "certainty": "probable",
                             "empty": {"n": 1, "last": "2026-12"}, "open": {"n": 1, "last": "2026-12"}}]


def test_a_visit_is_not_an_analysis_use():
    """계정과 잇지 않는다 — 사용량 계측(KPI③)도 걸지 않는다."""
    from app.api.deps import track_access
    routes = [r for r in app.routes if getattr(r, "path", "").startswith(URL)]
    assert len(routes) == 2
    assert all(d.call is not track_access for r in routes for d in r.dependant.dependencies)


def test_a_check_does_not_change_the_vacancy_verdict(client):
    """「영업 중이었어요」가 눌려도 확정 · 추정은 그대로다 — 따로 적을 뿐이다."""
    c, _, _ = client
    before = [dict(u) for u in UNITS]
    c.post(URL, json=_body("open", floor=3))
    assert UNITS == before and service.vacant_unit("seoulsup", f"{PNU}-1", 3)["certainty"] == "confirmed"
