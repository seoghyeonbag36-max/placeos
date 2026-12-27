"""글 파일과 API 응답을 눌러 보낸다(2026-12-26 서비스 보고서 개선 5 — 그전에는 상권 목록 198KB · 첫 화면 코드 685KB 를 그대로 보냈다)."""
import re
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import FrontendFiles, TextGZip, app

GZIP = {"Accept-Encoding": "gzip"}
PLAIN = {"Accept-Encoding": "identity"}


def test_api_is_compressed_and_the_same_document() -> None:
    client = TestClient(app)
    url = "/api/v1/commercial-districts"
    packed, plain = client.get(url, headers=GZIP), client.get(url, headers=PLAIN)
    assert packed.headers["content-encoding"] == "gzip"
    assert "accept-encoding" in packed.headers["vary"].lower()
    assert int(packed.headers["content-length"]) < len(plain.content) / 5
    assert "content-encoding" not in plain.headers
    assert packed.json() == plain.json()


def test_small_response_is_left_alone() -> None:
    """바깥 미들웨어 자리에 두면 크기를 모르고 이것까지 누른다 — 등록 순서를 지키는 시험이다."""
    assert "content-encoding" not in TestClient(app).get("/health", headers=GZIP).headers


def test_text_files_are_compressed_and_pictures_are_not(tmp_path) -> None:
    (tmp_path / "assets" / "z").mkdir(parents=True)
    for name in ("index-A.js", "index-A.css", "twin-A.webp"):
        (tmp_path / "assets" / "z" / name).write_bytes(b"0123456789" * 500)
    (tmp_path / "font.woff2").write_bytes(b"0123456789" * 500)
    site = FastAPI()
    site.mount("/", FrontendFiles(directory=str(tmp_path), html=True), name="frontend")
    site.add_middleware(TextGZip, minimum_size=1000)
    client = TestClient(site)
    for url, packed in (("/assets/z/index-A.js", True), ("/assets/z/index-A.css", True), ("/assets/z/twin-A.webp", False), ("/font.woff2", False)):
        resp = client.get(url, headers=GZIP)
        assert (resp.headers.get("content-encoding") == "gzip") is packed, url
        assert resp.content == b"0123456789" * 500, url
        again = client.get(url, headers={**GZIP, "If-None-Match": resp.headers["etag"]})
        assert again.status_code == 304 and "content-encoding" not in again.headers, url


def test_build_folder_keeps_the_long_cache_rule() -> None:
    """`FrontendFiles` 는 `assets/` 로 시작하는 것만 오래 캐시한다 — Vite 가 내는 폴더가 그 안에 있어야 한다."""
    config = (Path(__file__).resolve().parents[2] / "frontend" / "vite.config.ts").read_text(encoding="utf-8")
    found = re.search(r'assetsDir:\s*"([^"]+)"', config)
    assert found and found.group(1).startswith("assets/")
