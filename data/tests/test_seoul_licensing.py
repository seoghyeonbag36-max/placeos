"""서울 인허가 수집기 — 서울시가 칸 이름을 바꿔도 조용히 0행이 되지 않는다.

2026-12-29 담배소매업(LOCALDATA_114302)이 새 이름으로 바뀌어, 95,768행을 다 훑고도 거점 적재가 0행이었는데 「완주」로 끝났다.
"""
from __future__ import annotations

from data.collectors import seoul_licensing as sl

_OLD = {"MGTNO": "1", "BPLCNM": "가게", "TRDSTATEGBN": "01", "TRDSTATENM": "영업/정상", "DTLSTATEGBN": "0", "DTLSTATENM": "정상영업",
        "DCBYMD": "", "APVPERMYMD": "2026-08-25", "SITEWHLADDR": "서울특별시 강남구 삼성동 50-2", "RDNWHLADDR": "서울특별시 강남구 봉은사로 471",
        "X": "204459.6", "Y": "445615.4"}
_NEW = {"MNG_NO": "1", "BPLC_NM": "가게", "SALS_STTS_CD": "01", "SALS_STTS_NM": "영업/정상", "DTL_SALS_STTS_CD": "0", "DTL_SALS_STTS_NM": "정상영업",
        "CLSBIZ_YMD": "", "LCPMT_YMD": "2026-08-25", "LOTNO_ADDR": "서울특별시 강남구 삼성동 50-2", "ROAD_NM_ADDR": "서울특별시 강남구 봉은사로 471",
        "XCRD": "204459.6", "YCRD": "445615.4"}


def _scan(monkeypatch, rows: list[dict]) -> tuple[dict[str, list[dict]], bool]:
    monkeypatch.setattr(sl, "_get", lambda key, sid, start, end: {sid: {"list_total_count": len(rows), "row": rows}})
    return sl._scan("", "S", "담배소매업", {("강남구", "삼성동"): ["samseong"]}, ["samseong"])


def test_renamed_columns_land_on_the_old_names(monkeypatch):
    part, done = _scan(monkeypatch, [_NEW])
    assert done and len(part["samseong"]) == 1
    assert part == _scan(monkeypatch, [_OLD])[0]


def test_a_scan_that_reads_no_address_is_not_finished(monkeypatch):
    """또 다른 이름으로 바뀌면 0행을 「완주」로 저장하지 않고 멈춘다."""
    part, done = _scan(monkeypatch, [{"SOME_NEW_ADDR": "서울특별시 강남구 삼성동 50-2"}])
    assert not done and part == {"samseong": []}
