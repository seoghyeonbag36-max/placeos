"""프론트 정적 서빙의 콘텐츠 타입 — 런타임 이미지가 모르는 확장자도 제 타입으로 낸다.

2026-12-20: 랜딩 3D 트윈 그림(.webp)이 프로덕션에서 `text/plain; charset=utf-8` + `X-Content-Type-Options: nosniff`
로 나갔다. 글꼴(.woff2)도 2026-09-06 부터 같았다. 런타임 이미지 python:3.11-slim 에는 /etc/mime.types 가 없고
Python 3.11 내장 표에 두 확장자가 없어 Starlette FileResponse 가 text/plain 으로 떨어진다.
시스템 MIME 표(/etc/mime.types 등)가 있는 환경에서는 그대로 돌리면 이 결함이 안 드러날 수 있다 —
그래서 Starlette 가 쓰는 guess_type 을 「Python 내장 표만 있는」 것으로 바꿔 프로덕션 조건을 만든 뒤 본다.
"""
import mimetypes

import pytest
import starlette.responses
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from fastapi.testclient import TestClient

from app.main import FrontendFiles

WEBP = "/assets/vacancy-twin-wide-AbC123.webp"
WOFF2 = "/fonts/Pretendard-Regular.subset.woff2"


@pytest.fixture
def builtin_table_only(monkeypatch):
    """python:3.11-slim 처럼 시스템 MIME 파일 없이 Python 내장 표로만 타입을 고르게 한다."""
    table = mimetypes.MimeTypes(filenames=())  # 레지스트리 · /etc/mime.types 를 읽지 않는다
    monkeypatch.setattr(starlette.responses, "guess_type", table.guess_type)


def _client(tmp_path, files_cls) -> TestClient:
    (tmp_path / "index.html").write_text("<!doctype html><title>PlaceOS</title>", encoding="utf-8")
    (tmp_path / "robots.txt").write_text("User-agent: *", encoding="utf-8")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "vacancy-twin-wide-AbC123.webp").write_bytes(b"RIFF\x00\x00\x00\x00WEBPVP8 ")
    (tmp_path / "fonts").mkdir()
    (tmp_path / "fonts" / "Pretendard-Regular.subset.woff2").write_bytes(b"wOF2\x00\x01\x00\x00")
    app = FastAPI()
    app.mount("/", files_cls(directory=str(tmp_path), html=True), name="frontend")
    return TestClient(app)


def test_condition_reproduces_production(tmp_path, builtin_table_only):
    """대조군: 내장 표만이면 Starlette 그대로는 text/plain 이다 — 프로덕션에서 본 결함이 여기서 재현된다."""
    client = _client(tmp_path, StaticFiles)
    for url in (WEBP, WOFF2):
        assert client.get(url).headers["content-type"].startswith("text/plain"), url


@pytest.mark.parametrize("method", ["GET", "HEAD"])
@pytest.mark.parametrize(("url", "media_type"), [(WEBP, "image/webp"), (WOFF2, "font/woff2")])
def test_types_unknown_to_runtime_are_served_correctly(tmp_path, builtin_table_only, method, url, media_type):
    resp = _client(tmp_path, FrontendFiles).request(method, url)
    assert resp.status_code == 200
    assert resp.headers["content-type"] == media_type


def test_known_types_are_untouched(tmp_path, builtin_table_only):
    client = _client(tmp_path, FrontendFiles)
    assert client.get("/robots.txt").headers["content-type"] == "text/plain; charset=utf-8"
    assert client.get("/").headers["content-type"].startswith("text/html")


def test_revalidated_webp_keeps_cache_policy(tmp_path, builtin_table_only):
    client = _client(tmp_path, FrontendFiles)
    first = client.get(WEBP)
    assert first.headers["cache-control"] == "public, max-age=31536000, immutable"
    resp = client.get(WEBP, headers={"If-None-Match": first.headers["etag"]})
    assert resp.status_code == 304
    assert resp.headers["cache-control"] == "public, max-age=31536000, immutable"
