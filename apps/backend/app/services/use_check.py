"""입점 점검 — 이 층의 대장 용도 × 필지 용도지역 × 토지이음 행위제한으로 「내 업종이 들어갈 수 있나」를 세 단계로 답한다.

재료: `data/gold/page_use_check_inputs.json`(data.pipelines.build_use_check_inputs) + 호출자가 넘기는 그 층의 대장 행
(`building_ledger_live.summarise` 의 floors[층].parts — purps·code·area_m2).

판정 순서(보수적으로 — 위양성 「가능이라 했는데 막힘」은 설계로 막는다):
  1. 재료가 없으면 `missing_inputs` — 지어내지 않는다.
  2. 필지에 걸린 용도지역이 모두 그 행위를 금지하면 `zoning_prohibited`.
  3. 대장 층 용도의 별표1 호가 이 업종이 속할 수 있는 호와 다르면 `use_change_needed`.
  4. 조건부 가능 · 용도지역 둘 이상 · 다른 지역지구의 금지·조건 · 지구단위계획구역 · 면적 합계에 따라 분류가 갈림 ·
     같은 호 안의 다른 세부용도 — 하나라도 있으면 `needs_check`.
  5. 나머지가 `ledger_ok`(대장상 가능). **허가됨·입점 가능이 아니다.**

품목(`item` · data/config/founder_items)을 주면 업종이 아니라 그 품목으로 본다(2026-12-24). 업종과 분류가 다른데 행위제한을 받지 않은 품목은
받지 않았다고 답한다 — PC방을 헬스장 기준으로, 유흥주점을 일반음식점 기준으로 답하고 있었다. 건축법 밖에서 계약 뒤에 알면 늦는 법적 제한 넷도
여기서 본다(`_limits`): 학교 보호구역 · 소방 완비증명 · 담배소매인 거리 · 학원과 유해업소. 걸리면 「대장상 가능」으로 끝내지 않고 물어볼 곳을 적는다.

⚠ 별표1 호는 대장 용도**코드** 앞 두 자리에서 읽는다. 「휴게음식점」「학원」「체력단련장」은 이름이 같아도
  1종·2종 근생(또는 교육연구·운동시설)으로 갈린다(서울 원본 37종 · 2026-11-15 실측 → docs/finding-eum-landuse-2026-11-15.md).
⚠ 면적 기준은 토지이음 응답의 별표1 정의에서 온다. 그 기준은 「같은 건축물에서 그 용도로 쓰는 바닥면적의 합계」라
  층 하나의 면적으로는 하한만 안다 — 그래서 기준 미만이면 분류를 정하지 않고 확인 필요로 둔다.
"""
from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

_INPUTS = Path(__file__).resolve().parents[4] / "data" / "gold" / "page_use_check_inputs.json"
_TTL_SECONDS = 300.0
_cache: dict[str, Any] = {}

# 12업종(services/business_fit.INDUSTRIES 의 key) → 토지이음 행위명 · 대장에서 「같은 세부용도」로 보는 용도코드명.
# 행위명은 DTsearchLunCd 로 표기를 확인한 것만 쓴다(data/collectors/eum_landuse.ACT_NAMES 와 같아야 한다 — 시험이 대조한다).
INDUSTRY_ACTS: dict[str, dict] = {
    "cafe": {"act": "휴게음식점", "same": ("휴게음식점", "제과점")},
    "restaurant": {"act": "일반음식점", "same": ("일반음식점",)},
    "bar": {"act": "일반음식점", "same": ("일반음식점",),
            "note": "주점은 일반음식점 영업으로 본다 — 단란주점·유흥주점은 분류가 달라(별표1 제4호더목·제16호) 이 점검 밖입니다."},
    "beauty": {"act": "미용원", "same": ("미용원", "이(미)용원", "이용원")},
    "clinic": {"act": "의원", "same": ("의원", "치과의원", "한의원")},
    "pharmacy": {"act": "일용품을 판매하는 소매점", "same": ("소매점",),
                 "note": "약국은 별표1 제3호가목(의약품 등 일용품 소매점)으로 봅니다."},
    "convenience": {"act": "일용품을 판매하는 소매점", "same": ("소매점",)},
    "fashion": {"act": "일용품을 판매하는 소매점", "same": ("소매점",)},
    "education": {"act": "학원", "same": ("학원", "교습소")},
    "fitness": {"act": "체력단련장", "same": ("체력단련장",),
                "note": "헬스·필라테스 등 체력단련장 기준입니다 — 노래연습장·PC방·골프연습장은 분류가 달라 따로 확인해야 합니다."},
    # 숙박은 「일반숙박시설」 하나로만 조회했다 — 호텔(관광숙박시설 · 관광진흥법)·생활숙박시설·도시민박은 분류가 달라
    # 토지이음의 「금지」를 이 업종 전체의 금지로 단정하지 않는다(서울 상업지역 대부분이 금지로 온다 · 2026-11-15).
    "lodging": {"act": "일반숙박시설", "same": ("일반숙박시설",), "prohibit_as_check": True,
                "note": "숙박은 일반숙박시설(여관·모텔) 기준입니다 — 호텔(관광숙박시설)·생활숙박시설·도시민박은 분류와 규정이 달라 "
                        "따로 확인해야 하고, 그래서 토지이음의 「금지」도 확인 필요로 둡니다."},
    "culture": {"act": "미술관", "same": ("미술관", "전시장", "기타전시장"),
                "note": "전시(미술관·전시장) 기준입니다 — 공연장은 토지이음 행위 조회가 비어 이 점검 밖입니다."},
}

