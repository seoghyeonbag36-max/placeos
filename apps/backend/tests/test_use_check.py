"""입점 점검(services/use_check) — 재료 없으면 자료 부족 · 금지·용도변경·확인 필요·대장상 가능 네 갈래 · 단정 금지."""
from __future__ import annotations

import ast
from pathlib import Path

import pytest

from app.services import business_fit, district_match, spot_facts, use_check

ROOT = Path(__file__).resolve().parents[3]

LAW = {
    "3나": {"ho": 3, "mok": "나", "ref": "건축법 시행령 별표 1 제3호나목", "d": 0, "min": None, "max": 300.0},
    "4아": {"ho": 4, "mok": "아", "ref": "건축법 시행령 별표 1 제4호아목", "d": 1, "min": 300.0, "max": None},
    "4자": {"ho": 4, "mok": "자", "ref": "건축법 시행령 별표 1 제4호자목", "d": 2, "min": None, "max": None},
    "15가": {"ho": 15, "mok": "가", "ref": "건축법 시행령 별표 1 제15호가목", "d": 3, "min": None, "max": None},
    "4러": {"ho": 4, "mok": "러", "ref": "건축법 시행령 별표 1 제4호러목", "d": 4, "min": None, "max": None},
}

INPUTS = {
    "basis": {"vworld_updated_max": "2026-11-06", "eum_fetched": "2026-11-15"},
    "zone_names": {"UQA111": "제1종전용주거지역", "UQA121": "제1종일반주거지역", "UOC800": "역사문화환경보존지역",
                   "UQA220": "일반상업지역", "UQA122": "제2종일반주거지역", "UQA123": "제3종일반주거지역",
                   "UQQ300": "지구단위계획구역", "UOA120": "상대보호구역", "UOA110": "절대보호구역",
                   "UOA100": "교육환경보호구역", "UQA01X": "도시지역"},
    "parcels": {
        "1100000000000000001": [["UQA01X", "포함"], ["UQA220", "포함"]],
        "1100000000000000002": [["UQA122", "포함"]],
        "1100000000000000003": [["UQA220", "저촉"], ["UQA123", "저촉"]],
        "1100000000000000004": [["UQA220", "포함"], ["UQQ300", "포함"]],
        "1100000000000000005": [["UQA220", "포함"], ["UOA120", "포함"]],
        "1100000000000000006": [["UQA111", "포함"]],
        "1100000000000000007": [["UQA220", "포함"], ["UOC800", "포함"]],   # UOC800 은 행위제한 미조회
        "1100000000000000008": [["UQA220", "저촉"], ["UQA121", "저촉"]],   # UQA121 은 행위제한 미조회
        "1100000000000000009": [["UQA220", "포함"], ["UOA120", "포함"], ["UOA110", "저촉"]],
        "1100000000000000010": [["UQA220", "포함"], ["UOA100", "포함"]],
    },
    "acts": {"11000": {
        "휴게음식점": {
            "UQA220": [{"reg": "가능", "c": [], "laws": [LAW["4아"], LAW["3나"]]}],
            "UQA122": [{"reg": "가능", "c": [0], "laws": [LAW["3나"]]}, {"reg": "가능", "c": [], "laws": [LAW["4아"]]}],
        },
        "일반음식점": {
            "UQA220": [{"reg": "가능", "c": [], "laws": [LAW["4자"]]}],
            "UQA123": [{"reg": "가능", "c": [], "laws": [LAW["4자"]]}],
            "UQQ300": [],
            "UOA120": [{"reg": "금지", "c": [], "laws": [LAW["4자"]]}],
            "UQA111": [{"reg": "금지", "c": [], "laws": [LAW["4자"]]}],
        },
        # 학교 보호구역(UOA1xx)은 토지이음이 늘 빈 목록으로 답한다(2026-12-24 실측 — 21개 구 전부)
        "일반숙박시설": {"UQA122": [{"reg": "금지", "c": [], "laws": [LAW["15가"]]}],
                      "UQA220": [{"reg": "가능", "c": [], "laws": [LAW["15가"]]}], "UOA100": [], "UOA110": [], "UOA120": []},
        "노래연습장": {"UQA220": [{"reg": "가능", "c": [], "laws": [LAW["4러"]]}], "UOA100": [], "UOA110": [], "UOA120": []},
    }},
    "conds": ["경관관리 등을 위하여 도시·군계획조례로 건축물의 층수를 제한하는 경우에는 그 층수 이하의 건축물로 한정한다"],
    "defs": [],
}


