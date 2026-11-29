"""테스트 공통 설정.

(2026-11-29: Program 코드와 함께 LLM 키를 전역으로 비우던 픽스처 · LLM 실호출 opt-in(`PLACEOS_LIVE_LLM`) · 로그인 헤더 픽스처
`signed_in` 을 지웠다 — 앱에 LLM 호출 경로가 없고 그 픽스처를 받는 테스트도 없다.)
"""
from __future__ import annotations

import pytest


@pytest.fixture(autouse=True)
def _no_network_tiles(monkeypatch):
    """트윈 도로 타일(tiles.openfreemap.org)을 기본 스위트에서 치지 않는다 (2026-11-06).

    `/buildings/{id}/twin` 은 응답마다 `services/twin_roads` 로 타일을 받는다. 막지 않으면 트윈을 부르는 테스트가
    네트워크 상태에 따라 느려지거나(타임아웃 5초) 결과가 흔들린다. 타일이 필요한 시험은 tests/fixtures/twin_roads 의
    실제 타일을 `fetch=` 로 넘긴다. 실패 뒤 대기(back-off) 상태도 테스트마다 비운다.
    """
    from app.services import twin_roads

    def _offline(x: int, y: int, z: int = twin_roads.Z) -> bytes:
        raise OSError("tests: tile network disabled")
    monkeypatch.setattr(twin_roads, "fetch_tile", _offline)
    monkeypatch.setattr(twin_roads, "_last_fail", 0.0)


@pytest.fixture(autouse=True)
def _no_network_ledger(monkeypatch):
    """트윈의 건축물대장 실시간 조회(apis.data.go.kr)를 기본 스위트에서 치지 않는다 (2026-11-09).

    키가 있는 환경(로컬 .env)에서 트윈 테스트가 실제 건축HUB 를 부르면 쿼터를 쓰고 결과가 흔들린다.
    대장 응답이 필요한 시험은 `summarise` 에 행을 직접 넘긴다. 캐시 · 실패 대기도 테스트마다 비운다.
    """
    from app.services import building_ledger_live as L

    def _offline(op, jibun, key):
        raise OSError("tests: ledger network disabled")
    monkeypatch.setattr(L, "_fetch", _offline)
    monkeypatch.setattr(L, "_last_fail", 0.0)
    L._cache.clear()


@pytest.fixture(autouse=True)
def _no_network_energy(monkeypatch):
    """건물에너지 실시간 조회도 기본 스위트에서 치지 않는다(2026-11-09)."""
    from app.services import building_energy_live as E

    def _offline(op, params, key, base=None):
        raise OSError("tests: energy network disabled")
    monkeypatch.setattr(E, "_get", _offline)
    monkeypatch.setattr(E, "_last_fail", 0.0)
    E._cache.clear()


@pytest.fixture(autouse=True)
def _no_network_store_units(monkeypatch):
    """트윈의 상가정보 실시간 조회도 기본 스위트에서 치지 않는다(2026-11-09) — Gold(stores_lite)로 내려간다."""
    from app.services import store_units as S

    def _offline(lat, lng, key, radius=60):
        raise OSError("tests: stores network disabled")
    monkeypatch.setattr(S, "_fetch_live", _offline)
    monkeypatch.setattr(S, "_last_fail", 0.0)
    S._cache.clear()


@pytest.fixture(autouse=True)
def _fresh_rate_limits():
    """요청량 카운터(services/rate_limit)를 테스트마다 비운다.

    카운터는 프로세스 전역이다. 비우지 않으면 앞 테스트들의 가입이 쌓여 뒤 테스트가 가입 한도(429)에
    걸리고, 그 실패는 순서를 바꾸면 사라지는 종류라 원인을 찾기 어렵다(2026-10-06).
    """
    from app.services import rate_limit
    rate_limit.reset()
    yield
    rate_limit.reset()


# ── 직거래 연결 층(2026-11-18) 공용 환경 ─────────────────────────────────────
# 계정층 테스트와 같은 방식(SQLite 인메모리 + get_db 오버라이드 · 이전 값 복원)에 외래키를 켠다 — 프로덕션(Neon)은
# 외래키를 보므로 삭제 순서가 틀리면 여기서 먼저 운다(test_auth_account_delete.py 와 같은 이유).

DIRECT_ADMIN_TOKEN = "direct-admin-token"
DIRECT_REGISTRY = "1101-2026-012345"


@pytest.fixture
def direct_env(monkeypatch):
    from fastapi.testclient import TestClient
    from sqlalchemy import create_engine, event
    from sqlalchemy.orm import sessionmaker
    from sqlalchemy.pool import StaticPool

    import app.models.direct  # noqa: F401  — 직거래 표를 메타데이터에 올린다
    from app.core.db import Base, get_db
    from app.main import app

    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_connection, _record):
        dbapi_connection.execute("PRAGMA foreign_keys=ON")

    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def _db():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    Base.metadata.create_all(bind=engine)
    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = _db
    monkeypatch.setenv("ADMIN_TOKEN", DIRECT_ADMIN_TOKEN)
    client = TestClient(app)

    class _Env:
        pass

    env = _Env()
    env.client = client
    env.session = factory
    env.admin = {"X-Admin-Token": DIRECT_ADMIN_TOKEN}
    env.base = "/api/v1/direct"

    def signup(email: str) -> dict:
        r = client.post("/api/v1/auth/signup", json={"org_name": "직거래 테스트", "email": email,
                                                     "password": "hunter2hunter"})
        assert r.status_code == 201, r.text
        return {"Authorization": f"Bearer {r.json()['access_token']}"}

    def listing_body(**overrides) -> dict:
        body = dict(district_id="garosugil", address="서울 강남구 신사동 000-0", floor=2, unit_label="201호",
                    area_m2=66.0, use_type="제1종 근린생활시설", ledger_use="", deal_type="lease",
                    deposit_manwon=3000, monthly_rent_manwon=250, maintenance_manwon=20, rent_free_months=2,
                    min_term_months=24, preferred_industries=["education"], excluded_industries=["bar"],
                    description="테스트 전용 합성 매물")
        body.update(overrides)
        return body

    def publish(owner: dict, **overrides) -> str:
        r = client.post(f"{env.base}/listings", headers=owner, json=listing_body(**overrides))
        assert r.status_code == 201, r.text
        lid = r.json()["id"]
        r = client.post(f"{env.base}/listings/{lid}/submit", headers=owner,
                        json={"relation": "owner", "registry_number": DIRECT_REGISTRY, "owner_name": "홍길동"})
        assert r.status_code == 200, r.text
        pending = client.get("/api/v1/admin/direct/verifications", headers=env.admin).json()["items"]
        vid = next(v["id"] for v in pending if v["listing_id"] == lid)
        r = client.post(f"/api/v1/admin/direct/verifications/{vid}", headers=env.admin, json={"decision": "verified"})
        assert r.status_code == 200, r.text
        return lid

    env.signup = signup
    env.listing_body = listing_body
    env.publish = publish
    try:
        yield env
    finally:
        if previous is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous
        Base.metadata.drop_all(bind=engine)