# 업종 기준과 다른 품목만 적는다 — 나머지는 업종 기준 그대로다. `act: None` 은 그 품목의 토지이음 행위를 받지 않은 것이라 답하지 않는다.
# 토지이음은 별표1의 목(目)마다 답하므로, 같은 목에 든 것은 받아 둔 행위로 본다(세탁소 ↔ 미용원 · 당구장 ↔ 체력단련장).
ITEM_ACTS: dict[str, dict] = {
    "bar-nightlife": {"act": None, "note": "유흥주점은 별표1 제16호 위락시설이라 일반음식점과 분류가 다릅니다."},
    "beauty-body": {"act": None, "note": "마사지·체형 관리는 안마원(별표1 제3호라목)·안마시술소(제4호러목)·미용업 가운데 무엇으로 신고하느냐에 따라 분류가 달라집니다."},
    "pharmacy-health": {"note": None},
    "pharmacy-device": {"note": None},
    "convenience-repair": {"act": None, "note": "옷 수선은 별표1 제3호다목, 가전·컴퓨터 수리점은 제4호너목이라 하나로 답할 수 없습니다."},
    "convenience-laundry": {"act": "미용원", "same": ("세탁소",),
                            "note": "세탁소는 미용원과 같은 별표1 제3호다목이라 그 행위제한으로 봅니다 — 배출시설 허가·신고 대상이면 분류가 다릅니다."},
    "education-consulting": {"act": None, "note": "교육 컨설팅은 학원이 아니라 사무소로 분류될 수 있습니다."},
    "education-study": {"act": None, "note": "독서실은 별표1 제4호타목이라 학원과 분류가 다르고, 스터디카페는 무엇으로 신고하느냐에 따라 달라집니다."},
    "education-martial": {"act": None, "note": "체육도장은 별표1 제3호마목(500㎡ 미만)이라 학원과 분류가 다릅니다."},
    "education-arts": {"note": "학원 기준입니다 — 볼룸댄스 같은 무도학원은 별표1 제16호 위락시설이라 분류가 다르고 학교 보호구역에서도 막힙니다."},
    "fitness-karaoke": {"act": "노래연습장", "same": ("노래연습장",), "note": None},
    "fitness-pc": {"act": None, "note": "PC방은 별표1 제4호사목(500㎡ 미만)이라 체력단련장과 분류가 다릅니다."},
    "fitness-arcade": {"act": None, "note": "게임장은 별표1 제4호사목(500㎡ 미만)이라 체력단련장과 분류가 다릅니다."},
    "fitness-billiards": {"same": ("당구장",), "note": "당구장은 체력단련장과 같은 별표1 제4호파목이라 그 행위제한으로 봅니다."},
    "fitness-golf": {"same": ("골프연습장",), "note": "골프연습장은 체력단련장과 같은 별표1 제4호파목이라 그 행위제한으로 봅니다."},
    "fitness-ball": {"same": ("테니스장", "볼링장"),
                     "note": "테니스장·볼링장 기준입니다(체력단련장과 같은 별표1 제4호파목) — 탁구장은 제3호마목이라 분류가 다릅니다."},
    "lodging-guesthouse": {"act": None, "note": "게스트하우스·민박은 무엇으로 신고하느냐(숙박업·관광숙박업·도시민박업)에 따라 분류가 달라집니다."},
    "lodging-monthly": {"act": None, "note": "고시원은 별표1 제4호거목 다중생활시설(500㎡ 미만)이라 일반숙박시설과 분류가 다릅니다."},
    "culture-event": {"act": None, "note": "전시·행사 대행은 전시장이 아니라 사무소로 분류될 수 있습니다."},
    **dict.fromkeys(("culture-souvenir", "culture-book", "culture-music"), {"act": "일용품을 판매하는 소매점", "same": ("소매점",), "note": None}),
}

# 건축법 시행령 별표1 호 이름(대장 용도코드 앞 두 자리와 같은 번호).
HO_NAMES = {1: "단독주택", 2: "공동주택", 3: "제1종 근린생활시설", 4: "제2종 근린생활시설", 5: "문화 및 집회시설",
            6: "종교시설", 7: "판매시설", 8: "운수시설", 9: "의료시설", 10: "교육연구시설", 11: "노유자시설",
            12: "수련시설", 13: "운동시설", 14: "업무시설", 15: "숙박시설", 16: "위락시설", 17: "공장"}

