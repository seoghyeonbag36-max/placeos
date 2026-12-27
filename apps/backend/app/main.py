"""PlaceOS Backend — FastAPI 진입점.

물리적 상권의 디지털 트윈 플랫폼 API 서버.
- 공실 히스토리 / 상권 데이터 제공
- AI 추론 API (LSTM 공실 예측, GNN 업종 추천)
- /maps 에서 지구별 HTML 대시보드 서빙 (StaticFiles)
"""
import os
import time
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import HTMLResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import api_router
from app.core import security_headers
from app.core.config import settings
from app.services import district_page
from app.services import latency as latency_service

app = FastAPI(
    title="PlaceOS API",
    description="물리적 상권의 디지털 트윈 플랫폼 (Place ▶ Platform · Product ▶ Page · Price ▶ Posting)",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router, prefix="/api/v1")


# ── 압축 (2026-12-26 서비스 보고서 개선 5) ─────────────────────────────────────
# 그전에는 아무것도 누르지 않고 보냈다(앞단 Firebase Hosting 도 Cloud Run 이 준 그대로 내보낸다 — 12-26 프로덕션 응답 머리글).
# 아래 계측보다 **먼저** 등록해 안쪽에 둔다: 바깥의 `@app.middleware` 는 응답을 조각으로 흘려 크기를 알 수 없어 몇십 바이트짜리도
# 누르게 되고, 안쪽이라야 누르는 시간이 KPI② 응답시간에 들어간다.
# 그림 · 글꼴은 이미 눌려 있어 뺀다. 6 은 기본값 9 와 크기가 1% 안팎 다르고 시간은 절반이다(상권 목록 198KB → 24KB · 2ms).
class TextGZip(GZipMiddleware):
    async def __call__(self, scope, receive, send) -> None:  # type: ignore[no-untyped-def]
        if scope["type"] == "http" and scope["path"].lower().endswith((".webp", ".woff2", ".png", ".jpg")):
            await self.app(scope, receive, send)
        else:
            await super().__call__(scope, receive, send)


app.add_middleware(TextGZip, minimum_size=1000, compresslevel=6)


# ── 응답시간 계측 (2026-09-16) ────────────────────────────────────────────────
# KPI② 가 `API p95 <200ms` 인데 **재는 코드가 한 줄도 없었다.** 넘고 있는지 아닌지가
# 아니라 잰 적이 없는 상태였고, 그래서 KPI 규칙 4(계측기 없는 목표는 KPI 가 아니다)를
# 세웠다. 이 미들웨어가 그 0번 조건이다.
#
# 한 곳에 거는 이유는 `api/v1/router.py` 가 사용량 계측을 한 곳에 건 것과 같다 —
# 새 엔드포인트가 조용히 빠지지 않는다.
#
# ⚠ 라우터보다 **뒤에** 등록해야 한다. Starlette 미들웨어는 나중에 추가된 것이 바깥을
#   감싸므로, 여기 둬야 CORS 안쪽에서 실제 처리시간만 재고 정적 마운트는 안 탄다.
@app.middleware("http")
async def _measure_latency(request: Request, call_next):
    if not request.url.path.startswith("/api/") or request.url.path == "/api/v1/metrics/step":
        return await call_next(request)          # 정적·프론트는 이 KPI 대상이 아니다. 단계 세기도 — 화면이 기다리지 않는 요청이다
    started = time.perf_counter()
    try:
        response = await call_next(request)
    finally:
        elapsed_ms = (time.perf_counter() - started) * 1000.0
        # 라우트 템플릿을 키로 쓴다(`/buildings/{id}`). 실제 URL 을 쓰면 카디널리티가
        # 터진다. 라우팅은 call_next 안에서 끝나므로 이 시점에 scope 에 들어와 있다.
        route = getattr(request.scope.get("route"), "path", None) or "<unmatched>"
        try:
            latency_service.record(route, elapsed_ms)
        except Exception:      # 계측 실패가 응답을 깨뜨리지 않는다
            pass
    return response