@pytest.fixture(autouse=True)
def _inputs(monkeypatch):
    monkeypatch.setattr(use_check, "_load", lambda: INPUTS)


def part(purps: str, code: str, area: float = 80.0) -> dict:
    return {"purps": purps, "code": code, "area_m2": area, "etc": None}


def by_item(r: dict) -> dict:
    return {c["item"]: c for c in r["checks"]}


def test_industries_match_business_fit_and_collector():
    """업종 key 는 business_fit · 품목 key 는 품목 표가 단일 출처 · 행위명은 수집기가 실제로 받은 것만."""
    assert set(use_check.INDUSTRY_ACTS) == {i["key"] for i in business_fit.INDUSTRIES}
    assert set(use_check.ITEM_ACTS) | set(use_check.SCHOOL_BANNED) - {"lodging"} <= set(district_match._catalog())
    src = (ROOT / "data" / "collectors" / "eum_landuse.py").read_text(encoding="utf-8")
    node = next(n for n in ast.walk(ast.parse(src))
                if isinstance(n, ast.AnnAssign) and getattr(n.target, "id", "") == "ACT_NAMES")
    collected = set(ast.literal_eval(node.value))
    assert {s["act"] for s in use_check.INDUSTRY_ACTS.values()} <= collected
    assert {s["act"] for s in use_check.ITEM_ACTS.values() if s.get("act")} <= collected


def test_ledger_ok_needs_same_use_single_zone_unconditional():
    r = use_check.check("1100000000000000001", "restaurant", parts=[part("일반음식점", "04001")], area_m2=80)
    assert r["regulation_status"] == "ledger_ok"
    assert "허가 판정 아님" in r["headline"] and r["permission"] is None
    assert by_item(r)["필지 용도지역"]["reason"].startswith("일반상업지역")  # 도시지역(UQA0*)은 용도지역으로 세지 않는다


def test_use_change_needed_when_ledger_ho_differs():
    """1종 근생 소매점 층에 일반음식점(2종 근생 · 별표1 제4호자목)."""
    r = use_check.check("1100000000000000001", "restaurant", parts=[part("소매점", "03001")], area_m2=80)
    assert r["regulation_status"] == "use_change_needed"
    item = by_item(r)["대장 층 용도"]
    assert item["status"] == "blocked" and "제2종 근린생활시설" in item["reason"] and "정화조" in item["reason"]


def test_same_ho_other_detail_use_is_check_not_ok():
    r = use_check.check("1100000000000000001", "restaurant", parts=[part("학원", "04010")], area_m2=80)
    assert r["regulation_status"] == "needs_check"
    assert by_item(r)["대장 층 용도"]["status"] == "check"


def test_zoning_prohibited_when_every_use_zone_forbids():
    """1종전용주거 × 일반음식점 금지 — 대장을 고쳐도 풀리지 않는 경우."""
    r = use_check.check("1100000000000000006", "restaurant", parts=[part("일반음식점", "04001")], area_m2=80)
    assert r["regulation_status"] == "zoning_prohibited"
    assert "금지" in r["headline"] and "토지이음" in r["headline"]


def test_lodging_prohibition_is_not_asserted():
    """숙박은 일반숙박시설 하나로만 조회했다 — 호텔·도시민박은 분류가 달라 금지를 단정하지 않는다."""
    r = use_check.check("1100000000000000002", "lodging", parts=[part("일반숙박시설", "15001")], area_m2=80)
    assert r["regulation_status"] == "needs_check"
    assert by_item(r)["용도지역 행위제한"]["status"] == "check" and "관광숙박시설" in r["scope"]


