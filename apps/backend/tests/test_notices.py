"""공지사항(2026-12-11) — 읽기는 누구나, 쓰기 · 고치기 · 지우기는 관리자 · 운영자(ADMIN_TOKEN)만.

헤더 없음 · 오답 · 서버 미설정 403 은 tests/test_admin_guard.py 가 `/admin/notices` 까지 함께 본다(라우트를 뽑아 순회).
여기서는 그 밖의 계약을 고정한다 — 표가 없을 때의 읽기 · 쓰기, 순서, 올린 날, 「중개」 문구, 시드 == 마이그레이션.
"""
from __future__ import annotations

from datetime import date

import pytest
from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.db import Base, get_db
from app.main import app
from app.models.notice import Notice
from app.services import notices as service
from tests.test_migration import _alembic_config

TOKEN = "notice-test"
ADMIN = {"X-Admin-Token": TOKEN}
NEW = {"tag": "점검", "title": "12월 15일 새벽 점검", "body": "새벽 2시부터 30분간 지도가 멈출 수 있습니다.\n\n점검이 끝나면 그대로 이어서 쓰면 됩니다."}


@pytest.fixture()
def client(monkeypatch):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    sessions = sessionmaker(bind=engine)
    Base.metadata.create_all(engine)

    def dependency():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = dependency
    monkeypatch.setenv("ADMIN_TOKEN", TOKEN)
    with TestClient(app) as c:
        yield c, engine
    app.dependency_overrides.pop(get_db, None)
    engine.dispose()


def test_reading_needs_no_login_or_token_and_starts_empty_on_a_fresh_table(client):
    c, _ = client
    r = c.get("/api/v1/notices")
    assert r.status_code == 200
    assert r.json() == {"items": [], "source": "db"}


def test_only_admin_token_can_write(client, monkeypatch):
    c, _ = client
    assert c.post("/api/v1/admin/notices", json=NEW).status_code == 403
    assert c.post("/api/v1/admin/notices", json=NEW, headers={"X-Admin-Token": "wrong"}).status_code == 403
    # 일반 로그인 토큰(창업자 · 건물주)으로는 쓸 수 없다 — 관리자 토큰만 본다
    assert c.post("/api/v1/admin/notices", json=NEW, headers={"Authorization": "Bearer user-token"}).status_code == 403
    # 공개 경로에는 쓰기가 없다
    assert c.post("/api/v1/notices", json=NEW).status_code == 405
    monkeypatch.delenv("ADMIN_TOKEN")
    assert c.post("/api/v1/admin/notices", json=NEW, headers=ADMIN).status_code == 403   # fail-closed
    assert c.get("/api/v1/notices").json()["items"] == []


def test_admin_creates_edits_and_deletes_and_order_is_pinned_then_latest(client, monkeypatch):
    c, _ = client
    monkeypatch.setattr(service, "today_kst", lambda: date(2026, 12, 12))
    first = c.post("/api/v1/admin/notices", json=NEW, headers=ADMIN)
    assert first.status_code == 201
    made = first.json()
    assert made["date"] == "2026-12-12" and made["tag"] == "점검" and made["pinned"] is False
    assert made["body"] == ["새벽 2시부터 30분간 지도가 멈출 수 있습니다.", "점검이 끝나면 그대로 이어서 쓰면 됩니다."]

    monkeypatch.setattr(service, "today_kst", lambda: date(2026, 12, 13))
    later = c.post("/api/v1/admin/notices", json={"tag": "업데이트", "title": "  새 기능  ", "body": "내용"}, headers=ADMIN).json()
    assert later["title"] == "새 기능"
    pinned = c.post("/api/v1/admin/notices", json={**NEW, "title": "고정 공지", "pinned": True}, headers=ADMIN).json()
    assert [n["id"] for n in c.get("/api/v1/notices").json()["items"]] == [pinned["id"], later["id"], made["id"]]

    # 고치기 — 올린 날은 그대로
    monkeypatch.setattr(service, "today_kst", lambda: date(2026, 12, 20))
    edited = c.patch(f"/api/v1/admin/notices/{made['id']}", json={"title": "점검 시간 변경", "pinned": True}, headers=ADMIN)
    assert edited.status_code == 200
    assert edited.json()["title"] == "점검 시간 변경" and edited.json()["pinned"] is True and edited.json()["date"] == "2026-12-12"
    assert c.patch(f"/api/v1/admin/notices/{made['id']}", json={"title": "x"}).status_code == 403

    assert c.delete(f"/api/v1/admin/notices/{later['id']}").status_code == 403
    assert c.delete(f"/api/v1/admin/notices/{later['id']}", headers=ADMIN).status_code == 204
    assert c.delete(f"/api/v1/admin/notices/{later['id']}", headers=ADMIN).status_code == 404
    assert c.patch("/api/v1/admin/notices/nope", json={"title": "x"}, headers=ADMIN).status_code == 404
    assert [n["title"] for n in c.get("/api/v1/notices").json()["items"]] == ["고정 공지", "점검 시간 변경"]


