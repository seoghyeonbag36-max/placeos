"""Q&A 게시판(2026-12-11) — 읽기는 누구나(비밀글은 쓴 사람만), 질문은 로그인한 사람, 답변은 관리자 · 운영자(ADMIN_TOKEN)만.

헤더 없음 · 오답 · 서버 미설정 403 은 tests/test_admin_guard.py 가 `/admin/qna` 까지 함께 본다(라우트를 뽑아 순회).
여기서는 그 밖의 계약을 고정한다 — 쓴 사람이 안 보이는 것, 비밀글, 지우기, 답변 문구, 하루 한도, 「내 질문만」과 쪽,
표가 없을 때의 읽기 · 쓰기, 탈퇴 시 파기. 외래키를 켠다(프로덕션 Neon 은 외래키를 본다 — 삭제 순서가 틀리면 여기서 먼저 운다).
"""
from __future__ import annotations

from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.db import Base, get_db
from app.main import app
from app.models.qna import QnaQuestion
from app.services import qna as service
from app.services.notices import BROKERAGE_RULE

TOKEN = "qna-test"
ADMIN = {"X-Admin-Token": TOKEN}
BASE = "/api/v1/qna"
ADMIN_BASE = "/api/v1/admin/qna"
ASK = {"title": "건물주 확인 매물은 어떻게 찾나요?", "body": "Page 에서 배지가 붙은 층만 보고 싶어요.\n\n거르는 방법이 있나요?"}


def _engine(with_qna_table: bool = True):
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_connection, _record):
        dbapi_connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    if not with_qna_table:
        with engine.begin() as conn:
            conn.execute(text(f"DROP TABLE {QnaQuestion.__tablename__}"))
    return engine


def _client(engine, monkeypatch):
    sessions = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def dependency():
        with sessions() as db:
            yield db

    app.dependency_overrides[get_db] = dependency
    monkeypatch.setenv("ADMIN_TOKEN", TOKEN)
    return TestClient(app)


@pytest.fixture()
def client(monkeypatch):
    engine = _engine()
    previous = app.dependency_overrides.get(get_db)
    with _client(engine, monkeypatch) as c:
        yield c
    if previous is None:
        app.dependency_overrides.pop(get_db, None)
    else:
        app.dependency_overrides[get_db] = previous
    engine.dispose()


@pytest.fixture()
def no_table_client(monkeypatch):
    engine = _engine(with_qna_table=False)
    previous = app.dependency_overrides.get(get_db)
    with _client(engine, monkeypatch) as c:
        yield c
    if previous is None:
        app.dependency_overrides.pop(get_db, None)
    else:
        app.dependency_overrides[get_db] = previous
    engine.dispose()


