"""[Page] 서울 빈 층이 있는 지번의 자리 정보 — gold/page_spot_facts.json.

창업자 경로의 「어떤 자리를 찾으세요?」(2026-12-24 사용자 지시 · docs/decision-founder-spot-conditions-2026-12-24.md)와 자리 상세의
폐업 이력 · 법적 제한이 읽는다. 읽는 쪽은 `apps/backend/app/services/spot_facts.py` 하나다.

지번마다(`FIELDS` 순서) — **모르는 것은 null 이다. 「없음」이 아니다.**
- `big_road`  대로변인가. V-World 토지특성의 도로 접면이 「광대…」인 필지다. 중로는 넣지 않는다(도로명주소와 대조하니 절반이 「…길」이었다).
  필지의 성질이라 가게 문이 큰길 쪽인지는 모른다.
- `elevator`  승용 승강기가 있나(건축물대장 표제부). 한 지번에 본 건물이 여럿이고 서로 다르면 어느 건물인지 몰라 null.
- `area_m2`   건물 연면적. 학원과 유해업소 규정이 1,650㎡ 로 갈린다(학원법 제5조). 본 건물이 여럿이면 null.
- `tobacco_m` 영업 중인 담배소매인까지의 직선거리(m).
- `harmful`   같은 지번에서 영업 중인 유해업소 [품목, 층] — 학원법 제5조가 막는 업소 가운데 상가정보로 셀 수 있는 것.
- `closed`    최근 `YEARS` 년에 닫은 인허가 업소 [닫은 날, 연 날, 묶음(`KINDS`), 주소에 적힌 층들, 업태, 이름]. 지번 단위라 같은 땅의 다른 동일 수 있다.

`answers` 는 업종 · 품목마다 폐업을 아는 묶음이다. 여기 없는 품목은 폐업 자료가 없는 것이지 폐업이 없는 것이 아니다.
`big_road_share` 는 품목마다 [대로변 필지의 가게 수, 접면을 아는 가게 수] — 질문 화면의 참고 비율이다.

기존 `building_history.json` 을 읽지 않는 이유: 거점마다 한 파일(서울 합 56MB)이라 자리 하나를 보려고 차례로 열게 되고, 업태가 빈 줄(약국 ·
노래방 · 당구장 등 10%)은 무슨 가게였는지 알 수 없다.

원천은 bronze 라 새 클론에서는 다시 만들 수 없다.
실행: python -m data.pipelines.build_spot_facts      (저장소 루트에서 · 1분쯤. worktree 면 PLACEOS_BRONZE_ROOT 로 원천 위치를 준다)
"""
from __future__ import annotations

import gzip
import json
import mmap
import re
from collections import Counter, defaultdict
from collections.abc import Iterator
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from data.collectors.common import BRONZE, GOLD, latest_bronze
from data.collectors.vworld_landchar import road_group
from data.config.founder_items import ITEMS
from data.config.hub_types import HUB_TYPES
from data.pipelines.build_building_history import address_codes, address_pnu

OUT = GOLD / "page_spot_facts.json"
YEARS = 10
FIELDS = ["big_road", "elevator", "area_m2", "tobacco_m", "harmful", "closed"]
HARMFUL = ("bar-nightlife", "fitness-karaoke", "fitness-arcade", "lodging-motel", "lodging-hotel")   # PC방은 2020년에 빠졌다

# 인허가 묶음 → (화면 이름, 이 묶음으로 폐업을 아는 업종 · 품목). 숙박은 넣지 않는다 — 닫은 기록이 거의 없어 「폐업 없음」이 거짓이 된다
KINDS: dict[str, tuple[str, tuple[str, ...]]] = {
    "cafe": ("카페·빵집", ("cafe",)),
    "restaurant": ("음식점", ("restaurant",)),
    "bar": ("술집", ("bar",)),
    "beauty": ("미용실·피부관리·네일", ("beauty", "beauty-hair", "beauty-skin", "beauty-nail")),
    "clinic": ("병·의원", ("clinic",)),
    "pharmacy": ("약국", ("pharmacy", "pharmacy-drug")),
    "convenience": ("편의점", ("convenience", "convenience-store")),
    "martial": ("체육도장", ("education-martial",)),
    "karaoke": ("노래방", ("fitness", "fitness-karaoke")),
    "pc": ("PC방", ("fitness", "fitness-pc")),
    "arcade": ("게임장", ("fitness", "fitness-arcade")),
    "billiards": ("당구장", ("fitness", "fitness-billiards")),
    "gym": ("헬스장", ("fitness", "fitness-gym")),
    "golf": ("골프 연습장", ("fitness", "fitness-golf")),
}
_WHOLE = ("cafe", "restaurant", "bar", "clinic")        # 모든 품목이 한 묶음에 드는 업종

