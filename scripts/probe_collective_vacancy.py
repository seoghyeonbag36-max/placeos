"""서울 집합건물(집합상가 포함) 공실 추정의 한계 실측 — Gold 만 읽는다(API 콜 없음). 2026-11-30.

무엇을 재나 (docs/finding-collective-vacancy-interior-2026-11-30.md):
  1. 재고 — 서울(PNU 11*) 거점 건물 마스터에서 집합(전유부 분모) vs 일반(층별개요 분모)의 분모 · 활성 점포 · 인허가 · 단순 공실.
     집합은 **필지(PNU) 단위로 한 번만** 센다 — 전유부 분모가 필지 단위라 한 필지의 동(폴리곤)마다 같은 값이 반복된다.
  2. 층 단위 대조 — 전유부 호실(층 · 면적) × 상가정보 점포(층). 대조군 = 일반건축물 점포 × 층별개요 층.
  3. 부스형 호실 — 호실 면적 10㎡ · 20㎡ 미만 비중(규모 띠별).
  4. 거점 3곳(청량리 · 가락 · 용산)의 집합 단순 공실 — R-ONE 집합상가 상권 공실률(보도 인용)과 맞대기용.

한계: Gold stores_lite 는 호수(hoNo)를 뺐다 → 호 단위 대조는 bronze stores_raw(로컬 PC)에서만 잴 수 있다.
      `vacancy_rate` 는 % 단위다. 점포는 (지번, 상호, 층, 위도)로 거점 간 중복을 지운다.

실행:  python scripts/probe_collective_vacancy.py [--out reports/collective_vacancy_probe_2026-11-30.json]
"""
from __future__ import annotations

import argparse
import collections as C
import glob
import gzip
import json
import statistics as st
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GOLD = ROOT / "data" / "gold"
BANDS = [(1, 4), (5, 19), (20, 99), (100, 499), (500, 10**9)]
HUBS_VS_RONE = {  # 거점 → R-ONE 집합상가 상권 공실률(2025 보도 인용 · 원자료 미대조 — 분기 표기가 매체마다 다름)
    "cheongnyangni": {"rone_area": "청량리", "rone_pct": 23.93, "note": "fnnews 2025Q2 · 한경/뉴스1 1분기 기사는 23.95"},
    "garak": {"rone_area": "가락시장", "rone_pct": 20.39, "note": "fnnews 2025Q2"},
    "yongsan": {"rone_area": "용산역", "rone_pct": 37.53, "note": "fnnews 2025Q2 · 한경/뉴스1·땅집고는 1분기로 보도"},
}


def band_name(n: int) -> str:
    for lo, hi in BANDS:
        if lo <= n <= hi:
            return f"{lo}~{hi}" if hi < 10**9 else f"{lo}~"
    return "0"


