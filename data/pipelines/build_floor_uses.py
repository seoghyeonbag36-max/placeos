"""[Page] 서울 빈 층의 건축물대장 용도코드 — gold/page_floor_uses.json (2026-12-26).

입점 점검(`services/use_check`)은 대장 용도**코드**가 있어야 별표1 호를 정한다. 빈 층 자료(`vacant_floor_units.json`)에는 용도 이름만 있어서
목록은 이름으로 짐작하고 자리 상세는 실시간 대장을 불렀고, 그래서 같은 층의 답이 화면마다 갈렸다. 빈 층의 코드만 한 표에 모아
목록 · 건물 3단계 · 자리 상세 · 후보 비교가 같은 재료로 답하게 한다(docs/decision-service-report-order-2026-12-26.md).

빈 층마다 그 층의 대장 행 가운데 빈 층 자료의 용도(`purps`)와 같은 행을 고르고, 여럿이면 가장 넓은 행의 코드를 쓴다 —
`build_vacant_floor_units._by_floor` 가 용도를 고른 규칙과 같다.

    dates  수집일 목록
    names  {용도코드: 용도 이름}
    lots   {pnu: [dates 자리, {층: [용도코드, ...]}]}      상권 구역이 겹친 지번을 다른 날 받았는데 그 사이 용도가 바뀌었으면 둘이다(지금 1건)

원천은 bronze(`bldg_flr_raw.json`)라 새 클론에서는 다시 만들 수 없다.
실행: python -m data.pipelines.build_floor_uses      (저장소 루트에서 · 20초쯤. worktree 면 PLACEOS_BRONZE_ROOT 로 원천 위치를 준다)
"""
from __future__ import annotations

import json
import sys

from data.collectors.common import BRONZE, GOLD
from data.config.hub_types import HUB_TYPES

OUT = GOLD / "page_floor_uses.json"


def code_of(rows: list[dict], floor: int, purps: str) -> str | None:
    """그 층(지상)의 대장 행 가운데 용도 이름이 같은 가장 넓은 행의 용도코드. 없으면 None."""
    same = [r for r in rows if str(r.get("flrGbCdNm") or "") in ("지상", "") and int(r.get("flrNo") or 0) == floor
            and str(r.get("mainPurpsCdNm") or "").strip() == purps]
    return (str(max(same, key=lambda r: float(r.get("area") or 0)).get("mainPurpsCd") or "").strip() or None) if same else None


def build() -> dict:
    days: dict[str, str] = {}
    codes: dict[str, dict[int, list[str]]] = {}
    names: dict[str, str] = {}
    for slug in sorted(HUB_TYPES):
        units = json.loads((GOLD / slug / "vacant_floor_units.json").read_text(encoding="utf-8"))["units"]
        lots = {u["pnu"] for u in units}
        rows: dict[str, tuple[str, list[dict]]] = {}
        for path in sorted((BRONZE / slug).glob("*/bldg_flr_raw.json")):          # 뒤에 받은 것이 앞을 덮는다(`_load_floor_rows` 와 같다)
            day = json.loads(path.read_text(encoding="utf-8"))
            rows |= {pnu: (path.parent.name, day[pnu]) for pnu in lots & set(day)}
        if not rows:
            raise SystemExit(f"원천이 없습니다: bronze/{slug} 의 bldg_flr_raw — worktree 면 PLACEOS_BRONZE_ROOT 를 준다")
        for u in units:
            day, items = rows.get(u["pnu"], ("", []))
            code = code_of(items, u["floor"], (u.get("purps") or "").strip())
            if code is None:
                continue
            if names.setdefault(code, u["purps"].strip()) != u["purps"].strip():
                raise SystemExit(f"용도코드 {code} 의 이름이 둘입니다: {names[code]} · {u['purps']}")
            days[u["pnu"]] = max(day, days.get(u["pnu"], ""))
            here = codes.setdefault(u["pnu"], {}).setdefault(u["floor"], [])
            if code not in here:
                here.append(code)
    dates = sorted(set(days.values()))
    return {"source": "건축물대장 층별개요(건축HUB)", "dates": dates, "names": dict(sorted(names.items())),
            "lots": {pnu: [dates.index(days[pnu]), {str(f): codes[pnu][f] for f in sorted(codes[pnu])}] for pnu in sorted(codes)}}


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    out = build()
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[floor-uses] 지번 {len(out['lots']):,} · 층 {sum(len(v[1]) for v in out['lots'].values()):,} · 용도코드 {len(out['names'])}종 · "
          f"수집일 {out['dates'][0]}~{out['dates'][-1]} · {OUT.stat().st_size / 1e6:.2f}MB → {OUT.name}")