_TYPE = {
    **dict.fromkeys(("커피숍", "까페", "과자점", "아이스크림", "전통찻집", "떡카페", "키즈카페", "라이브카페", "다방"), "cafe"),
    **dict.fromkeys(("호프/통닭", "정종/대포집/소주방", "감성주점", "룸살롱", "카바레", "스텐드바", "간이주점", "비어(바)살롱", "노래클럽",
                     "고고(디스코)클럽"), "bar"),
    **dict.fromkeys(("한식", "분식", "경양식", "일식", "중국식", "외국음식전문점(인도,태국등)", "뷔페식", "식육(숯불구이)", "김밥(도시락)", "횟집",
                     "냉면집", "패밀리레스트랑", "탕류(보신용)", "패스트푸드", "통닭(치킨)", "복어취급"), "restaurant"),
    "편의점": "convenience",
}
_SERVICE = {
    "제과점영업": "cafe", "단란주점": "bar", "유흥주점": "bar", "미용업": "beauty", "이용업": "beauty", "의원": "clinic", "병원": "clinic",
    "약국": "pharmacy", "안전상비의약품판매": "convenience", "체육도장업": "martial", "노래연습장업": "karaoke",
    "인터넷컴퓨터게임시설제공업": "pc", "게임제공업": "arcade", "복합유통게임제공업": "arcade", "당구장업": "billiards",
    "체력단련장업": "gym", "골프연습장업": "golf",
}
_FLOOR = re.compile(r"(지하|지상|[Bb])?\s*(\d+(?:\s*[,~]\s*\d+)*)\s*층")
# 「대명길 40, 3층」의 40 은 건물 번호다 — 층으로 읽지 않게 도로명 · 동 뒤의 번호를 먼저 지운다(「가동 3층」은 남는다)
_HOUSE_NO = re.compile(r"(?:(?:로|길)\s*(?:지하\s*)?|(?:동|가|리)\s+(?:산\s*)?)\d+(?:-\d+)?(?!\d|-|\s*층)")
_DECODER = json.JSONDecoder()


def kind_of(service: str, business: str) -> str | None:
    """인허가 업종(`svc`) · 업태(`UPTAENM`) → 묶음. 업태가 더 좁으니 먼저 본다. 즉석판매 · 백화점처럼 어느 품목인지 모르는 것은 None."""
    return _TYPE.get(business) or _SERVICE.get(service)


def floors_in(*addresses: str) -> list[int]:
    """주소에 적힌 층(지하는 음수). 앞 주소에 없으면 다음 주소를 본다. 적혀 있지 않으면 빈 목록 — 모른다는 뜻이다."""
    for address in addresses:
        found = set()
        for m in _FLOOR.finditer(_HOUSE_NO.sub(" ", address)):
            sign = -1 if m[1] in ("지하", "B", "b") else 1
            for part in m[2].split(","):
                ends = [int(n) for n in part.split("~")]
                found |= {sign * n for n in range(ends[0], ends[-1] + 1) if 0 < n < 100}
        if found:
            return sorted(found)
    return []


def one_store(rows: list[list]) -> list[list]:
    """편의점은 휴게음식점 신고와 안전상비의약품 판매 등록이 따로 실린다 — 같은 지번에서 기간이 겹치는 줄은 한 가게로 묶는다.
    하나라도 영업 중이면 그 가게는 닫은 것이 아니다(닫은 날이 빈다)."""
    out: list[list] = []
    for row in sorted(rows, key=lambda r: r[1]):
        last = out[-1] if out else None
        if last and (last[0] is None or row[1] < last[0]):
            last[0] = None if None in (last[0], row[0]) else max(last[0], row[0])
            last[3] = last[3] or row[3]
        else:
            out.append(list(row))
    return out


def _digits(value: object) -> str | None:
    d = re.sub(r"\D", "", str(value or ""))
    return d if len(d) == 8 else None


def _stream(path: Path) -> Iterator[dict]:
    """JSON 배열을 한 행씩 — 통째로 풀면 거점 하나에 200MB 를 넘긴다."""
    text = path.read_text(encoding="utf-8")
    i = text.find("{")
    while i >= 0:
        row, end = _DECODER.raw_decode(text, i)
        yield row
        i = text.find("{", end)