def test_conditional_zone_and_area_split_are_checks():
    """2종일반주거 × 휴게음식점 1종(300㎡ 미만)은 조건부 · 합계 면적에 따라 1종/2종이 갈린다."""
    r = use_check.check("1100000000000000002", "cafe", parts=[part("휴게음식점", "03002")], area_m2=120)
    assert r["regulation_status"] == "needs_check"
    items = by_item(r)
    assert items["용도지역 행위제한"]["status"] == "check" and "조건" in items["용도지역 행위제한"]["reason"]
    assert items["면적 기준"]["status"] == "check" and "300㎡" in items["면적 기준"]["reason"]


def test_unit_area_over_threshold_drops_lower_class():
    """한 층만으로 300㎡ 이상이면 1종(3호나목)은 될 수 없다 — 분류가 갈리지 않는다."""
    r = use_check.check("1100000000000000001", "cafe", parts=[part("휴게음식점", "04002", 400)], area_m2=400)
    assert r["regulation_status"] == "ledger_ok"
    assert "면적 기준" not in by_item(r)


def test_two_use_zones_is_check():
    r = use_check.check("1100000000000000003", "restaurant", parts=[part("일반음식점", "04001")], area_m2=80)
    assert r["regulation_status"] == "needs_check"
    assert by_item(r)["필지 용도지역"]["status"] == "check" and "제84조" in by_item(r)["필지 용도지역"]["reason"]


def test_district_unit_plan_is_always_check():
    r = use_check.check("1100000000000000004", "restaurant", parts=[part("일반음식점", "04001")], area_m2=80)
    assert r["regulation_status"] == "needs_check"
    assert "결정도서" in by_item(r)["다른 지역지구"]["reason"]


def test_other_district_prohibition_is_check_not_prohibited():
    """상대보호구역 금지는 심의로 풀릴 수 있어 단정하지 않는다."""
    r = use_check.check("1100000000000000005", "restaurant", parts=[part("일반음식점", "04001")], area_m2=80)
    assert r["regulation_status"] == "needs_check"
    assert "상대보호구역" in by_item(r)["다른 지역지구"]["reason"]


def test_missing_inputs_never_invents():
    r = use_check.check("1199999999999999999", "restaurant", parts=[part("일반음식점", "04001")])
    assert r["regulation_status"] == "missing_inputs" and "자료 부족" in r["headline"]
    r = use_check.check("1100000000000000001", "restaurant", parts=None)
    assert r["regulation_status"] == "missing_inputs"
    r = use_check.check("1100000000000000001", "beauty", parts=[part("미용원", "03027")])  # 행위 미조회
    assert r["regulation_status"] == "missing_inputs"


def test_unknown_industry_is_none():
    assert use_check.check("1100000000000000001", "spaceship", parts=[part("일반음식점", "04001")]) is None


@pytest.mark.parametrize("industry", sorted(use_check.INDUSTRY_ACTS))
def test_never_asserts_permission(industry):
    r = use_check.check("1100000000000000001", industry, parts=[part("일반음식점", "04001")], area_m2=80)
    text = r["headline"] + " ".join(c["reason"] for c in r["checks"])
    assert "허가됨" not in text and "입점 가능" not in text
    assert r["permission"] is None and "허가 판정이 아닙니다" in r["note"]


def test_ledger_code_survives_summarise_and_twin_schema():
    """대장 용도코드가 실시간 요약 → /twin 응답 모델까지 살아남는다(response_model 이 모르는 키는 조용히 버린다)."""
    from app.schemas.renewal import TwinLedgerFloor
    from app.services import building_ledger_live as bll

    rows = [{"flrGbCdNm": "지상", "flrNo": 1, "mainPurpsCdNm": "소매점", "mainPurpsCd": "03001", "area": 282.0}]
    s = bll.summarise([], rows)
    assert s["floors"]["1"]["parts"][0]["code"] == "03001"
    assert TwinLedgerFloor(**s["floors"]["1"]).model_dump()["parts"][0]["code"] == "03001"


def test_ho_of():
    assert use_check.ho_of("03002") == 3 and use_check.ho_of("14299") == 14
    assert use_check.ho_of(None) is None and use_check.ho_of("x1") is None


