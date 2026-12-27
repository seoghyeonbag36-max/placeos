"""상권 그림 자료 API — 압축된 파일을 그대로 내보내고, 없는 거점은 404 로 말한다."""
from __future__ import annotations

import gzip
import json

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import scene_geo

client = TestClient(app)
URL = "/api/v1/commercial-districts/{}/scene"


def test_scene_is_served_as_gzip_json() -> None:
    r = client.get(URL.format("sharosugil"), headers={"Accept-Encoding": "gzip"})
    assert r.status_code == 200
    assert r.headers["content-encoding"] == "gzip"
    assert r.headers["content-type"].startswith("application/json")
    doc = r.json()
    assert doc["id"] == "sharosugil" and doc["v"] == 1
    assert len(doc["B"]) == len(doc["ids"]) > 300


def test_scene_without_gzip_is_the_same_document() -> None:
    r = client.get(URL.format("sharosugil"), headers={"Accept-Encoding": "identity"})
    assert r.status_code == 200 and "content-encoding" not in r.headers
    scene = scene_geo.load("sharosugil")
    assert scene is not None and r.json() == json.loads(gzip.decompress(scene.gz))


def test_unchanged_scene_answers_304() -> None:
    first = client.get(URL.format("sharosugil"))
    again = client.get(URL.format("sharosugil"), headers={"If-None-Match": first.headers["etag"]})
    assert again.status_code == 304 and not again.content
    assert again.headers["etag"] == first.headers["etag"]


@pytest.mark.parametrize("bad", ["no-such-hub", "..%2F..%2Fetc", "UPPER"])
def test_unknown_or_unsafe_district_is_404(bad: str) -> None:
    assert client.get(URL.format(bad)).status_code == 404


def test_shop_ids_match_the_building_list() -> None:
    """그림의 건물 id 가 공실 목록(`/heatmap/buildings`)과 이어져야 색을 칠할 수 있다."""
    ids = set(client.get(URL.format("sharosugil")).json()["ids"])
    listed = {f["properties"]["id"] for f in client.get("/api/v1/heatmap/buildings", params={"district": "sharosugil"}).json()["features"]}
    assert len(ids & listed) >= .97 * len(listed)