def load_master() -> tuple[dict, set]:
    out, hubs = {}, set()
    for p in sorted(glob.glob(str(GOLD / "*" / "page_building_master.geojson"))):
        try:
            g = json.loads(Path(p).read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        for f in g.get("features", []):
            pr = f["properties"]
            if str(pr.get("pnu", "")).startswith("11"):
                hubs.add(Path(p).parent.name)
                out.setdefault(pr["id"], pr)
    return out, hubs


def expos_by_lot(rows) -> list[dict]:
    """집합 — (PNU, 분모) 가 같으면 한 번만. 활성은 그 필지에서 가장 큰 값(동마다 같은 값이 반복된다)."""
    lots: dict = {}
    for r in rows:
        if r.get("capacity_method") != "expos_units":
            continue
        k = (r["pnu"], r.get("capacity"))
        if k not in lots or (r.get("active") or 0) > (lots[k].get("active") or 0):
            lots[k] = r
    return list(lots.values())


def summarize(rs: list[dict]) -> dict:
    cap = sum(r.get("capacity") or 0 for r in rs)
    filled = sum(min(r.get("active") or 0, r.get("capacity") or 0) for r in rs)
    vac = [r["vacancy_rate"] for r in rs if r.get("vacancy_rate") is not None]
    return {
        "n": len(rs), "capacity": cap,
        "active": sum(r.get("active") or 0 for r in rs),
        "licensed": sum(r.get("licensed") or 0 for r in rs),
        "naive_vacancy_pct": round(100 * (cap - filled) / cap, 1) if cap else None,
        "share_buildings_vac_ge50": round(sum(1 for v in vac if v >= 50) / len(vac), 3) if vac else None,
    }


def load_units_and_floors() -> tuple[dict, dict]:
    units, floors = {}, {}
    for p in sorted(glob.glob(str(GOLD / "*" / "building_floors.json.gz"))):
        try:
            with gzip.open(p) as fh:
                d = json.load(fh)
        except (OSError, ValueError):
            continue
        for pnu, v in d.get("lots", {}).items():
            if not pnu.startswith("11") or not isinstance(v, dict):
                continue
            if v.get("units"):
                units.setdefault(pnu, v["units"])
            elif v.get("floors"):
                fs = set()
                for f in v["floors"]:
                    kind, no = f[1], f[2]
                    if kind == "G" and no:
                        fs.add(int(no))
                    elif kind == "B" and no:
                        fs.add(-int(no))
                floors.setdefault(pnu, fs)
    return units, floors


def load_stores() -> dict:
    """lno → [floor, …] (floor: 지하 음수 · -99 지하 번호 없음 · None 층 미상)."""
    seen = {}
    for p in sorted(glob.glob(str(GOLD / "*" / "stores_lite.json.gz"))):
        try:
            with gzip.open(p) as fh:
                d = json.load(fh)
        except (OSError, ValueError):
            continue
        f = d["fields"]
        i_lno, i_fl, i_nm, i_lat = f.index("lno"), f.index("floor"), f.index("name"), f.index("lat")
        for r in d["rows"]:
            if r[i_lno] and str(r[i_lno]).startswith("11"):
                seen.setdefault((r[i_lno], r[i_nm], r[i_fl], r[i_lat]), r[i_fl])
    by = C.defaultdict(list)
    for (lno, *_), fl in seen.items():
        by[lno].append(fl)
    return by


def unit_floor(kind: str, no) -> int | None:
    if kind == "B":
        return -int(no) if no else -99
    if kind == "G":
        return int(no) if no else None
    return None


def floor_match(units: dict, stores: dict) -> dict:
    agg = C.defaultdict(C.Counter)
    areas = C.defaultdict(list)
    for pnu, us in units.items():
        b = band_name(len(us))
        a = agg[b]
        sf = stores.get(pnu, [])
        a["lots"] += 1
        a["units"] += len(us)
        a["stores"] += len(sf)
        a["floor_known"] += sum(1 for x in sf if x is not None and x != -99)
        for u in us:
            ar = u[4] or 0
            areas[b].append(ar)
            a["lt10"] += ar < 10
            a["lt20"] += ar < 20
        byf = C.Counter(unit_floor(u[1], u[2]) for u in us)
        sfc = C.Counter(x for x in sf if x is not None and x != -99)
        a["filled_lot"] += min(len(sf), len(us))
        a["filled_floor"] += sum(min(sfc.get(fl, 0), n) for fl, n in byf.items() if fl is not None)
        a["on_unit_floor"] += sum(n for fl, n in sfc.items() if fl in byf)
        a["off_unit_floor"] += sum(n for fl, n in sfc.items() if fl not in byf)
    out = {}
    total = C.Counter()
    for lo, hi in BANDS:
        b = band_name(lo)
        a = agg.get(b)
        if not a:
            continue
        total.update(a)
        out[b] = _floor_row(a, areas[b])
    out["전체"] = _floor_row(total, [x for v in areas.values() for x in v])
    return out


def _floor_row(a: C.Counter, areas: list[float]) -> dict:
    known = a["on_unit_floor"] + a["off_unit_floor"]
    return {
        "lots": a["lots"], "units": a["units"], "stores": a["stores"],
        "store_floor_recorded": round(a["floor_known"] / a["stores"], 3) if a["stores"] else None,
        "recorded_floor_has_commercial_unit": round(a["on_unit_floor"] / known, 3) if known else None,
        "units_lt10m2": round(a["lt10"] / a["units"], 3), "units_lt20m2": round(a["lt20"] / a["units"], 3),
        "unit_area_median_m2": round(st.median(areas), 1) if areas else None,
        "naive_vacancy_lot_pct": round(100 * (1 - a["filled_lot"] / a["units"]), 1),
        "naive_vacancy_floor_pct": round(100 * (1 - a["filled_floor"] / a["units"]), 1),
    }


def control_general(floors: dict, units: dict, stores: dict) -> dict:
    n = known = on = 0
    for lno, fls in stores.items():
        if lno in units or lno not in floors:
            continue
        for fl in fls:
            n += 1
            if fl is None or fl == -99:
                continue
            known += 1
            on += fl in floors[lno]
    return {"lots": len(floors), "stores": n, "store_floor_recorded": round(known / n, 3),
            "recorded_floor_on_ledger": round(on / known, 3)}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT / "reports" / "collective_vacancy_probe_2026-11-30.json"))
    args = ap.parse_args()

    master, hubs = load_master()
    groups = C.defaultdict(list)
    for r in master.values():
        groups[r.get("capacity_method")].append(r)
    lots = expos_by_lot(master.values())
    stock = {"floor_ouln": summarize(groups["floor_ouln"]), "floor_approx": summarize(groups["floor_approx"]),
             "expos_units_by_lot": summarize(lots)}
    bands = {band_name(lo): summarize([r for r in lots if lo <= (r.get("capacity") or 0) <= hi]) for lo, hi in BANDS}
    big = [r for r in lots if (r.get("capacity") or 0) >= 100]
    denom = stock["floor_ouln"]["capacity"] + stock["expos_units_by_lot"]["capacity"]
    ratio = {}
    for name, rs in (("floor_ouln", groups["floor_ouln"]), ("expos_units_by_lot", lots)):
        xs = [(r.get("licensed") or 0) / r["active"] for r in rs if (r.get("active") or 0) > 0]
        ratio[name] = round(st.median(xs), 2)

    units, floors = load_units_and_floors()
    stores = load_stores()
    master_lots = {r["pnu"] for r in lots}
    hubs_cmp = {}
    for slug, ref in HUBS_VS_RONE.items():
        p = GOLD / slug / "page_building_master.geojson"
        if not p.exists():
            continue
        rows = [f["properties"] for f in json.loads(p.read_text(encoding="utf-8"))["features"]]
        hl = expos_by_lot(rows)
        hubs_cmp[slug] = {**ref, "all": summarize(hl),
                          "lt100": summarize([r for r in hl if r["capacity"] < 100]),
                          "ge100": summarize([r for r in hl if r["capacity"] >= 100])}

    out = {
        "as_of": "2026-11-30", "source": "data/gold/*/{page_building_master.geojson,building_floors.json.gz,stores_lite.json.gz}",
        "seoul_hubs": len(hubs), "seoul_buildings": len(master),
        "seoul_stores_dedup": sum(len(v) for v in stores.values()),
        "stock": stock, "expos_bands_by_capacity": bands,
        "expos_share_of_commercial_denominator": round(stock["expos_units_by_lot"]["capacity"] / denom, 3),
        "expos_ge100": {"lots": len(big), "units": sum(r["capacity"] for r in big),
                        "share_of_expos_units": round(sum(r["capacity"] for r in big) / stock["expos_units_by_lot"]["capacity"], 3)},
        "licensed_to_active_median": ratio,
        "unit_lists": {"lots_with_units": len(units), "master_expos_lots": len(master_lots),
                       "overlap": len(master_lots & set(units))},
        "floor_match_by_unit_count": floor_match(units, stores),
        "control_general_buildings": control_general(floors, units, stores),
        "hubs_vs_rone_reported": hubs_cmp,
    }
    Path(args.out).parent.mkdir(parents=True, exist_ok=True)
    Path(args.out).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    s, e = out["stock"], out["floor_match_by_unit_count"]["전체"]
    print(f"서울 거점 {out['seoul_hubs']} · 건물 {out['seoul_buildings']:,} · 점포 {out['seoul_stores_dedup']:,}")
    print(f"단순 공실 — 일반(층) {s['floor_ouln']['naive_vacancy_pct']}% · 집합(필지) {s['expos_units_by_lot']['naive_vacancy_pct']}% · "
          f"집합 몫 {out['expos_share_of_commercial_denominator']:.1%} · 100호↑ {out['expos_ge100']}")
    for b, v in out["expos_bands_by_capacity"].items():
        print(f"  집합 {b:8s} 필지 {v['n']:5,d} · 분모 {v['capacity']:7,d} · 단순 공실 {v['naive_vacancy_pct']}%")
    print(f"층 대조 — 점포 층 기재 {e['store_floor_recorded']:.1%} · 상업 호실 층 {e['recorded_floor_has_commercial_unit']:.1%} · "
          f"필지 {e['naive_vacancy_lot_pct']}% → 층 {e['naive_vacancy_floor_pct']}% | 대조군 {out['control_general_buildings']}")
    print(f"호실 목록 필지 {out['unit_lists']}")
    for slug, v in hubs_cmp.items():
        print(f"  {slug}: 집합 {v['all']['naive_vacancy_pct']}% (<100호 {v['lt100']['naive_vacancy_pct']}% · ≥100호 {v['ge100']['naive_vacancy_pct']}%) vs R-ONE {v['rone_area']} {v['rone_pct']}%")
    print(f"→ {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