# ── 품목으로 묻기 · 법적 제한 넷(2026-12-24 · docs/finding-founder-spot-extra-items-2026-12-24.md §3 · §4) ──────

OPEN, SCHOOL, SCHOOL_PLAIN = "1100000000000000001", "1100000000000000009", "1100000000000000010"


def ask(pnu: str, item: str, floor: int | None = 1, area: float | None = 80, use: float | None = None, ledger: tuple[str, str] = ("일반음식점", "04001")) -> dict:
    return use_check.check(pnu, district_match._catalog()[item]["industry"], item=item, floor=floor, use_m2=use, parts=[part(*ledger)], area_m2=area)


@pytest.mark.parametrize("item", ["fitness-pc", "fitness-arcade", "bar-nightlife", "education-martial", "lodging-monthly", "culture-event"])
def test_item_is_never_answered_with_another_rule(item):
    """PC방을 헬스장 기준으로, 유흥주점을 일반음식점 기준으로 답하지 않는다 — 그 품목의 행위제한을 받지 않았으면 받지 않았다고 적는다."""
    r = ask(OPEN, item)
    assert r["act"] is None and r["regulation_status"] == "missing_inputs" and r["scope"]
    zone = by_item(r)["용도지역 행위제한"]
    assert zone["status"] == "missing" and "대신 답하지 않습니다" in zone["reason"]
    assert r["item_label"] in zone["reason"] and "다른 지역지구" not in by_item(r)


def test_item_with_its_own_act_uses_it():
    r = ask(OPEN, "fitness-karaoke", ledger=("노래연습장", "04007"))
    assert r["act"] == "노래연습장" and by_item(r)["대장 층 용도"]["status"] == "ok" and r["scope"] is None
    assert ask(OPEN, "bar-beer")["act"] == "일반음식점" and "유흥주점" in ask(OPEN, "bar-beer")["scope"]


@pytest.mark.parametrize("item", ["bar-nightlife", "fitness-karaoke", "fitness-pc", "fitness-arcade", "lodging-motel", "lodging-hotel", "lodging-guesthouse"])
def test_school_zone_is_a_question_for_the_education_office(item):
    inside, plain, outside = (by_item(ask(pnu, item))["학교 보호구역"] for pnu in (SCHOOL, SCHOOL_PLAIN, OPEN))
    assert inside["status"] == plain["status"] == "check" and outside["status"] == "ok"
    assert inside["contact"] == "교육지원청" and "교육지원청" in ask(SCHOOL, item)["headline"]
    assert "상대보호구역" in inside["reason"] and "절대보호구역(일부" in inside["reason"] and "심의" in inside["reason"]
    # 노래방 · PC방 · 게임장만 유치원 · 대학 때문에 정한 구역에서 빠진다
    assert ("유치원" in inside["reason"]) == item.startswith("fitness")


def test_school_zone_is_not_counted_as_no_rule():
    """토지이음은 학교 보호구역에 아무 행도 돌려주지 않는다 — 빈 목록을 「막는 행이 없다」로 세어 「대장상 가능」으로 끝내던 것(2026-12-24)."""
    r = ask(SCHOOL, "fitness-karaoke", ledger=("노래연습장", "04007"))
    assert "보호구역 2개" not in by_item(r)["다른 지역지구"]["reason"] and "학교 보호구역은 토지이음이 답하지 않아" in by_item(r)["다른 지역지구"]["reason"]
    assert r["regulation_status"] == "needs_check"
    assert use_check.check(SCHOOL, "lodging", parts=[part("일반숙박시설", "15001")], area_m2=80)["regulation_status"] == "needs_check"   # 품목을 몰라도 숙박은 본다
    assert "학교 보호구역" not in by_item(ask(SCHOOL, "cafe-coffee"))                                                                  # 막히는 품목에만 적는다