def _signup(c: TestClient, email: str) -> dict:
    r = c.post("/api/v1/auth/signup", json={"org_name": "Q&A 테스트", "email": email, "password": "hunter2hunter"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _ask(c: TestClient, who: dict, **overrides) -> dict:
    r = c.post(BASE, json={**ASK, **overrides}, headers=who)
    assert r.status_code == 201, r.text
    return r.json()


def test_reading_is_public_and_starts_empty(client):
    r = client.get(BASE)
    assert r.status_code == 200
    assert r.json() == {"items": [], "ready": True, "total": 0, "page": 1, "per_page": service.PER_PAGE}


def test_asking_needs_login_and_input_is_checked(client):
    assert client.post(BASE, json=ASK).status_code == 401
    a = _signup(client, "a@example.com")
    made = _ask(client, a)
    assert made["title"] == ASK["title"] and made["mine"] is True and made["secret"] is False
    assert made["body"] == ["Page 에서 배지가 붙은 층만 보고 싶어요.", "거르는 방법이 있나요?"]
    assert made["answered"] is False and made["answer"] == [] and made["answer_date"] is None
    # 모르는 칸 · 빈 칸 · 너무 긴 칸은 받지 않는다
    assert client.post(BASE, json={**ASK, "user_id": "x"}, headers=a).status_code == 422
    assert client.post(BASE, json={**ASK, "title": "   "}, headers=a).status_code == 422
    assert client.post(BASE, json={**ASK, "title": "가" * 101}, headers=a).status_code == 422
    assert client.post(BASE, json={**ASK, "body": "가" * 2001}, headers=a).status_code == 422
    # 잘못된 토큰은 익명으로 내리지 않고 401(화면은 토큰을 지우고 다시 읽는다)
    assert client.get(BASE, headers={"Authorization": "Bearer not-a-token"}).status_code == 401


def test_writer_is_never_shown_and_secret_questions_stay_with_the_writer(client):
    a, b = _signup(client, "writer@example.com"), _signup(client, "other@example.com")
    public = _ask(client, a)
    secret = _ask(client, a, title="계좌이체 영수증을 받을 수 있나요", secret=True)

    anon = client.get(BASE).json()
    assert [i["id"] for i in anon["items"]] == [secret["id"], public["id"]]      # 최근 것이 위
    hidden = anon["items"][0]
    assert hidden == {"id": secret["id"], "date": hidden["date"], "title": None, "secret": True,
                      "mine": False, "answered": False}
    assert anon["items"][1]["title"] == ASK["title"]
    assert client.get(BASE, headers=b).json()["items"][0]["title"] is None
    mine = client.get(BASE, headers=a).json()["items"]
    assert [i["mine"] for i in mine] == [True, True] and mine[0]["title"] == "계좌이체 영수증을 받을 수 있나요"

    # 쓴 사람의 이메일 · 계정 id 는 어느 응답에도 없다
    for r in (client.get(BASE), client.get(f"{BASE}/{public['id']}"), client.get(BASE, headers=b)):
        assert "writer@example.com" not in r.text and "user_id" not in r.text

    assert client.get(f"{BASE}/{secret['id']}").status_code == 403
    assert client.get(f"{BASE}/{secret['id']}", headers=b).json()["detail"] == service.SECRET_ONLY
    assert client.get(f"{BASE}/{secret['id']}", headers=a).json()["title"] == "계좌이체 영수증을 받을 수 있나요"
    seen = client.get(f"{BASE}/{public['id']}").json()
    assert seen["mine"] is False and seen["title"] == ASK["title"]
    assert client.get(f"{BASE}/nope").status_code == 404


def test_only_the_writer_deletes_their_question(client):
    a, b = _signup(client, "a@example.com"), _signup(client, "b@example.com")
    q = _ask(client, a)
    assert client.delete(f"{BASE}/{q['id']}").status_code == 401
    r = client.delete(f"{BASE}/{q['id']}", headers=b)
    assert r.status_code == 403 and r.json()["detail"] == service.NOT_MINE
    assert client.delete(f"{BASE}/{q['id']}", headers=a).status_code == 204
    assert client.get(f"{BASE}/{q['id']}").status_code == 404
    assert client.delete(f"{BASE}/{q['id']}", headers=a).status_code == 404


def test_only_admin_answers_and_the_answer_shows_on_the_board(client):
    a = _signup(client, "a@example.com")
    first = _ask(client, a)
    secret = _ask(client, a, title="비밀 질문", secret=True)
    path = f"{ADMIN_BASE}/{first['id']}/answer"
    reply = {"answer": "Page 의 목록 거르기에서 「건물주 확인」을 고르면 됩니다.\n배지가 붙은 층만 남습니다."}
    assert client.put(path, json=reply).status_code == 403
    assert client.put(path, json=reply, headers=a).status_code == 403          # 로그인 토큰으로는 답할 수 없다
    assert client.put(path, json=reply, headers={**ADMIN, "X-Admin-Token": "wrong"}).status_code == 403

    # 관리자 화면 — 비밀글도 제목 · 본문까지, 답변 대기가 먼저
    board = client.get(ADMIN_BASE, headers=ADMIN).json()
    assert board["ready"] is True and board["waiting"] == 2 and board["total"] == 2
    assert {i["title"] for i in board["items"]} == {ASK["title"], "비밀 질문"}

    r = client.put(path, json=reply, headers=ADMIN)
    assert r.status_code == 200
    assert r.json()["answered"] is True and r.json()["answer"] == reply["answer"]

    seen = client.get(f"{BASE}/{first['id']}").json()
    assert seen["answered"] is True and seen["answer"] == ["Page 의 목록 거르기에서 「건물주 확인」을 고르면 됩니다.", "배지가 붙은 층만 남습니다."]
    assert seen["answer_date"] is not None
    assert [i["answered"] for i in client.get(BASE).json()["items"]] == [False, True]

    board = client.get(ADMIN_BASE, headers=ADMIN).json()
    assert board["waiting"] == 1 and [i["id"] for i in board["items"]] == [secret["id"], first["id"]]

    # 고치면 바뀐다(같은 칸 · 같은 모양)
    assert client.put(path, json={"answer": "고친 답변입니다."}, headers=ADMIN).status_code == 200
    assert client.get(f"{BASE}/{first['id']}").json()["answer"] == ["고친 답변입니다."]

    # 관리자는 어느 질문이든 지울 수 있다(관계없는 글 · 개인정보가 담긴 글)
    assert client.delete(f"{ADMIN_BASE}/{secret['id']}", headers=ADMIN).status_code == 204
    assert client.get(f"{BASE}/{secret['id']}", headers=a).status_code == 404
    assert client.put(f"{ADMIN_BASE}/nope/answer", json=reply, headers=ADMIN).status_code == 404


def test_answers_use_brokerage_only_in_negative_form_but_questions_may_ask(client):
    a = _signup(client, "a@example.com")
    q = _ask(client, a, title="중개도 해 주나요?", body="건물주와 계약할 때 중개해 주시나요?")      # 질문은 막지 않는다
    path = f"{ADMIN_BASE}/{q['id']}/answer"
    r = client.put(path, json={"answer": "제휴 공인중개사가 중개해 드립니다."}, headers=ADMIN)
    assert r.status_code == 422 and r.json()["detail"] == BROKERAGE_RULE
    ok = client.put(path, json={"answer": "PlaceOS 는 중개를 하지 않습니다. 계약은 건물주와 창업자가 직접 합니다."}, headers=ADMIN)
    assert ok.status_code == 200
    assert client.put(path, json={"answer": "  "}, headers=ADMIN).status_code == 422
    assert client.put(path, json={"answer": "가" * 2001}, headers=ADMIN).status_code == 422


def test_one_person_can_ask_a_few_questions_a_day(client, monkeypatch):
    a, b = _signup(client, "a@example.com"), _signup(client, "b@example.com")
    for n in range(service.DAILY_MAX):
        _ask(client, a, title=f"질문 {n}")
    r = client.post(BASE, json=ASK, headers=a)
    assert r.status_code == 429 and r.json()["detail"] == service.DAILY_LIMIT
    _ask(client, b)                                                            # 다른 사람은 그대로
    # 한국 날짜로 다음 날이면 다시 쓸 수 있다
    monkeypatch.setattr(service, "today_kst", lambda: date(2099, 1, 1))
    _ask(client, a)


def test_mine_filter_and_pages(client, monkeypatch):
    monkeypatch.setattr(service, "DAILY_MAX", 100)
    a, b = _signup(client, "a@example.com"), _signup(client, "b@example.com")
    made = [_ask(client, a, title=f"질문 {n}")["id"] for n in range(service.PER_PAGE + 3)]
    theirs = [_ask(client, b, title=f"B 질문 {n}")["id"] for n in range(2)]
    first = client.get(BASE).json()
    assert first["total"] == service.PER_PAGE + 5 and len(first["items"]) == service.PER_PAGE
    assert [i["id"] for i in first["items"][:2]] == theirs[::-1]
    second = client.get(BASE, params={"page": 2}).json()
    assert [i["id"] for i in second["items"]] == made[:5][::-1]
    assert client.get(BASE, params={"page": 0}).status_code == 422

    assert client.get(BASE, params={"mine": "true"}).status_code == 401
    mine = client.get(BASE, params={"mine": "true"}, headers=b).json()
    assert mine["total"] == 2 and [i["id"] for i in mine["items"]] == theirs[::-1]
    assert all(i["mine"] for i in mine["items"])


def test_without_the_table_list_says_not_ready_and_writes_are_503(no_table_client):
    c = no_table_client
    assert c.get(BASE).json() == {"items": [], "ready": False, "total": 0, "page": 1, "per_page": service.PER_PAGE}
    a = _signup(c, "a@example.com")
    for r in (c.post(BASE, json=ASK, headers=a), c.get(f"{BASE}/x"), c.delete(f"{BASE}/x", headers=a),
              c.put(f"{ADMIN_BASE}/x/answer", json={"answer": "답"}, headers=ADMIN),
              c.delete(f"{ADMIN_BASE}/x", headers=ADMIN)):
        assert r.status_code == 503 and r.json()["detail"] == service.NOT_READY
    assert c.get(ADMIN_BASE, headers=ADMIN).json() == {"items": [], "ready": False, "waiting": 0, "total": 0}
    # 표가 없어도 탈퇴는 깨지지 않는다
    assert c.delete("/api/v1/auth/me", headers=a).json() == {"ok": True}


def test_account_deletion_removes_my_questions_and_their_answers(client):
    a, b = _signup(client, "a@example.com"), _signup(client, "b@example.com")
    mine = _ask(client, a)
    _ask(client, a, title="비밀", secret=True)
    assert client.put(f"{ADMIN_BASE}/{mine['id']}/answer", json={"answer": "답변입니다."}, headers=ADMIN).status_code == 200
    kept = _ask(client, b)
    assert client.delete("/api/v1/auth/me", headers=a).json() == {"ok": True}
    board = client.get(BASE).json()
    assert board["total"] == 1 and [i["id"] for i in board["items"]] == [kept["id"]]
    assert client.get(ADMIN_BASE, headers=ADMIN).json()["total"] == 1