SRC_EUM = "토지이음 토지이용규제 행위제한정보(국토교통부 · data.go.kr 15058410)"
SRC_VWORLD = "V-World 토지이용계획속성(국토교통부)"
SRC_LEDGER = "건축물대장 층별개요(건축HUB)"
NOTE = ("허가 판정이 아닙니다. 건축물대장·토지이음 기재 기준이며, 영업신고·용도변경이 되는지는 관할 구청(건축과·위생과 등)에서 "
        "정해집니다. 개별 법령은 학교 보호구역·소방 완비증명·담배소매인 거리·학원과 유해업소 넷만, 그것도 걸릴 수 있는 품목에만 봅니다. "
        "지구단위계획 결정도서·그 밖의 법령(식품위생법 등)·건물 상태(정화조·주차·피난)는 이 점검에 들어 있지 않습니다.")
SOURCES = [
    {"name": "토지이음 토지이용계획 열람", "url": "https://www.eum.go.kr/web/ar/lu/luLandDet.jsp"},
    {"name": "국토교통부 토지이용규제정보서비스(행위제한)", "url": "https://www.data.go.kr/data/15058410/openapi.do"},
    {"name": "건축법 시행령 별표1(용도별 건축물의 종류)", "url": "https://www.law.go.kr/법령/건축법시행령"},
]

# ── 법적 제한 넷 — 근거와 빈 층에서 걸리는 비율은 docs/finding-founder-spot-extra-items-2026-12-24.md §3 ──────────────
ASK_DEFAULT = "관할 구청"
SCHOOL_ZONES = {"UOA110": "절대보호구역", "UOA120": "상대보호구역", "UOA100": "교육환경보호구역(절대·상대 구분이 없는 자료)"}
# 교육환경 보호에 관한 법률 제9조가 막는 품목 → (법이 부르는 이름, 유치원·대학 때문에 정한 구역이면 빠지나). 숙박은 품목을 몰라도 본다
SCHOOL_BANNED = {
    "bar-nightlife": ("유흥주점을", False), "fitness-karaoke": ("노래연습장을", True), "fitness-pc": ("PC방을", True), "fitness-arcade": ("게임장을", True),
    **dict.fromkeys(("lodging", "lodging-motel", "lodging-hotel"), ("숙박업·관광숙박업(일부 제외)을", False)),
    "lodging-guesthouse": ("숙박업·관광숙박업으로 신고하는 게스트하우스를", False),
}
# 다중이용업소법 시행령 제2조 — 음식점류는 1층 밖에서 넓을 때만, PC방·게임장은 1층 밖이면, 나머지는 어디서나
FIRE_ALWAYS = {"bar-nightlife": "유흥주점은", "fitness-karaoke": "노래연습장은", "lodging-monthly": "고시원은", "fitness-golf": "방으로 나눈 스크린골프장은"}
FIRE_OFF_GROUND = {"fitness-pc": "PC방은 1층이 아니면", "fitness-arcade": "게임장은 1층이 아니면"}
FIRE_FOOD = ("cafe", "restaurant", "bar")
TOBACCO_M = 100             # 법은 50m 이상, 구체적인 거리는 구청장이 정한다. 100m 로 정한 구가 있어(서초구) 넉넉한 쪽으로 묻는다
HAGWON_M2 = 1650            # 학원법 제5조 — 이 연면적부터는 같은 층과 바로 위아래 층만 막는다
HAGWON = ("education-academic", "education-music", "education-art", "education-arts")      # 학교 교과(예능 포함)를 가르치는 학원
# 답이 업종 기준과 다를 수 있는 품목 — 나머지는 업종의 답과 같다. 품목으로 가르는 규칙을 더하면 여기에도 넣는다(founder_spots 가 이 목록만 따로 센다)
ITEM_KEYS = frozenset({*ITEM_ACTS, *SCHOOL_BANNED, *FIRE_ALWAYS, *FIRE_OFF_GROUND, *HAGWON, "convenience-store"})
LIMIT_SOURCES = {
    "학교 보호구역": {"name": "교육환경 보호에 관한 법률(제8조·제9조)", "url": "https://www.law.go.kr/법령/교육환경보호에관한법률"},
    "소방 완비증명": {"name": "다중이용업소의 안전관리에 관한 특별법 시행령(제2조)", "url": "https://www.law.go.kr/법령/다중이용업소의안전관리에관한특별법시행령"},
    "담배소매인 거리": {"name": "담배사업법 시행규칙(제7조의3)", "url": "https://www.law.go.kr/법령/담배사업법시행규칙"},
    "학원과 유해업소": {"name": "학원의 설립ㆍ운영 및 과외교습에 관한 법률(제5조)", "url": "https://www.law.go.kr/법령/학원의설립ㆍ운영및과외교습에관한법률"},
}


def clear_cache() -> None:
    _cache.clear()