@pytest.mark.parametrize(("item", "floor", "area", "use", "status"), [
    ("cafe-coffee", 2, 120, None, "check"), ("cafe-coffee", 2, 120, 66, "ok"),              # 고른 면적만큼만 쓰면 100㎡ 가 안 된다
    ("cafe-coffee", 2, 80, 132, "ok"), ("restaurant-korean", 3, 120, 132, "check"), ("restaurant-korean", -1, 70, None, "check"),
    ("cafe-coffee", 2, None, None, "check"), ("cafe-coffee", 1, 300, None, None), ("cafe-coffee", None, 300, None, None),
    ("fitness-karaoke", 1, 30, None, "check"), ("bar-nightlife", 1, 30, None, "check"), ("lodging-monthly", 4, 30, None, "check"),
    ("fitness-pc", 1, 300, None, None), ("fitness-pc", 3, 30, None, "check"), ("beauty-hair", 3, 300, None, None)])
def test_fire_certificate(item, floor, area, use, status):
    r = ask(OPEN, item, floor=floor, area=area, use=use)
    row = by_item(r).get("소방 완비증명")
    assert (row and row["status"]) == status
    if status == "check":
        assert row["contact"] == "소방서" and "소방서" in r["headline"]


def test_tobacco_distance_is_only_for_convenience_stores(monkeypatch):
    for metres, status in ((49, "check"), (99, "check"), (100, "ok")):
        monkeypatch.setattr(spot_facts, "lot", lambda pnu, m=metres: {"tobacco_m": m})
        row = by_item(ask(OPEN, "convenience-store"))["담배소매인 거리"]
        assert row["status"] == status and f"{metres}m" in row["reason"] and row["estimated"]
    assert "담배소매인 거리" not in by_item(ask(OPEN, "convenience-mart"))
    monkeypatch.setattr(spot_facts, "lot", lambda pnu: None)                     # 자료가 없으면 「멀다」가 아니라 확인 필요다
    assert by_item(ask(OPEN, "convenience-store"))["담배소매인 거리"]["status"] == "check"


@pytest.mark.parametrize(("harmful", "area", "floor", "status"), [
    ([], 900, 3, "ok"), ([["fitness-karaoke", -1]], 900, 5, "check"),                    # 작은 건물은 몇 층이든 같은 건물이면 막힌다
    ([["fitness-karaoke", -1]], 2000, 5, "ok"), ([["fitness-karaoke", 4]], 2000, 5, "check"), ([["fitness-karaoke", -1]], 2000, 1, "check"),
    ([["fitness-karaoke", None]], 2000, 5, "check"), ([["fitness-karaoke", -1]], None, 5, "check")])
def test_academy_and_harmful_businesses_in_one_building(monkeypatch, harmful, area, floor, status):
    monkeypatch.setattr(spot_facts, "lot", lambda pnu: {"harmful": harmful, "area_m2": area})
    row = by_item(ask(OPEN, "education-academic", floor=floor))["학원과 유해업소"]
    assert row["status"] == status and (not harmful or "노래방" in row["reason"])
    assert "학원과 유해업소" not in by_item(ask(OPEN, "education-vocational", floor=floor))     # 학교 교과를 가르치는 학원만이다


def test_legal_limits_survive_a_missing_answer():
    """행위제한 자료가 없어도 법적 제한은 숨지 않는다 — 접지 않은 첫 줄에 물어볼 곳까지 적는다."""
    r = ask(SCHOOL, "fitness-pc", floor=3)
    assert r["regulation_status"] == "missing_inputs"
    assert "학교 보호구역(교육지원청)" in r["headline"] and "소방 완비증명(소방서)" in r["headline"]


def test_grades_do_not_see_the_new_lines():
    """창업 가능 등급(services/startup_fit)은 품목 · 층을 넘기지 않는다 — 받는 줄이 전과 같아야 등급이 그대로다."""
    from app.services import startup_fit

    for key in startup_fit.FOUNDER:
        assert set(by_item(use_check.check(SCHOOL, key, parts=[part("일반음식점", "04001")], area_m2=300))) <= {
            "필지 용도지역", "대장 층 용도", "용도지역 행위제한", "다른 지역지구", "면적 기준"}