@pytest.mark.parametrize("body", [
    {**NEW, "tag": "광고"},                       # 정해진 분류만
    {**NEW, "title": "   "},                      # 빈 제목
    {**NEW, "title": "가" * 81},                  # 제목 80자
    {**NEW, "body": "가" * 2001},                 # 본문 2000자
    {**NEW, "date": "2026-01-01"},                # 올린 날은 서버가 정한다 — 받은 척하지 않는다
])
def test_invalid_input_is_rejected(client, body):
    c, _ = client
    assert c.post("/api/v1/admin/notices", json=body, headers=ADMIN).status_code == 422
    assert c.get("/api/v1/notices").json()["items"] == []


def test_brokerage_wording_only_in_negative_form(client):
    c, _ = client
    bad = c.post("/api/v1/admin/notices", json={**NEW, "body": "이제 상가 중개 서비스를 시작합니다."}, headers=ADMIN)
    assert bad.status_code == 422 and "부정문" in bad.json()["detail"]
    assert c.post("/api/v1/admin/notices", json={**NEW, "title": "중개 수수료 안내"}, headers=ADMIN).status_code == 422
    ok = c.post("/api/v1/admin/notices", json={**NEW, "body": "PlaceOS 는 부동산 중개를 하지 않습니다.\n중개업체가 아닙니다."}, headers=ADMIN)
    assert ok.status_code == 201
    assert c.patch(f"/api/v1/admin/notices/{ok.json()['id']}", json={"body": "중개해 드립니다"}, headers=ADMIN).status_code == 422


def test_without_the_table_reading_serves_seed_and_writing_is_503(client):
    c, engine = client
    Notice.__table__.drop(engine)
    r = c.get("/api/v1/notices")
    assert r.status_code == 200
    assert r.json() == {"items": list(service.SEED), "source": "seed"}
    for method, path, body in (("POST", "/api/v1/admin/notices", NEW), ("PATCH", "/api/v1/admin/notices/pilot-terms", {"title": "x"}),
                               ("DELETE", "/api/v1/admin/notices/pilot-terms", None)):
        res = c.request(method, path, json=body, headers=ADMIN)
        assert res.status_code == 503 and "준비 중" in res.json()["detail"], (method, res.text)


def test_seed_matches_the_rows_the_migration_inserts(tmp_path, monkeypatch):
    """표가 생기기 전(시드)과 뒤(마이그레이션이 넣은 세 건)의 화면이 같아야 한다 — 같은 id · 글자 · 순서."""
    url = f"sqlite:///{tmp_path / 'notices.db'}"
    monkeypatch.setattr(settings, "database_url", url, raising=False)
    command.upgrade(_alembic_config(url), "head")
    engine = create_engine(url)
    with sessionmaker(bind=engine)() as db:
        assert service.list_notices(db) == {"items": list(service.SEED), "source": "db"}
        assert db.execute(text("SELECT count(*) FROM notices")).scalar() == 3
    engine.dispose()


def test_seed_follows_the_wording_rules():
    for n in service.SEED:
        for t in (n["title"], *n["body"]):
            assert service.brokerage_wording_ok(t), t
            assert "Plan" not in t   # Plan 을 화면에서 숨긴 동안(2026-12-01) 공지에 쓰지 않는다
