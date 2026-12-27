"""Page 마스터의 지번 라벨 — 법정동코드 10자리 전부로 동 이름을 고른다(2026-12-25)."""
from data.pipelines.build_page_master import _build_dong_map, _dong_codes, _label

# 구로동(1153010200)과 신림동(1162010200)은 뒤 5자리가 같다 — 두 구에 걸친 거점에서 섞였다
_STORES = [{"lnoCd": "1153010200100030001", "lnoAdr": "서울특별시 구로구 구로동 3-1"},
           {"lnoCd": "1162010200100010001", "lnoAdr": "서울특별시 관악구 신림동 1-1"}]


def test_labels_take_the_dong_of_the_full_legal_code() -> None:
    dong_map = _build_dong_map(_STORES)
    assert _label("1162010200104320012", "", dong_map) == "신림동 432-12"
    assert _label("1153010200100030001", "", dong_map) == "구로동 3-1"


def test_address_lookup_stays_inside_the_hub_district_office() -> None:
    """지번주소 → PNU(좌표 보정 기준점)는 시군구코드를 하나만 붙이므로 그 시군구의 동만 쓴다."""
    assert _dong_codes(_build_dong_map(_STORES), "11620") == {"신림동": "10200"}