# ── API — GET /api/v1/buildings/{building_id}/use-check ───────────────────────

def _client(monkeypatch, live: dict, gold_lot: dict | None = None):
    from fastapi.testclient import TestClient

    from app.main import app
    from app.services import building_floors, building_ledger_live

    doc = {"floor_fields": ["dong", "kind", "no", "raw", "area_m2", "purps", "etc", "strct", "atch"],
           "lots": {"1100000000000000001": gold_lot} if gold_lot else {}}
    monkeypatch.setattr(building_ledger_live, "ledger", lambda pnu: live)
    monkeypatch.setattr(building_floors, "load", lambda d: doc if d == "garosugil" else None)
    return TestClient(app)


def test_api_uses_live_ledger_code(monkeypatch):
    live = {"status": "ok", "floors": {"1": {"parts": [part("소매점", "03001", 120)]}}}
    c = _client(monkeypatch, live)
    r = c.get("/api/v1/buildings/1100000000000000001-1/use-check",
              params={"district": "garosugil", "floor": 1, "industry": "restaurant"})
    assert r.status_code == 200
    j = r.json()
    assert j["regulation_status"] == "use_change_needed" and j["ledger_live_status"] == "ok"
    assert j["permission"] is None and "실시간 조회" in by_item(j)["대장 층 용도"]["source_date"]


def test_api_falls_back_to_gold_without_code(monkeypatch):
    """실시간 대장이 실패하면 Gold 층 대장 — 용도코드가 없어 호를 정하지 못하니 확인 필요."""
    lot = {"floors": [["", "G", 1, "1층", 120.0, "일반음식점", None, "철근콘크리트구조", 0]]}
    c = _client(monkeypatch, {"status": "error", "floors": None}, gold_lot=lot)
    j = c.get("/api/v1/buildings/1100000000000000001-1/use-check",
              params={"district": "garosugil", "floor": 1, "industry": "restaurant"}).json()
    assert j["ledger_live_status"] == "error" and j["regulation_status"] == "needs_check"
    assert "용도코드가 없어" in by_item(j)["대장 층 용도"]["reason"]


def test_api_rejects_unknown_inputs(monkeypatch):
    c = _client(monkeypatch, {"status": "ok", "floors": {}})
    base = "/api/v1/buildings/1100000000000000001-1/use-check"
    assert c.get(base, params={"district": "garosugil", "floor": 1, "industry": "spaceship"}).status_code == 400
    assert c.get(base, params={"district": "nowhere", "floor": 1, "industry": "cafe"}).status_code == 404
    assert c.get("/api/v1/buildings/abc/use-check",
                 params={"district": "garosugil", "floor": 1, "industry": "cafe"}).status_code == 404
    assert c.get(base, params={"district": "garosugil", "industry": "cafe"}).status_code == 422
    for item in ("spaceship", "bar-beer"):                                       # 모르는 품목 · 다른 업종의 품목
        assert c.get(base, params={"district": "garosugil", "floor": 1, "industry": "cafe", "item": item}).status_code == 400


def test_api_answers_for_the_item(monkeypatch):
    c = _client(monkeypatch, {"status": "ok", "floors": {"3": {"parts": [part("일반음식점", "04001", 200)]}}})
    j = c.get("/api/v1/buildings/1100000000000000001-1/use-check",
              params={"district": "garosugil", "floor": 3, "industry": "cafe", "item": "cafe-coffee", "use_m2": 66}).json()
    assert j["item"] == "cafe-coffee" and j["item_label"] == "커피·음료" and "scope" in j
    assert by_item(j)["소방 완비증명"]["status"] == "ok" and by_item(j)["소방 완비증명"]["contact"] is None