# ── 보안 헤더 (2026-10-06) ─────────────────────────────────────────────────────
# 위 계측보다 **뒤에** 등록한다 — 나중에 추가한 미들웨어가 바깥이라, 여기 둬야 API 뿐 아니라
# 프론트 정적 파일(`/` 마운트)·`/maps`·`/health` 까지 전부 덮는다. 정책과 이유는 core/security_headers.
@app.middleware("http")
async def _security_headers(request: Request, call_next):
    response = await call_next(request)
    security_headers.apply(response.headers)
    return response

# HTML 대시보드 정적 파일 서빙
# Docker: HTML_DIR=/app/html 환경변수로 주입
# 로컬: main.py 기준 상대 경로 ../../../../html
_html_dir = Path(os.getenv("HTML_DIR", Path(__file__).parent.parent.parent.parent / "html"))
if _html_dir.exists():
    app.mount("/maps", StaticFiles(directory=str(_html_dir), html=True), name="maps")


@app.get("/health", tags=["system"])
async def health() -> dict[str, str]:
    """헬스체크 엔드포인트."""
    return {"status": "ok", "service": "placeos-backend", "version": "0.1.0"}


# ── 고양·파주 전용 진입로 (2026-11-23 사용자 요청) ───────────────────────────────
# 사이트는 기본이 서울만 보인다(프론트 `lib/siteScope` · 2026-11-10). 고양·파주만 보이는 범위는 프론트가 주소로 고른다 —
# 쿼리 `region=goyang-paju`. 사람이 읽는 짧은 주소 `/goyang-paju` 는 여기서 그 쿼리로 보낸다(프론트 정적 마운트보다 먼저 등록돼야
# 경로 전체를 삼키는 `/` 마운트에 안 가려진다). 앱이 해시 라우팅이라 서버가 아는 경로는 이 하나뿐이다.
@app.get("/goyang-paju", include_in_schema=False)
@app.get("/goyang-paju/", include_in_schema=False)
async def goyang_paju_entry() -> RedirectResponse:
    return RedirectResponse(url="/?region=goyang-paju", status_code=307)


# ── 상권 소개 쪽 81개 · robots.txt · sitemap.xml (2026-12-27 서비스 보고서 개선 6) ──────────
# 검색엔진과 메신저가 읽는 쪽이다. 틀과 까닭은 services/district_page. 위 진입로와 같은 이유로 `/` 마운트보다 먼저 등록한다.
# FastAPI 의 GET 은 HEAD 에 405 를 낸다 — 미리보기를 만드는 쪽이 HEAD 로 먼저 묻기도 해서 함께 받는다. 캐시는 다른 HTML 과 같다(FrontendFiles).
_NO_CACHE = {"Cache-Control": "no-cache"}


@app.api_route("/seoul/{district_id}", methods=["GET", "HEAD"], include_in_schema=False)
@app.api_route("/seoul/{district_id}/", methods=["GET", "HEAD"], include_in_schema=False)
def seoul_district(district_id: str) -> HTMLResponse:
    page = district_page.page(district_id)
    return HTMLResponse(page or district_page.NOT_FOUND, status_code=200 if page else 404, headers=_NO_CACHE)


@app.api_route("/robots.txt", methods=["GET", "HEAD"], include_in_schema=False)
def robots() -> PlainTextResponse:
    return PlainTextResponse(district_page.ROBOTS, headers=_NO_CACHE)


@app.api_route("/sitemap.xml", methods=["GET", "HEAD"], include_in_schema=False)
def sitemap() -> Response:
    return Response(district_page.sitemap(), media_type="application/xml", headers=_NO_CACHE)


