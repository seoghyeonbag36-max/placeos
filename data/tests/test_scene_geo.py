"""상권 그림 자료(`build_scene_geo`) — 부호화 · 길 잇기 · 면 만들기 · 벽 글자, 그리고 실린 파일의 정합."""
from __future__ import annotations

import gzip
import json
import math
from pathlib import Path

import pytest
from shapely.geometry import LineString, Polygon, box

from data.pipelines import build_scene_geo as sg

GOLD = Path(__file__).resolve().parents[1] / "gold"
FILES = sorted(GOLD.glob(f"*/{sg.OUT}"))


def _read(path: Path) -> dict:
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        return json.load(fh)


# ── 부호화 ────────────────────────────────────────────────────────────────
def test_encode_round_trips_to_ten_centimetres() -> None:
    ring = [(12.34, -5.01), (20.0, -5.0), (20.04, 3.96), (12.34, -5.01)]
    back = sg.decode(sg.encode(ring))
    assert len(back) == 3                                   # 닫는 점은 싣지 않는다
    assert all(math.dist(a, b) <= .08 for a, b in zip(ring, back))
    assert len(sg.decode(sg.encode([(0, 0), (3, 0), (0, 0)], closed=False))) == 3


def test_areas_keep_holes_and_drop_crumbs() -> None:
    plate = box(0, 0, 40, 40).difference(box(10, 10, 20, 20)).union(box(100, 100, 101, 101))
    out = sg.areas(plate)
    assert len(out) == 1 and len(out[0]) == 2


def test_clean_ring_is_counter_clockwise_without_flat_corners() -> None:
    ring = sg.clean_ring([(0, 0), (0, 10), (5, 10), (10, 10), (10, 0)])
    assert len(ring) == 4 and Polygon(ring).exterior.is_ccw


# ── 길 ───────────────────────────────────────────────────────────────────
def _row(name: str, *pts: tuple[float, float], ow: int = 0) -> dict:
    return {"n": name, "c": "minor", "ow": ow, "p": list(pts)}


def test_lines_with_the_same_name_are_joined_end_to_end() -> None:
    rows = [_row("가길", (0, 0), (1, 0)), _row("가길", (2, 0), (1, 0)), _row("나길", (2, 0), (3, 0))]
    out = sg.join_lines(rows)
    assert sorted(len(r["p"]) for r in out) == [2, 3]


def test_a_fork_is_not_joined() -> None:
    rows = [_row("가길", (0, 0), (1, 0)), _row("가길", (1, 0), (2, 0)), _row("가길", (1, 0), (1, 1))]
    assert len(sg.join_lines(rows)) == 3


def _road(w: float, sw: float, *pts: tuple[float, float], cls: str = "minor") -> sg.Road:
    return sg.Road("시험길", cls, False, w, sw, LineString(pts))


def test_a_road_squeezed_between_buildings_stays_in_one_piece() -> None:
    """건물 사이가 좁아 차도로 치지 않는 자리도 골목으로 이어진다 — 길이 점선처럼 끊기지 않게."""
    road = _road(10, 1.5, (0, 0), (80, 0), cls="tertiary")
    shops = [box(20, 1.6, 40, 20), box(20, -20, 40, -1.6)]
    s = sg.street_areas([road], shops, box(-20, -30, 100, 30))
    street = s.car.union(s.alley).union(s.walk).buffer(.3)
    assert street.buffer(.01).contains(LineString([(1, 0), (79, 0)]))
    assert all(s.car.intersection(b).area < .1 for b in shops)      # 차도가 건물을 덮지 않는다


def test_two_straight_roads_that_cross_make_a_junction() -> None:
    """곧은 길은 점을 솎아 양 끝만 남는다 — 그래도 만나던 점을 기억해 가운데 선을 끊고 횡단보도를 놓는다(2026-12-24 에 네거리 22%가 빠져 있었다)."""
    a, b = LineString([(-60, 0), (60, 0)]), LineString([(0, -60), (0, 60)])
    met = [(-60, 0), (0, 0), (60, 0)], [(0, -60), (0, 0), (0, 60)]
    roads = [sg.Road("가로", "tertiary", False, 16, 3, a, met[0]), sg.Road("나로", "tertiary", False, 16, 3, b, met[1])]
    m = sg.markings(roads)
    assert len(m.crossings) == 4 and len(m.lanes) == 4
    # 위아래로 엇갈려 지나는 길(고가)은 만나는 점이 없다 — 교차로로 치지 않는다
    assert sg.markings([sg.Road(r.name, r.cls, False, 16, 3, r.line) for r in roads]) == ([[0, 0, 1200], [1, 0, 1200]], [])


def test_wall_codes_tell_street_side_from_touching_walls() -> None:
    left, right = [(0, 0), (10, 0), (10, 10), (0, 10)], [(10, 0), (20, 0), (20, 10), (10, 10)]
    rings = [left, right]
    codes = sg.wall_codes(rings, [Polygon(r) for r in rings], [9, 9], box(-5, -6, 25, -2))
    assert codes[0][0] == "2" and codes[0][1] == "0" and codes[0][2] == "1"
    assert codes[1][3] == "0"


# ── 실린 파일 ──────────────────────────────────────────────────────────────
def test_every_seoul_hub_has_a_scene_within_budget() -> None:
    assert {p.parent.name for p in FILES} >= set(sg.seoul_hubs())
    sizes = {p.parent.name: p.stat().st_size for p in FILES}
    assert sum(sizes.values()) < 10_000_000, sizes
    assert max(sizes.values()) < 320_000, max(sizes, key=sizes.get)     # type: ignore[arg-type]


@pytest.mark.parametrize("path", FILES, ids=lambda p: p.parent.name)
def test_scene_file_is_consistent(path: Path) -> None:
    doc = _read(path)
    slug = path.parent.name
    assert doc["v"] == sg.VERSION and doc["id"] == slug
    assert set(doc) == {"v", "id", "release", "built_at", "o", "names", "ids", "B", "X", "P", "A", "W", "park", "wood", "pitch",
                        "water", "tree", "G", "edge", "H", "rd", "mk", "cx"}                  # 건물 이름은 싣지 않는다
    assert len(doc["ids"]) == len(set(doc["ids"])) == len(doc["B"]) > 50
    for ring, height, code in doc["B"]:
        assert len(ring) == 2 * len(code) and set(code) <= set("012") and height >= 0
    assert all(0 <= n < len(doc["names"]) and 0 <= c < len(sg.CLASSES) and d in (0, 1, 2, 3) for n, c, _, _, d, _ in doc["rd"])
    assert all(0 <= i < len(doc["rd"]) and a < b for i, a, b in doc["mk"])
    assert doc["P"] and doc["edge"] and len(doc["G"]) == 8


def test_scene_ids_come_from_the_building_master() -> None:
    doc = _read(GOLD / "garosugil" / sg.OUT)
    shops = {s.id for s in sg.shops_of("garosugil")}
    assert set(doc["ids"]) <= shops and len(doc["ids"]) > .97 * len(shops)