def test_api_narrows_floor_rows_to_the_unit_use(monkeypatch):
    """층에 사무소 행이 더 넓어도, 자리의 대장 용도(purps)로 좁혀 그 행을 본다(가로수길 2층 미용원 오판 · 11-15 리뷰)."""
    live = {"status": "ok", "floors": {"2": {"parts": [part("사무소", "14204", 246.4), part("이(미)용원", "03003", 240.3)]}}}
    c = _client(monkeypatch, live)
    base = "/api/v1/buildings/1100000000000000001-1/use-check"
    j = c.get(base, params={"district": "garosugil", "floor": 2, "industry": "restaurant", "purps": "이(미)용원"}).json()
    assert "이(미)용원" in by_item(j)["대장 층 용도"]["reason"] and "업무시설" not in by_item(j)["대장 층 용도"]["reason"]
    j2 = c.get(base, params={"district": "garosugil", "floor": 2, "industry": "restaurant"}).json()   # 없으면 층 전체(가장 넓은 행)
    assert "사무소" in by_item(j2)["대장 층 용도"]["reason"]


def test_unfetched_other_district_is_missing_not_ok():
    """받지 않은 지역지구를 「규정 없음 → 맞음」으로 세지 않는다(11-15 리뷰 — 한도로 못 받은 구가 「대장상 가능」으로 샜다)."""
    r = use_check.check("1100000000000000007", "restaurant", parts=[part("일반음식점", "04001")], area_m2=80)
    item = by_item(r)["다른 지역지구"]
    assert item["status"] == "missing" and "역사문화환경보존지역" in item["reason"]
    assert r["regulation_status"] == "missing_inputs"


def test_any_unfetched_use_zone_blocks_a_verdict():
    r = use_check.check("1100000000000000008", "restaurant", parts=[part("일반음식점", "04001")], area_m2=80)
    assert by_item(r)["용도지역 행위제한"]["status"] == "missing" and r["regulation_status"] == "missing_inputs"


def test_whole_gu_unfetched_never_reports_ok():
    """구 전체를 못 받았으면(강남·송파·강동) 어떤 항목도 토지이음을 출처로 「맞음」이라 하지 않는다."""
    r = use_check.check("1168010100106010001", "cafe", parts=[part("휴게음식점", "03002")], area_m2=80)
    assert r["regulation_status"] == "missing_inputs"
    assert not any(c["status"] == "ok" and c["source"] == use_check.SRC_EUM for c in r["checks"])


def test_missing_headline_names_the_missing_data_not_absence():
    """「다른 지역지구이(가) 없어」처럼 항목이 없다고 읽히지 않게 — 없는 것은 그 자료다(11-15 프로덕션 문구)."""
    r = use_check.check("1100000000000000007", "restaurant", parts=[part("일반음식점", "04001")], area_m2=80)
    assert r["regulation_status"] == "missing_inputs"
    assert "다른 지역지구 자료를 아직 받지 못해" in r["headline"] and "이(가) 없어" not in r["headline"]


def test_gold_fallback_refuses_multi_dong_floor(monkeypatch):
    """실시간 대장이 실패한 채 Gold 층 대장에 같은 층 다른 동 행이 섞이면 이 자리에 잇지 않는다(11-15 리뷰)."""
    from app.services import building_floors

    doc = {"floor_fields": ["dong", "kind", "no", "raw", "area_m2", "purps", "etc", "strct", "atch"],
           "lots": {"1100000000000000001": {"floors": [
               ["가동", "G", 1, "1층", 100.0, "일반음식점", None, "철근", 0],
               ["나동", "G", 1, "1층", 300.0, "소매점", None, "철근", 0],
               ["가동", "G", 1, "1층", 20.0, "계단실", None, "철근", 1],      # 부속 행은 빠진다
           ]}}}
    monkeypatch.setattr(building_floors, "load", lambda d: doc)
    parts, basis = use_check.floor_parts({"status": "error"}, "garosugil", "1100000000000000001", 1, "일반음식점")
    assert parts is None and "동이 여럿" in basis
    one = {**doc, "lots": {"1100000000000000001": {"floors": [doc["lots"]["1100000000000000001"]["floors"][0],
                                                            doc["lots"]["1100000000000000001"]["floors"][2]]}}}
    monkeypatch.setattr(building_floors, "load", lambda d: one)
    parts, _ = use_check.floor_parts({"status": "error"}, "garosugil", "1100000000000000001", 1, None)
    assert [p["purps"] for p in parts] == ["일반음식점"]