def _licences(slug: str, lots: set[str]) -> tuple[str, dict, dict]:
    """(수집일, {관리번호: (지번, 닫은 날, 연 날, 묶음, 층들, 업태, 이름)}, {관리번호: 영업 중인 담배소매인 좌표})."""
    path, stores = latest_bronze(slug, "licensing_biz.json"), latest_bronze(slug, "stores_raw.json")
    if path is None or stores is None:
        raise SystemExit(f"원천이 없습니다: bronze/{slug} 의 licensing_biz · stores_raw — worktree 면 PLACEOS_BRONZE_ROOT 를 준다")
    codes = address_codes([{"lnoCd": r.get("lnoCd"), "lnoAdr": r.get("lnoAdr")} for r in _stream(stores)])
    shops, tobacco = {}, {}
    for r in _stream(path):
        service, state = str(r.get("svc") or ""), str(r.get("TRDSTATEGBN") or "").strip()
        if service == "담배소매업":
            x, y = str(r.get("X") or "").strip(), str(r.get("Y") or "").strip()
            if state == "01" and x and y:
                tobacco[r["MGTNO"]] = (float(x), float(y))
            continue
        business = str(r.get("UPTAENM") or "").strip()
        kind, start, end = kind_of(service, business), _digits(r.get("APVPERMYMD")), _digits(r.get("DCBYMD"))
        # 03 폐업 · 04 취소·말소. 휴업(02)과 관할이 바뀐 전출·제외(05)는 닫은 것으로 세지 않는다
        if not kind or not start or (state != "01" and not (state in ("03", "04") and end)):
            continue
        address = str(r.get("SITEWHLADDR") or "")
        pnu = address_pnu(address, codes)
        if pnu in lots:
            shops[r["MGTNO"]] = (pnu, None if state == "01" else end, start, kind, floors_in(str(r.get("RDNWHLADDR") or ""), address), business,
                                 str(r.get("BPLCNM") or "").strip())
    return path.parent.name, shops, tobacco


def read_titles(path: Path, lots: set[str]) -> dict[str, list[dict]]:
    """표제부 행만 — 전유부가 함께 든 큰 파일이라 `"title": [` 자리를 찾아 그 배열만 푼다."""
    out: dict[str, list[dict]] = {}
    with path.open("rb") as fh, mmap.mmap(fh.fileno(), 0, access=mmap.ACCESS_READ) as raw:
        i = raw.find(b'"title": [')
        while i >= 0:
            j = i + 10 if raw[i + 10:i + 11] == b"]" else raw.find(b"\n    ]", i) + 5
            for r in json.loads(raw[i + 9:j + 1]):
                pnu = f'{r["sigunguCd"]}{r["bjdongCd"]}{int(r["platGbCd"]) + 1}{r["bun"]}{r["ji"]}'
                if pnu in lots:
                    out.setdefault(pnu, []).append(r)
            i = raw.find(b'"title": [', j)
    return out


def building_of(titles: list[dict]) -> tuple[bool | None, int | None]:
    """(승강기, 연면적) — 본 건물이 여럿이면 어느 건물인지 모른다. 승강기는 모두 같을 때만, 연면적은 하나일 때만 답한다."""
    main = [r for r in titles if "부속" not in str(r.get("mainAtchGbCdNm"))] or titles
    lifts = {float(r.get("rideUseElvtCnt") or 0) > 0 for r in main}
    area = float(main[0].get("totArea") or 0) if len(main) == 1 else 0
    return lifts.pop() if len(lifts) == 1 else None, round(area) or None


def _hub(slug: str) -> tuple[dict, str, dict, dict, dict, str]:
    """거점 하나 — (빈 층 지번 → 좌표, 인허가 수집일, 인허가 업소, 담배소매인, 지번 → (승강기, 연면적), 대장 수집일)."""
    units = json.loads((GOLD / slug / "vacant_floor_units.json").read_text(encoding="utf-8"))["units"]
    lots = {u["pnu"]: (u["lng"], u["lat"]) for u in units}
    titles: dict[str, list[dict]] = {}
    dated = ""
    for path in sorted((BRONZE / slug).glob("*/bldg_ledger_raw.json")):       # 뒤에 받은 것이 앞을 덮는다
        titles.update(read_titles(path, set(lots)))
        dated = path.parent.name
    day, shops, tobacco = _licences(slug, set(lots))
    return lots, day, shops, tobacco, {p: building_of(t) for p, t in titles.items()}, dated


def _stores() -> tuple[dict[str, set], dict[str, Counter], list[str]]:
    """상가정보 — 지번마다 유해업소, 품목마다 지번별 가게 수. 구역이 겹친 상권의 같은 가게는 한 번만 센다."""
    item_of = {code: i["key"] for i in ITEMS for code in i["codes"]}
    harmful: dict[str, set] = defaultdict(set)
    where: dict[str, Counter] = defaultdict(Counter)
    seen, dates = set(), set()
    for slug in sorted(HUB_TYPES):
        with gzip.open(GOLD / slug / "stores_lite.json.gz", "rt", encoding="utf-8") as fh:
            doc = json.load(fh)
        dates.add(doc["as_of"])
        at = {k: i for i, k in enumerate(doc["fields"])}
        for row in doc["rows"]:
            lot, key, floor = str(row[at["lno"]] or ""), item_of.get(row[at["scls"]]), row[at["floor"]]
            store = (row[at["name"]], lot, row[at["scls"]], floor)
            if not key or store in seen:
                continue
            seen.add(store)
            where[key][lot] += 1
            if key in HARMFUL:
                harmful[lot].add((key, floor))
    return harmful, where, [min(dates), max(dates)]