def _load() -> dict | None:
    now = time.monotonic()
    if _cache.get("data") is not None and now - _cache.get("at", 0.0) < _TTL_SECONDS:
        return _cache["data"]
    if not _INPUTS.exists():
        return None
    try:
        _cache["data"] = json.loads(_INPUTS.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    _cache["at"] = now
    return _cache["data"]


def ho_of(code: str | None) -> int | None:
    """대장 용도코드 → 별표1 호. 코드가 없거나 숫자가 아니면 None."""
    if not code or len(code) < 2 or not code[:2].isdigit():
        return None
    return int(code[:2])


def ho_name(ho: int | None) -> str:
    return HO_NAMES.get(ho, f"별표1 제{ho}호") if ho else "분류 미상"


def _law_label(law: dict) -> str:
    if not law.get("ho"):
        return law.get("ref", "")
    return f"제{law['ho']}호" + (f"{law['mok']}목" if law.get("mok") else "")


def _area_txt(v: float) -> str:
    return f"{v:,.0f}㎡"


def _verdict(rows: list[dict], refs: set[str]) -> tuple[str, list[dict]]:
    """한 지역지구의 행 중 관련 별표1 조문에 걸린 것 → ok | check | blocked | missing."""
    hit = [r for r in rows if any(l["ref"] in refs for l in r["laws"])]
    if not hit:
        return "missing", hit
    regs = {r["reg"] for r in hit}
    if regs == {"금지"}:
        return "blocked", hit
    if regs == {"가능"} and not any(r["c"] for r in hit):
        return "ok", hit
    return "check", hit


def _rows_text(hit: list[dict], data: dict) -> str:
    parts = []
    for r in hit:
        laws = "·".join(_law_label(l) for l in r["laws"])
        conds = [data["conds"][i] for i in r["c"] if i < len(data["conds"])]
        parts.append(f"{r['reg']}({laws})" + (f" — 조건: {' / '.join(conds)}" if conds else ""))
    return "; ".join(parts)


def gold_floor_parts(district: str, pnu: str, floor: int) -> list[dict] | None:
    """Gold 층 대장(`building_floors`) → 그 층의 행. 용도코드가 없어 별표1 호는 못 정한다(확인 필요로 간다)."""
    from app.services import building_floors

    doc = building_floors.load(district)
    lot = ((doc or {}).get("lots") or {}).get(pnu)
    if not doc or not lot:
        return None
    floors, _ = building_floors.rows_of(doc, lot)
    kind, no = ("G", floor) if floor > 0 else ("B", -floor)
    # 부속 행(atch)은 뺀다 — building_twin._ledger_by_level 과 같은 규칙. dong 은 같은 지번 여러 동을 가르려고 싣는다
    parts = [{"purps": r.get("purps"), "etc": r.get("etc"), "area_m2": float(r.get("area_m2") or 0), "code": None,
              "dong": r.get("dong") or ""}
             for r in floors if r.get("kind") == kind and r.get("no") == no and not r.get("atch")]
    return parts or None


def floor_parts(live: dict, district: str, pnu: str, floor: int, purps: str | None) -> tuple[list[dict] | None, str | None]:
    """그 층의 대장 행과 기준 — 실시간 건축HUB(용도코드 포함)를 먼저, 실패하면 Gold 층 대장. 빈 층은 `vacant_parts` 가 먼저다.

    층에 대장 행이 여럿이면(소매점 + 사무소 + 계단실 …) `check` 는 가장 넓은 행을 그 층 용도로 본다. 빈 자리의 용도가
    아닌 행이 잡히지 않게 자리의 대장 용도(`purps`)와 같은 행으로 좁힌다 — 같은 행이 없으면 층 전체를 둔다(11-15 리뷰).
    """
    from datetime import date

    parts = (((live.get("floors") or {}).get(str(floor)) or {}).get("parts")) if live.get("status") == "ok" else None
    basis: str | None = f"실시간 조회 {date.today().isoformat()}"
    if not parts:
        raw = gold_floor_parts(district, pnu, floor)
        if raw and len({p.get("dong") or "" for p in raw}) > 1:
            # 실시간 대장은 표제부의 동으로 행을 거르지만 Gold 는 못 거른다 — 다른 건물의 용도를 이 자리에 붙이지 않는다(11-15 리뷰)
            return None, "Gold 층 대장 — 같은 지번에 동이 여럿이라 이 자리에 잇지 못함"
        parts = raw
        basis = "Gold 층 대장(용도코드 없음)" if parts else None
    if parts and purps:
        parts = [p for p in parts if (p.get("purps") or "").strip() == purps.strip()] or parts
    return parts, basis


def _floor_uses() -> dict:
    """빈 층의 대장 용도코드 표(`data/pipelines/build_floor_uses.py`). 파일이 없으면 빈 표다 — 없다는 것은 기억하지 않는다."""
    if "uses" not in _cache:
        try:
            _cache["uses"] = json.loads(_INPUTS.with_name("page_floor_uses.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}
    return _cache["uses"]


def vacant_parts(pnu: str, floor: int, purps: str | None) -> tuple[list[dict], str] | None:
    """빈 층의 대장 용도와 코드, 수집일. 표에 없거나 자리의 용도(`purps`)와 다르면 None — 그때는 실시간 대장으로 간다.

    목록 · 건물 3단계 · 자리 상세 · 후보 비교가 모두 이것을 먼저 본다(2026-12-26). 한 곳이라도 다른 원천을 보면 같은 층의 답이 갈린다."""
    table = _floor_uses()
    day, floors = (table.get("lots") or {}).get(pnu) or (0, {})
    use = (purps or "").strip()
    code = next((c for c in floors.get(str(floor), []) if table["names"][c] == use), None)
    return ([{"purps": use, "etc": None, "area_m2": None, "code": code}], f"{table['dates'][day]} 수집") if code else None


def answers(district: str, *, industry: str | None = None, item: str | None = None, use_m2: float | None = None,
            building_id: str | None = None) -> list[dict] | None:
    """상권(또는 그 안 건물 하나)의 빈 층을 한 번에 점검한다 — 층 하나를 `check` 로 물은 답과 같다. 층 산출물이 없으면 None.

    `industry` 를 비우면 12업종 전부를 본다. 품목은 그 품목이 든 업종에만 쓴다."""
    from app.services import district_match, floor_vacancy

    found = floor_vacancy.load(district)
    if found is None:
        return None
    mine = (district_match._catalog().get(item) or {}).get("industry") if item else None
    out = []
    for u in found["units"]:
        if building_id and u.get("building_id") != building_id:
            continue
        parts, basis = vacant_parts(u["pnu"], u["floor"], u.get("purps")) or (None, None)
        got = {}
        for key in [industry] if industry else INDUSTRY_ACTS:
            r = check(u["pnu"], key, item=item if key == mine else None, floor=u["floor"], use_m2=use_m2, parts=parts,
                      area_m2=u.get("area_m2"), ledger_date=basis)
            got[key] = {"status": r["regulation_status"], "asks": sum(c["status"] == "check" for c in r["checks"])}
        out.append({**{k: u.get(k) for k in ("id", "building_id", "floor", "floor_label", "certainty", "area_m2", "purps")}, "answers": got})
    return out


def catalog_item(industry: str, item: str | None) -> dict | None:
    """품목 표의 그 품목. 모르는 품목이거나 다른 업종의 품목이면 None."""
    from app.services import district_match  # 품목 표의 단일 출처

    found = district_match._catalog().get(item)
    return found if found and found["industry"] == industry else None


def _next_to(a: int, b: int) -> bool:
    """같은 층이거나 바로 위아래 층인가. 0층이 없으므로 지하 1층(−1) 바로 위는 1층이다."""
    return abs((a if a < 0 else a - 1) - (b if b < 0 else b - 1)) <= 1


def _limits(key: str, industry: str, pnu: str, floor: int | None, area_m2: float | None, zones: list | None,
            vw_date: str | None) -> list[dict]:
    """법적 제한 넷 가운데 이 품목에 걸리는 줄. 자료가 없으면 「걸리지 않는다」가 아니라 확인 필요로 둔다."""
    from app.services import district_match, spot_facts

    out: list[dict] = []

    def add(item: str, status: str, reason: str, source: str, date: str | None, contact: str, estimated: bool = False) -> None:
        out.append({"item": item, "status": status, "reason": reason, "source": source, "source_date": date, "estimated": estimated,
                    "contact": contact if status == "check" else None})

    if key in SCHOOL_BANNED:
        name, spared = SCHOOL_BANNED[key]
        inside = [SCHOOL_ZONES[c] + ("(일부 걸침)" if rel == "저촉" else "") for c, rel in zones or [] if c in SCHOOL_ZONES]
        if not zones:
            state, why = "missing", "이 필지의 지역지구를 아직 받지 않아 학교 보호구역인지 모릅니다."
        elif not inside:
            state, why = "ok", "학교 보호구역 밖입니다."
        else:
            state = "check"
            why = (f"{' · '.join(inside)}에 듭니다. 여기서는 {name} 할 수 없고, 상대보호구역만 교육청 심의를 거쳐 풀릴 수 있습니다."
                   + (" 유치원·대학 때문에 정한 구역이면 해당하지 않는데, 어느 학교 때문인지는 자료에 없습니다." if spared else ""))
        add("학교 보호구역", state, why, f"{SRC_VWORLD} · 교육환경 보호에 관한 법률 제9조", vw_date, "교육지원청")

    fire = FIRE_ALWAYS.get(key) or (FIRE_OFF_GROUND.get(key) if floor not in (None, 1) else None)
    if fire:
        fire += " 면적과 상관없이 다중이용업입니다."
    elif industry in FIRE_FOOD and floor not in (None, 1):
        limit = 66 if floor < 0 else 100
        big = area_m2 is None or area_m2 >= limit
        fire = (f"음식점·카페·주점은 1층이 아니면 영업장 {limit}㎡부터 다중이용업입니다. "
                + (f"쓸 면적을 {area_m2:,.0f}㎡로 보았습니다." if area_m2 else "이 층의 면적을 몰라 해당하는지는 정하지 못했습니다."))
    if fire:
        need = key in FIRE_ALWAYS or key in FIRE_OFF_GROUND or big
        add("소방 완비증명", "check" if need else "ok",
            fire + (" 안전시설을 갖추고 소방서의 현장 확인을 거쳐 완비증명을 받아야 합니다." if need else " 면적으로는 해당하지 않습니다."),
            f"{SRC_LEDGER} · 다중이용업소의 안전관리에 관한 특별법 시행령 제2조", None, "소방서")

    if key == "convenience-store" or key in HAGWON:
        lot, as_of = spot_facts.lot(pnu), spot_facts.load().get("as_of") or {}
        if key == "convenience-store":
            metres = lot["tobacco_m"] if lot else None
            add("담배소매인 거리", "check" if metres is None or metres < TOBACCO_M else "ok",
                ("가장 가까운 담배소매인까지의 거리를 재지 못했습니다. " if metres is None else f"가장 가까운 담배소매인이 직선 {metres}m 거리에 있습니다. ")
                + "소매인 사이는 50m 이상이어야 하고 구체적인 거리는 구청장이 정합니다(서초구는 100m).",
                "지방행정 인허가정보(담배소매업) · 담배사업법 시행규칙 제7조의3", as_of.get("licences"), ASK_DEFAULT, estimated=metres is not None)
        else:
            near, total = (lot["harmful"], lot["area_m2"]) if lot else ([], None)
            blocked = [n for n in near if not total or total < HAGWON_M2 or None in (n[1], floor) or _next_to(n[1], floor)]
            catalog = district_match._catalog()
            names = " · ".join(f"{catalog[k]['label']}({'층 모름' if f is None else f'지하 {-f}층' if f < 0 else f'{f}층'})" for k, f in near)
            add("학원과 유해업소", "check" if blocked or not lot else "ok",
                (f"같은 건물에 유해업소가 있습니다: {names}. " if near else "이 지번의 유해업소 자료가 없습니다. " if not lot
                 else "같은 건물에 유흥주점·노래방·게임장·숙박업소가 없습니다. ")
                + f"학교 교과를 가르치는 학원은 유해업소와 같은 건물에 둘 수 없고, 연면적 {HAGWON_M2:,}㎡ 이상이면 같은 층 20m, 바로 위아래 층 6m 안만 막습니다."
                + (f" 이 건물의 연면적은 {total:,}㎡입니다." if near and total else "")
                + (" 바로 위아래 층이 아니라 해당하지 않습니다." if near and not blocked else ""),
                "소상공인 상가정보 · 학원의 설립ㆍ운영 및 과외교습에 관한 법률 제5조", (as_of.get("stores") or [None])[-1], "교육지원청")
    return out


def check(pnu: str, industry: str, *, item: str | None = None, floor: int | None = None, use_m2: float | None = None,
          parts: list[dict] | None = None, area_m2: float | None = None, ledger_date: str | None = None) -> dict | None:
    """한 층의 입점 점검. 모르는 업종 · 품목이면 None(호출자가 400). 재료가 없으면 missing_inputs 로 답한다.

    `item` 을 주면 업종이 아니라 품목의 기준으로 본다. `area_m2` 는 층(자리)의 면적, `use_m2` 는 창업자가 쓰려는 면적의 위쪽 끝이다 —
    층을 나눠 쓰면 소방 기준은 쓰는 만큼에만 걸린다."""
    chosen = catalog_item(industry, item) if item else None
    if industry not in INDUSTRY_ACTS or (item and chosen is None):
        return None
    from app.services.business_fit import _BY_KEY  # 업종 이름의 단일 출처

    spec = {**INDUSTRY_ACTS[industry], **ITEM_ACTS.get(item or "", {})}
    label = (_BY_KEY.get(industry) or {}).get("label", industry)
    asked = chosen["label"] if chosen else label
    act = spec["act"]
    data = _load()
    checks: list[dict] = []
    basis = (data or {}).get("basis") or {}
    vw_date, eum_date = basis.get("vworld_updated_max"), basis.get("eum_fetched")

    def add(name: str, status: str, reason: str, source: str, date: str | None, estimated: bool = False) -> None:
        checks.append({"item": name, "status": status, "reason": reason, "source": source,
                       "source_date": date, "estimated": estimated, "contact": None})

    zones = (data or {}).get("parcels", {}).get(pnu)
    names = (data or {}).get("zone_names", {})
    rules = (((data or {}).get("acts") or {}).get(pnu[:5]) or {}).get(act) if act else None

    # ① 필지 용도지역
    use_zones = [(c, rel) for c, rel in (zones or []) if c.startswith("UQA") and not c.startswith("UQA0")]
    if not zones or not use_zones:
        add("필지 용도지역", "missing",
            "이 필지의 지역지구를 아직 받지 않았습니다(지금은 서울 서빙 거점 빈 층 필지만 수집)." if not zones
            else "이 필지에 걸린 용도지역 코드가 응답에 없습니다.", SRC_VWORLD, vw_date)
    elif len(use_zones) > 1:
        add("필지 용도지역", "check",
            "대지가 용도지역 둘 이상에 걸립니다: " + ", ".join(f"{names.get(c, c)}({r})" for c, r in use_zones)
            + " — 어느 지역 규정을 따르는지는 국토의 계획 및 이용에 관한 법률 제84조(걸친 면적 등)로 정해집니다.",
            SRC_VWORLD, vw_date)
    else:
        c, r = use_zones[0]
        add("필지 용도지역", "ok", f"{names.get(c, c)}({r})", SRC_VWORLD, vw_date)

    # 이 행위가 속할 수 있는 별표1 조문 — 용도지역 행에서 모은다
    laws: dict[str, dict] = {}
    for c, _ in use_zones:
        for r in (rules or {}).get(c) or []:
            for l in r["laws"]:
                laws.setdefault(l["ref"], l)
    feasible = {ref: l for ref, l in laws.items() if not (area_m2 and l.get("max") and area_m2 >= l["max"])} or laws
    target_hos = {l["ho"] for l in feasible.values() if l.get("ho")}

    # ② 대장 층 용도
    ledger_state = "missing"
    floor_ho: int | None = None
    if not parts:
        add("대장 층 용도", "missing", "이 층의 건축물대장 용도를 받지 못했습니다.", SRC_LEDGER, ledger_date)
    else:
        main = max(parts, key=lambda p: p.get("area_m2") or 0)
        purps, floor_ho = main.get("purps") or "용도 미기재", ho_of(main.get("code"))
        others = [p.get("purps") for p in parts if p is not main and p.get("purps") and p.get("purps") != purps]
        tail = f" (같은 층 다른 기재: {', '.join(dict.fromkeys(others))})" if others else ""
        need = ", ".join(f"{ho_name(l['ho'])}(별표1 {_law_label(l)})" for l in feasible.values()) or "토지이음 응답 없음"
        if floor_ho is None:
            ledger_state = "check"
            add("대장 층 용도", "check", f"대장 용도 「{purps}」의 용도코드가 없어 별표1 분류를 정하지 못했습니다{tail}.",
                SRC_LEDGER, ledger_date)
        elif not target_hos:
            ledger_state = "check"
            add("대장 층 용도", "check", f"대장 용도 「{purps}」({ho_name(floor_ho)}) — 이 업종의 별표1 분류를 토지이음에서 받지 못해 "
                f"대조하지 못했습니다{tail}.", SRC_LEDGER, ledger_date)
        elif floor_ho in target_hos:
            if purps in spec["same"]:
                ledger_state = "ok"
                add("대장 층 용도", "ok", f"대장 용도 「{purps}」({ho_name(floor_ho)}) — 이 업종과 같은 세부용도입니다{tail}.",
                    SRC_LEDGER, ledger_date)
            else:
                ledger_state = "check"
                add("대장 층 용도", "check",
                    f"대장 용도 「{purps}」({ho_name(floor_ho)}) — 같은 {ho_name(floor_ho)} 안의 다른 세부용도입니다. "
                    f"건축물대장 기재내용 변경 대상인지 관할 구청에 확인하세요{tail}.", SRC_LEDGER, ledger_date)
        else:
            ledger_state = "blocked"
            add("대장 층 용도", "blocked",
                f"대장 용도 「{purps}」({ho_name(floor_ho)}) — 이 업종은 {need}로 분류돼 용도변경(신고·허가) 또는 대장 기재변경이 "
                f"필요합니다. 정화조·주차장 기준이 함께 바뀔 수 있어 관할 구청에 확인하세요{tail}.", SRC_LEDGER, ledger_date)

    # 용도지역 판정에 쓸 조문 — 대장 호가 맞으면 그 호의 조문, 아니면 가능한 조문 전부
    relevant = {ref for ref, l in feasible.items() if l.get("ho") == floor_ho} or set(feasible)

    # ③ 용도지역 행위제한
    zone_states = []
    zoning_state = "missing"
    if not act:
        add("용도지역 행위제한", "missing", f"「{asked}」의 토지이음 행위제한을 아직 받지 않았습니다. 분류가 다른 업종의 기준으로 대신 답하지 않습니다.",
            SRC_EUM, None)
    elif use_zones:
        texts = []
        for c, _ in use_zones:
            rows = (rules or {}).get(c)
            if rows is None:
                zone_states.append("missing")
                texts.append(f"{names.get(c, c)}: 미조회")
                continue
            st, hit = _verdict(rows, relevant)
            zone_states.append(st)
            texts.append(f"{names.get(c, c)} · {act}: " + (_rows_text(hit, data) if hit else "응답에 해당 행 없음"))
        if all(s == "missing" for s in zone_states) or any(t.endswith(": 미조회") for t in texts):
            z = "missing"   # 걸린 용도지역 중 하나라도 미조회면 판정하지 않는다
        elif all(s == "blocked" for s in zone_states):
            z = "blocked"
        elif all(s == "ok" for s in zone_states):
            z = "ok"
        else:
            z = "check"
        if z == "blocked" and spec.get("prohibit_as_check"):
            z = "check"
            texts.append("이 업종은 조회한 행위 하나로 대표되지 않아 금지를 단정하지 않습니다")
        add("용도지역 행위제한", z, " | ".join(texts), SRC_EUM, eum_date)
        zoning_state = z

    # ④ 다른 지역지구(용도지구·보호구역·지구단위계획 등)
    if zones:
        flagged, unfetched, seen, school = [], [], 0, False
        for c, _ in zones:
            if c in dict(use_zones) or c.startswith("UQA0"):
                continue
            nm = names.get(c, c)
            # 토지이음은 학교 보호구역에 늘 빈 목록을 준다 — 건축법 · 조례가 아니라 다른 법이 막아서다. 「규정 없음」으로 세지 않고 `_limits` 가 본다
            if c in SCHOOL_ZONES and not (rules or {}).get(c):
                school = True
                continue
            seen += 1
            if "지구단위계획" in nm:
                flagged.append(f"{nm} — 결정도서의 허용·불허 용도는 토지이음 행위제한 응답에 없습니다. 토지이음 열람이나 구청에서 확인하세요")
                continue
            # 받지 않은 지역지구를 「규정 없음」으로 세지 않는다 — 키가 없으면 미조회다(빈 목록 [] 만이 「규정 없음」).
            # 2026-11-15 리뷰: 한도로 못 받은 강남·송파·강동과 서초 일부 콜이 「맞음」·「대장상 가능」으로 새고 있었다.
            if not act:
                continue        # 행위를 모르는 품목 — 위에서 이미 「받지 않았다」고 적었다
            if rules is None or c not in rules:
                unfetched.append(nm)
                continue
            hit = [r for r in rules[c] if r["reg"] == "금지" or r["c"]]
            if hit:
                flagged.append(f"{nm} · {act}: {_rows_text(hit, data)}")
        if unfetched:
            add("다른 지역지구", "missing",
                f"토지이음 행위제한을 아직 받지 않은 지역지구가 있습니다: {', '.join(dict.fromkeys(unfetched))}"
                + (f" | {' | '.join(flagged)}" if flagged else ""), SRC_EUM, eum_date)
        elif flagged or act:
            add("다른 지역지구", "check" if flagged else "ok",
                " | ".join(flagged) if flagged else f"용도지역 밖 지역지구 {seen}개에서 이 행위를 막거나 조건을 다는 행이 없습니다."
                + (" 학교 보호구역은 토지이음이 답하지 않아 이 수에서 뺐습니다." if school else ""),
                SRC_EUM, eum_date)

    # ⑤ 면적 기준 — 같은 건물의 같은 용도 합계에 따라 별표1 분류가 갈리는가
    split = [l for l in feasible.values() if l.get("max") or l.get("min")]
    if len({l["ho"] for l in feasible.values()}) > 1 and split:
        bounds = sorted({v for l in split for v in (l.get("max"), l.get("min")) if v})
        add("면적 기준", "check",
            f"같은 건물에서 이 용도로 쓰는 바닥면적 합계가 {', '.join(_area_txt(b) for b in bounds)} 기준 어느 쪽이냐에 따라 "
            + " / ".join(f"{ho_name(l['ho'])}({_law_label(l)})" for l in feasible.values())
            + (f"로 갈립니다. 이 층 대장 면적은 {_area_txt(area_m2)}입니다." if area_m2 else "로 갈립니다."),
            SRC_EUM, eum_date)

    # ⑥ 법적 제한 넷 — 쓰려는 면적이 층보다 작으면 그만큼만 쓴다고 본다
    limits = _limits(item or industry, industry, pnu, floor, min((v for v in (area_m2, use_m2) if v), default=None), zones, vw_date)
    checks += limits
    alarms = [f"{c['item']}({c['contact']})" for c in limits if c["status"] == "check"]
    also = f" 따로 확인할 것: {' · '.join(alarms)}." if alarms else ""

    # 종합
    # 자료 없음 항목이 하나라도 있으면 판정하지 않는다 — 받지 않은 것을 「맞음」으로 세지 않는다
    if zoning_state == "missing" or ledger_state == "missing" or any(c["status"] == "missing" for c in checks):
        status = "missing_inputs"
        lacking = [c["item"] for c in checks if c["status"] == "missing"]
        # 「다른 지역지구이(가) 없어」는 「지역지구가 없다」로 읽힌다(11-15 프로덕션 확인) — 없는 것은 항목이 아니라 그 자료다
        headline = f"자료 부족 — {', '.join(lacking)} 자료를 아직 받지 못해 점검하지 않았습니다.{also}"
    elif zoning_state == "blocked":
        status = "zoning_prohibited"
        headline = f"용도지역상 금지 — 토지이음 행위제한에 이 필지의 용도지역에서 {act}이(가) 금지로 나옵니다.{also}"
    elif ledger_state == "blocked":
        status = "use_change_needed"
        headline = f"대장상 용도 변경 필요 — 지금 대장 용도로는 이 업종의 건축법 분류와 다릅니다.{also}"
    elif any(c["status"] == "check" for c in checks):
        status = "needs_check"
        asks = [c["contact"] or ASK_DEFAULT for c in checks if c["status"] == "check"]
        headline = f"확인 필요 — {len(asks)}가지를 {' · '.join(dict.fromkeys(asks))}에 확인해야 합니다."
    else:
        status = "ledger_ok"
        headline = "대장상 가능 — 대장 용도와 용도지역 행위제한이 이 업종과 맞습니다(허가 판정 아님)."
    return {"pnu": pnu, "industry": industry, "industry_label": label, "item": item, "item_label": chosen["label"] if chosen else None,
            "act": act, "regulation_status": status, "headline": headline, "scope": spec.get("note"), "checks": checks, "note": NOTE,
            "sources": SOURCES + [LIMIT_SOURCES[c["item"]] for c in limits], "permission": None}
