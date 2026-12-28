"""상가정보 `bldNm` 의 주소 조각(「층」「외」「일부」)이 건물 이름으로 나가지 않는다(2026-12-25)."""
from __future__ import annotations

import pytest

from app.services import building_name, building_vacancy, floor_vacancy, vacant_inventory

_PNU = "1141011600100970060"   # 창천동 97-60


@pytest.mark.parametrize("name", ["층", "외", "건물", "일부", "일부호", "좌측상가", "1~2층", "지하2층", "나동", "D동", "빌딩", "."])
def test_address_fragments_are_not_names(name: str) -> None:
    assert building_name.is_fragment(name)


@pytest.mark.parametrize("name", ["에스프리빌딩", "삼보", "현대", "태영", "63빌딩", "동국", "제일", "나라", "창천동 97-60", "11900 1-1", "다동 134-4"])
def test_real_names_are_kept(name: str) -> None:
    assert not building_name.is_fragment(name)


def test_features_and_units_fall_back_to_lot_address() -> None:
    features = [
        {"properties": {"pnu": _PNU, "name": "층"}},
        {"properties": {"pnu": "1141011600100290088", "name": "구로동 29-88"}},   # 틀린 이웃 이름은 표를 이기지 못한다(자신도 고쳐진다)
        {"properties": {"pnu": "9999999999101070001", "name": "외"}},             # 표에도 이웃에도 없는 코드
    ]
    building_name.clean_features(features)
    assert [f["properties"]["name"] for f in features] == ["창천동 97-60", "창천동 29-88", "이름 없는 건물"]

    units = [{"id": f"vu-{_PNU}-1", "n": "외"}, {"id": f"vfu-{_PNU}-2", "pnu": _PNU, "n": "에스프리빌딩"}]
    building_name.clean_units(units, features)
    assert [u["n"] for u in units] == ["창천동 97-60", "에스프리빌딩"]


def test_code_lot_labels_get_the_dong_name() -> None:
    features = [{"properties": {"pnu": "1111011900100010057", "name": "11900 1-57"}},
                {"properties": {"pnu": "9999999999100010000", "name": "99999 1"}}]   # 동을 모르면 번지라도 남긴다
    building_name.clean_features(features)
    assert [f["properties"]["name"] for f in features] == ["세종로 1-57", "99999 1"]


def test_lot_labels_with_a_neighbours_dong_are_corrected() -> None:
    """빌더가 법정동코드 뒤 5자리만 봐, 관악구 건물에 구로구의 「구로동」이 붙었다(2,736동)."""
    features = [{"properties": {"pnu": "1162010200104320012", "name": "구로동 432-12"}},
                {"properties": {"pnu": "1153010200100030001", "name": "구로동 3-1"}},     # 맞는 이름은 그대로
                {"properties": {"pnu": _PNU, "name": "신림동 1-1"}},                       # 번지가 다르면 건물이 쓰는 이름이다
                {"properties": {"pnu": "9999999999100010000", "name": "구로동 1"}}]        # 동을 모르면 손대지 않는다
    building_name.clean_features(features)
    assert [f["properties"]["name"] for f in features] == ["신림동 432-12", "구로동 3-1", "신림동 1-1", "구로동 1"]

    units = [{"id": "vu-1162010200104320012-1", "n": "구로동 432-12"}]
    building_name.clean_units(units, features)
    assert units[0]["n"] == "신림동 432-12"


@pytest.mark.parametrize("district", ["dongdaemun", "gurojeonhwa", "euljiro", "gurodigital", "bucheonst", "gj-wolsan"])
def test_served_gold_lot_labels_carry_their_own_dong(district: str) -> None:
    """틀린 이름이 가장 많던 거점 — 건물과 공실 목록 모두."""
    master = building_vacancy.load_master(district)
    if master is None:
        pytest.skip("Gold 없음")
    rows = [(str(f["properties"].get("pnu") or ""), str(f["properties"].get("name") or "")) for f in master["features"]]
    for units in (vacant_inventory.units(district), (floor_vacancy.load(district) or {}).get("units") or []):
        rows += [(str(u.get("pnu") or building_name.building_floors.pnu_of(str(u.get("id") or ""))), str(u.get("n") or ""))
                 for u in units]
    wrong = [(pnu, n) for pnu, n in rows
             if (m := building_name._JIBUN.fullmatch(n)) and building_name._lot(pnu) == (int(m[2]), int(m[3] or 0))
             and building_name._BDONG.get(pnu[:10], m[1]) != m[1]]
    assert not wrong, wrong[:5]


@pytest.mark.parametrize("district", ["sinchon", "seochon", "gj-sotae", "songtan", "myeongdong"])
def test_served_gold_has_no_fragment_or_code_names(district: str) -> None:
    """성산로 402 가 「층」으로, 서촌 건물이 「11900 1-57」 로 나오던 실제 거점 — 세 읽기 함수 모두."""
    master = building_vacancy.load_master(district)
    if master is None:
        pytest.skip("Gold 없음")
    names = [str(f["properties"].get("name") or "") for f in master["features"]]
    for units in (vacant_inventory.units(district), (floor_vacancy.load(district) or {}).get("units") or []):
        names += [str(u.get("n") or "") for u in units]
    assert not [n for n in names if building_name.is_fragment(n) or building_name._CODE_JIBUN.fullmatch(n)]