def _nearest(lots: dict[str, tuple[float, float]], shops: set[tuple[float, float]]) -> dict[str, int]:
    """빈 층 지번에서 가장 가까운 담배소매인까지 직선거리(m). 인허가 좌표는 EPSG:5174(중부원점 TM)다."""
    import numpy as np
    from pyproj import Transformer

    keys, there = sorted(lots), np.array(sorted(shops))
    x, y = Transformer.from_crs(4326, 5174, always_xy=True).transform([lots[k][0] for k in keys], [lots[k][1] for k in keys])
    return {k: round(float(np.sqrt(((there - p) ** 2).sum(1).min()))) for k, p in zip(keys, np.c_[x, y])}


def build() -> dict:
    lots: dict[str, tuple[float, float]] = {}
    shops: dict[str, tuple] = {}
    tobacco: dict[str, tuple[float, float]] = {}
    buildings: dict[str, tuple[bool | None, int | None]] = {}
    days, dated = set(), set()
    with ProcessPoolExecutor(4) as pool:
        for a, day, b, c, d, title_day in pool.map(_hub, sorted(HUB_TYPES)):
            lots |= a
            shops |= b
            tobacco |= c
            buildings |= d
            days.add(day)
            dated.add(title_day)
    parcels = json.loads((BRONZE / "landchar" / "landchar_seoul.json").read_text(encoding="utf-8"))["parcels"]
    faces = {p: [y for y in (v.get("v") or {}).get("y") or [] if y[1] and y[1] != "지정되지않음"] for p, v in parcels.items()}
    big = {p: road_group(rows[-1][1]) == "대로변" for p, rows in faces.items() if rows}
    harmful, where, stores_as_of = _stores()
    away = _nearest(lots, set(tobacco.values()))

    since = str(int(min(days)[:4]) - YEARS) + min(days)[5:].replace("-", "")
    by_lot: dict[str, list[list]] = defaultdict(list)
    for pnu, *row in shops.values():
        by_lot[pnu].append(row)
    closed = {}
    for pnu, rows in by_lot.items():
        stores = [r for r in rows if r[2] != "convenience"] + one_store([r for r in rows if r[2] == "convenience"])
        closed[pnu] = sorted((r for r in stores if r[0] and r[0] >= since), reverse=True)

    industry = {i["key"]: i["industry"] for i in ITEMS}
    answers: dict[str, list[str]] = {}
    for key in [*dict.fromkeys(industry.values()), *industry]:
        kinds = [k for k, (_, keys) in KINDS.items() if key in keys or (industry.get(key) in _WHOLE and industry[key] in keys)]
        if kinds:
            answers[key] = kinds
    return {
        "as_of": {"licences": min(days), "ledger": [min(dated), max(dated)], "stores": stores_as_of,
                  "road": max(rows[-1][0] for rows in faces.values() if rows)},
        "years": YEARS, "kinds": {k: name for k, (name, _) in KINDS.items()}, "answers": answers,
        "big_road_share": {i["key"]: [sum(n for p, n in where[i["key"]].items() if big.get(p)), sum(n for p, n in where[i["key"]].items() if p in big)]
                           for i in ITEMS},
        "fields": FIELDS,
        "lots": {p: [big.get(p), *buildings.get(p, (None, None)), away[p], sorted(harmful.get(p, ()), key=lambda h: (h[0], h[1] or 0)), closed.get(p, [])]
                 for p in sorted(lots)},
    }


if __name__ == "__main__":
    out = build()
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    rows = list(out["lots"].values())
    print(f"[spot-facts] 지번 {len(rows)} · 인허가 {out['as_of']['licences']} · 대장 {out['as_of']['ledger']} · {OUT.stat().st_size / 1e6:.2f}MB → {OUT.name}")
    print("  대로변", Counter(r[0] for r in rows), "· 승강기", Counter(r[1] for r in rows), "· 연면적 모름", sum(r[2] is None for r in rows))
    print("  담배소매인 50m 안", sum(r[3] < 50 for r in rows), "· 100m 안", sum(r[3] < 100 for r in rows), "· 유해업소 있는 지번", sum(bool(r[4]) for r in rows))
    print(f"  최근 {YEARS}년에 닫은 가게가 있는 지번", sum(bool(r[5]) for r in rows), "·", Counter(c[2] for r in rows for c in r[5]).most_common())
    print("  닫은 가게의 층이 적힌 비율", f"{sum(bool(c[3]) for r in rows for c in r[5]) / max(1, sum(len(r[5]) for r in rows)):.0%}")
