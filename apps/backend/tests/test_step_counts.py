"""단계가 열린 횟수의 하루 합계(2026-12-26 · 보고서 추가 5) — 더하는 것은 횟수뿐이고, 누가 · 무엇은 담을 칸이 없다."""
from __future__ import annotations

import re
from datetime import timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models.step_count import StepCount
from app.services import latency
from app.services import step_counts as service

URL = "/api/v1/metrics/step"
ADMIN = {"X-Admin-Token": "step-test"}


@pytest.fixture()
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    sessions = sessionmaker(bind=engine)
    Base.metadata.create_all(engine)

    def dependency():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = dependency
    monkeypatch.setenv("ADMIN_TOKEN", "step-test")
    with TestClient(app) as c:
        yield c, engine
    app.dependency_overrides.pop(get_db, None)
    engine.dispose()


def _rows(engine) -> list[tuple]:
    with sessionmaker(bind=engine)() as db:
        return [(r.day, r.step, r.n) for r in db.query(StepCount).order_by(StepCount.step)]


def test_opening_a_step_adds_one_to_the_day(client):
    c, engine = client
    for step in ("q-matched", "q-matched", "page-fit", "q-matched"):
        r = c.post(URL, json={"step": step})
        assert (r.status_code, r.content) == (204, b"")
    assert _rows(engine) == [(service.today_kst(), "page-fit", 1), (service.today_kst(), "q-matched", 3)]


def test_the_table_has_no_place_for_a_person_or_a_building():
    assert set(StepCount.__table__.columns.keys()) == {"day", "step", "n"}


@pytest.mark.parametrize("body", [
    {"step": "page-fit", "building_id": "1120011400106560103-1"}, {"step": "page-fit", "user": "a@b.c"},
    {"step": "page-fit", "at": "2026-12-26T10:00:00"}, {"step": "x" * 33}, {},
])
def test_anything_besides_the_name_is_refused(client, body):
    c, engine = client
    assert c.post(URL, json=body).status_code == 422
    assert _rows(engine) == []


def test_unknown_names_are_dropped_quietly(client):
    c, engine = client
    assert c.post(URL, json={"step": "page-fit/1120011400106560103"}).status_code == 204
    assert _rows(engine) == []


def test_counting_never_breaks_the_screen_without_the_table(client):
    """배포는 자동이고 마이그레이션은 수동이다 — 표가 생기기 전에도 화면은 그대로여야 한다."""
    c, engine = client
    StepCount.__table__.drop(engine)
    assert c.post(URL, json={"step": "page-fit"}).status_code == 204
    r = c.get("/api/v1/admin/steps", headers=ADMIN)
    assert r.status_code == 200
    assert (r.json()["ready"], r.json()["counts"]["page-fit"][-1]) == (False, 0)


def test_admin_reads_the_days_in_order(client):
    c, engine = client
    today = service.today_kst()
    with sessionmaker(bind=engine)() as db:
        db.add_all([StepCount(day=today, step="q-start", n=5), StepCount(day=today - timedelta(days=2), step="q-start", n=2),
                    StepCount(day=today - timedelta(days=9), step="q-start", n=100)])
        db.commit()
    got = c.get("/api/v1/admin/steps?days=3", headers=ADMIN).json()
    assert got["ready"] is True
    assert got["days"] == [(today - timedelta(days=i)).isoformat() for i in (2, 1, 0)]
    assert got["counts"]["q-start"] == [2, 0, 5]
    assert set(got["counts"]) == set(service.STEPS)
    assert "사람 수가 아닙니다" in got["note"]
    assert len(c.get("/api/v1/admin/steps?days=9999", headers=ADMIN).json()["days"]) == service.MAX_DAYS


def test_counting_is_not_part_of_the_api_latency_kpi(client):
    """화면이 기다리지 않는 요청이다 — DB 를 깨우는 시간이 KPI② p95 에 섞이면 안 된다."""
    c, _ = client
    latency.reset()
    c.post(URL, json={"step": "page-fit"})
    assert [r["route"] for r in latency.summary()["routes"]] == []


def test_names_match_the_frontend_list():
    """갈리면 화면이 보낸 이름이 조용히 버려진다 — 숫자가 0 인 까닭을 아무도 모른다."""
    src = (Path(__file__).resolve().parents[2] / "frontend" / "src" / "lib" / "stepCount.ts").read_text(encoding="utf-8")
    assert re.findall(r'^\s+"([a-z-]+)": ', src, flags=re.M) == list(service.STEPS)
