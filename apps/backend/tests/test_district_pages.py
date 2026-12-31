"""상권 소개 쪽 81개 · robots.txt · sitemap.xml (2026-12-27 · 서비스 비교 보고서 개선 6).

검색엔진과 메신저는 앱을 못 보고 이 쪽만 본다. 그래서 제목의 수가 앱의 수와 같은지, 81곳이 저마다 다른 제목과 정식 주소를 갖는지,
어느 배포에서도 `/` 정적 마운트에 가려지지 않는지를 본다. 공유 그림은 상권 화면의 유일한 정적 재료라 파일이 있는지까지 본다.
"""
import importlib.util
import re
import xml.etree.ElementTree as ET
from html import unescape
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import main
from app.services import business_fit, district_match, district_page, floor_vacancy, rent_layer

client = TestClient(main.app)
FRONTEND = Path(__file__).resolve().parents[2] / "frontend"
IDS = [r["id"] for r in district_match._table()]


@pytest.fixture(scope="module")
def pages() -> dict[str, str]:
    return {i: district_page.page(i) for i in IDS}


def _title(html: str) -> str:
    return unescape(re.search(r"<title>(.*?)</title>", html).group(1))


def _meta(html: str, key: str) -> str:
    return unescape(re.search(rf'<meta (?:property|name)="{re.escape(key)}" content="([^"]*)">', html).group(1))


def test_example_from_the_report(pages):
    html = pages["seoulsup"]
    assert _title(html) == "서울숲 아틀리에길 빈 상가 125곳, 1층 평당 월세 21.5만원 추정"
    assert _meta(html, "description").startswith("확정 107곳, 추정 18곳. 성동구 서울숲 아틀리에길 상권의 빈 층과 업종별 용도를")
    assert _meta(html, "og:title") == "서울숲 아틀리에길 빈 상가 125곳"
    assert _meta(html, "og:description") == "PlaceOS에서 층과 월세 추정 보기"
    assert "가까운 상권의 임대료를 빌려 썼어요" in html                       # 서울숲은 성수의 임대료를 빌려 쓴다
    assert "가까운 상권의 임대료를 빌려 썼어요" not in pages["seongsu"]


def test_every_seoul_district_has_its_own_address_and_title(pages):
    assert len(pages) == 96  # 서울 서빙 96곳(2026-12-30 5·6차 포함)
    assert len({_title(h) for h in pages.values()}) == 96
    for district, html in pages.items():
        url = f"https://placeos.co.kr/seoul/{district}"
        assert f'<link rel="canonical" href="{url}">' in html and _meta(html, "og:url") == url
        assert f"/#/explore?track=page&amp;district={district}" in html     # 앱의 빈 층 목록으로 잇는다


def test_counts_are_the_ones_the_app_shows(pages):
    """상권 목록 · 지도의 빈 층 수(`floor_vacancy.counts`)와 같다. 층별 · 업종별로 나눠 세도 합이 같다."""
    for district, html in pages.items():
        counts = floor_vacancy.counts(district)
        total = sum(counts.values())
        assert f"빈 상가 {total:,}곳" in _title(html)
        for label, n in (("확정", counts["confirmed"]), ("추정", counts["probable"])):
            assert (f"<dt>{label} 빈 층</dt><dd>{n:,}곳</dd>" in html) == bool(n), district
        floors, uses = html.split('<table class="uses">')
        assert sum(int(n.replace(",", "")) for n in re.findall(r"</i>([\d,]+)곳", floors)) == total
        rows = re.findall(r'<tr><th scope="row">(.*?)</th>(.*?)</tr>', uses)
        assert [unescape(name) for name, _ in rows] == [i["label"] for i in business_fit.INDUSTRIES]
        assert {sum(int(n.replace(",", "")) for n in re.findall(r"<td>([\d,]+)</td>", cells)) for _, cells in rows} == {total}


def test_says_what_the_numbers_are_not(pages):
    for district, html in pages.items():
        text = unescape(re.sub(r"<(style|script).*?</\1>|<[^>]+>", " ", html, flags=re.S))
        assert "나와 있는 매물인지는" in text and "허가 판정이 아니에요" in text, district
        # 월세 문단은 임대 표본이 있는 상권에만 선다(district_page.rent_note) — 표본이 없는 hakdong · ssangmun 은 문단이 없다
        if rent_layer.rent_heatmap(district) is not None:
            assert "건물주가 부르는 값이 아니고" in text, district
        for word in ("추천", "유망", "입점 가능", "허가됨", "실측", "None", "nan"):
            assert word not in text, f"{district}: {word}"


def test_links_only_reach_pages_that_exist(pages):
    near = {d: re.findall(r'href="/seoul/([^"]+)"', html) for d, html in pages.items()}
    for district, links in near.items():
        assert len(set(links)) == 6 and district not in links and set(links) <= set(IDS)


def test_share_picture_is_a_png_that_ships(pages):
    path = _meta(pages["seoulsup"], "og:image").removeprefix("https://placeos.co.kr/")
    data = (FRONTEND / "public" / path).read_bytes()
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    assert (int.from_bytes(data[16:20], "big"), int.from_bytes(data[20:24], "big")) == (1200, 630)


@pytest.mark.parametrize("method", ["GET", "HEAD"])
def test_addresses_answer(method):
    for url, kind in (("/seoul/seoulsup", "text/html"), ("/seoul/seoulsup/", "text/html"), ("/robots.txt", "text/plain"),
                      ("/sitemap.xml", "application/xml")):
        resp = client.request(method, url, follow_redirects=False)
        assert resp.status_code == 200 and resp.headers["content-type"].startswith(kind), url
        assert resp.headers["cache-control"] == "no-cache", url


def test_unknown_district_is_a_404_page_search_engines_skip():
    for url in ("/seoul/nope", "/seoul/ilsan", "/seoul/%3Cscript%3E"):          # 일산은 서빙 거점이지만 서울이 아니다
        resp = client.get(url)
        assert resp.status_code == 404 and '<meta name="robots" content="noindex">' in resp.text, url
        assert "script&gt;" not in resp.text and "<script>" not in resp.text


def test_sitemap_lists_the_first_page_and_every_district():
    root = ET.fromstring(client.get("/sitemap.xml").content)
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [e.text for e in root.findall("s:url/s:loc", ns)]
    assert locs == ["https://placeos.co.kr/"] + [f"https://placeos.co.kr/seoul/{i}" for i in IDS]
    assert len(locs) == 97  # 홈 + 서울 96곳
    assert all(re.fullmatch(r"\d{4}-\d{2}-\d{2}", e.text) for e in root.findall("s:url/s:lastmod", ns))
    assert "Sitemap: https://placeos.co.kr/sitemap.xml" in client.get("/robots.txt").text


def test_not_hidden_by_the_frontend_mount(tmp_path, monkeypatch):
    """배포에서는 `/` 정적 마운트가 함께 선다 — 그 뒤에 등록되면 81개 주소가 모두 404 가 된다."""
    (tmp_path / "index.html").write_text("<!doctype html><title>앱</title>", encoding="utf-8")
    monkeypatch.setenv("FRONTEND_DIR", str(tmp_path))
    spec = importlib.util.spec_from_file_location("main_with_frontend", main.__file__)      # 다른 시험이 쥔 app 은 건드리지 않는다
    served = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(served)
    web = TestClient(served.app)
    assert _title(web.get("/").text) == "앱"
    assert "서울숲" in _title(web.get("/seoul/seoulsup").text)
    assert web.get("/robots.txt").status_code == web.get("/sitemap.xml").status_code == 200