# ── 프론트 정적 서빙 (Cloud Run 단일 컨테이너용, 2026-08-28) ──────────────────
# 서버리스 호스팅에서는 프론트를 플랫폼이 따로 서빙하고 `/api/*` 만 함수로 rewrite 했다.
# Cloud Run 은 컨테이너 하나뿐이라 프론트도 여기서 낸다. 그래야 **같은 오리진**이
# 유지되는데, 그게 중요한 이유는 `apps/frontend/src/lib/api.ts` 가 `/api/v1` 을
# **상대경로로 하드코딩**하기 때문이다 — 오리진이 갈리면 프론트가 통째로 깨지고
# CORS 설정까지 따라붙는다. 한 컨테이너로 두면 그 문제가 아예 생기지 않는다.
#
# ⚠ **이 마운트는 반드시 파일 맨 끝**이어야 한다. `"/"` 마운트는 앞에서 안 잡힌
#   경로를 전부 삼키므로, API 라우터·/health·/maps 보다 먼저 등록되면 그것들이
#   가려진다. 라우트는 등록 순서대로 매칭된다.
#
# FRONTEND_DIR 이 없거나 폴더가 없으면 **조용히 건너뛴다** — 로컬 개발은 Vite
# 개발서버(5173)가 프론트를 내고 백엔드는 API 만 내는 구성이라 그게 정상이다.

# Python 3.11 내장 MIME 표 중 Starlette 가 찾는 표준(strict) 표에 없는 확장자(.webp 는 비표준 표에만 있다). 런타임 이미지
# (python:3.11-slim)에는 /etc/mime.types 도 없어 Starlette 가 text/plain 으로 내고, 앱의 보안 헤더(core/security_headers.py)가
# nosniff 를 붙인다(2026-12-20 프로덕션 실측 — 랜딩 3D 트윈 그림 .webp · 글꼴 .woff2).
# 로컬은 Vite 개발 서버가 프론트를 내서 이 경로를 타지 않는다. 시스템 MIME 표가 있는 곳에서는 안 드러나므로
# tests/test_frontend_media_types.py 가 Python 내장 표만으로 프로덕션 조건을 만들어 본다.
# 새 확장자를 서빙하면 여기에 더한다.
_MEDIA_TYPES = {".webp": "image/webp", ".woff2": "font/woff2"}


class FrontendFiles(StaticFiles):
    """프론트 정적 파일 + 캐시 정책.

    2026-09-13: 배포(Deploy 성공) 뒤에도 사용자 화면에 **개명 전 옛 빌드**(로고 S · 서울·거점 탭)가
    떠 있었다. Cache-Control 을 주지 않으면 Firebase Hosting 이 `private` 만 붙이고, 브라우저는
    `Last-Modified` 로 **휴리스틱 캐시**(보통 경과 시간의 10%)를 해 index.html 을 재검증 없이 다시 쓴다.
    index.html 이 옛것이면 옛 해시의 번들을 부르므로 새 배포가 통째로 안 보인다.

    - `index.html` 등 해시 없는 파일 → `no-cache`: 매번 ETag 로 재검증(바뀌지 않았으면 304, 몇백 바이트)
    - `assets/*` → 1년 `immutable`: Vite 가 내용 해시를 파일명에 넣으므로 이름이 같으면 내용도 같다.
      `public` 이라 Hosting CDN 이 받아 두어 Cloud Run egress(무료 1GiB)도 덜 쓴다.
      ⚠ Deploy(Cloud Run)는 Hosting CDN 캐시를 비우지 않고, 받아 간 브라우저의 사본은 누구도 비울 수 없다 —
      한 번 나간 assets 주소의 헤더는 최대 1년 남는다. 헤더를 고쳐야 하면 파일 이름을 바꾼다.
    - `_MEDIA_TYPES` 의 확장자 → 제 콘텐츠 타입(런타임의 MIME 표가 몰라 text/plain 으로 떨어지는 것을 바로잡는다).
    """

    async def get_response(self, path: str, scope):  # type: ignore[override]
        response = await super().get_response(path, scope)
        media_type = _MEDIA_TYPES.get(os.path.splitext(path)[1].lower())
        if media_type and response.status_code == 200:
            response.headers["Content-Type"] = media_type
        if response.status_code in (200, 304):
            immutable = path.replace("\\", "/").startswith("assets/")
            response.headers["Cache-Control"] = (
                "public, max-age=31536000, immutable" if immutable else "no-cache"
            )
        return response


_frontend_dir_env = os.getenv("FRONTEND_DIR")
if _frontend_dir_env:
    _frontend_dir = Path(_frontend_dir_env)
    if _frontend_dir.is_dir():
        app.mount("/", FrontendFiles(directory=str(_frontend_dir), html=True), name="frontend")
