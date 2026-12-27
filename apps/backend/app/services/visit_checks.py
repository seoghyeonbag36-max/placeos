"""방문자 현장 확인 — 빈 층을 직접 가 본 사람이 셋 중 하나만 누른다(보고서 추가 1 · docs/decision-service-report-order-2026-12-26.md).

읽을 때 반드시 아는 것
- **확정 · 추정 표시를 바꾸지 않는다.** 빈 층 판정(data/gold)은 그대로 두고 「방문자 확인」으로 따로 적는다.
- **맞은 비율을 여기서 내지 않는다.** 가 보고 싶은 곳만 간 기록이라 골고루 뽑은 표본이 아니다. 비율은 미리 뽑아 둔 458곳 조사(KPI①)로만
  말하고 두 기록을 섞지 않는다 — 이 표를 라벨 파일로 옮기지 말 것.
- **누가 눌렀는지 모른다.** 장난으로 누를 수 있어 「몇 명이 눌렀다」까지만 말한다. 받는 것은 화면에 보이는 빈 층뿐이다(지어낸 자리는 안 받는다).
"""
from __future__ import annotations

from typing import Any

from sqlalchemy import inspect, select, update
from sqlalchemy.dialects import postgresql, sqlite
from sqlalchemy.orm import Session

from app.models.visit_check import VisitCheck
from app.services import building_floors, districts, floor_vacancy
from app.services.notices import today_kst

SEEN: tuple[str, ...] = ("empty", "open", "unsure")
NOTE = ("가 본 사람이 고른 곳의 기록이라 전체에서 몇 %가 맞는지는 말하지 못합니다 — 비율은 미리 뽑아 둔 458곳 조사로만 봅니다. "
        "누가 눌렀는지 모르므로 틀린 빈 층을 찾는 실마리로만 씁니다.")


def table_ready(db: Session) -> bool:
    return inspect(db.connection()).has_table(VisitCheck.__tablename__)


def vacant_unit(district_id: str, building_id: str, floor: int) -> dict | None:
    """그 상권 화면이 보여 주는 빈 층인가 — 빈 층의 단위는 (지번 · 층)이다."""
    pnu = building_floors.pnu_of(building_id)
    return next((u for u in (floor_vacancy.load(district_id) or {}).get("units") or []
                 if u.get("floor") == floor and building_floors.pnu_of(u.get("building_id") or "") == pnu), None)


def _by_floor(rows) -> dict[tuple[str, int], dict[str, Any]]:
    """(지번 · 층) → 답마다 몇 명 · 마지막 달. 고쳐 눌러 0 이 된 줄은 뺀다."""
    out: dict[tuple[str, int], dict[str, Any]] = {}
    for r in rows:
        if r.n > 0:
            got = out.setdefault((r.pnu, r.floor), {"district_id": r.district_id}).setdefault(r.seen, {"n": 0, "last": ""})
            got["n"] += r.n
            got["last"] = max(got["last"], r.month)
    return out


def of_building(db: Session, building_id: str) -> dict[str, dict[str, Any]]:
    """그 지번의 층마다 `{답: {n, last}}` — 화면은 「방문자 확인: 비어 있었음 2명, 마지막 2026년 12월」로 적는다."""
    rows = db.scalars(select(VisitCheck).where(VisitCheck.pnu == building_floors.pnu_of(building_id)))
    return {str(floor): {s: got[s] for s in SEEN if s in got} for (_, floor), got in _by_floor(rows).items()}


def add(db: Session, *, district_id: str, building_id: str, floor: int, seen: str, was: tuple[str, str] | None = None) -> str:
    """이 달에 1을 더하고 그 달을 돌려준다. 고쳐 눌렀으면(`was` = 앞에 누른 답 · 달) 앞의 1을 뺀다 — 한 브라우저는 한 층에 한 명이다."""
    pnu, month = building_floors.pnu_of(building_id), today_kst().strftime("%Y-%m")
    if was:
        db.execute(update(VisitCheck).where(VisitCheck.pnu == pnu, VisitCheck.floor == floor, VisitCheck.seen == was[0],
                                            VisitCheck.month == was[1], VisitCheck.n > 0).values(n=VisitCheck.n - 1))
    insert = {"postgresql": postgresql.insert, "sqlite": sqlite.insert}[db.get_bind().dialect.name]
    db.execute(insert(VisitCheck).values(pnu=pnu, floor=floor, seen=seen, month=month, district_id=district_id, n=1)
               .on_conflict_do_update(index_elements=["pnu", "floor", "seen", "month"], set_={"n": VisitCheck.n + 1}))
    db.commit()
    return month


def summary(db: Session) -> dict[str, Any]:
    """상권마다 확인이 붙은 빈 층 수와, 「영업 중이었어요」가 눌린 층(가서 고칠 곳)."""
    ready = table_ready(db)
    floors = _by_floor(db.scalars(select(VisitCheck))) if ready else {}
    out: dict[str, dict[str, Any]] = {}
    for (pnu, floor), got in sorted(floors.items()):
        did = got["district_id"]
        if did not in out:
            c = floor_vacancy.counts(did)
            out[did] = {"id": did, "name": (districts.get_district(did) or {}).get("name") or did,
                        "vacant": c["confirmed"] + c["probable"] if c else None, "checked": 0, **{s: 0 for s in SEEN}, "wrong": []}
        row = out[did]
        row["checked"] += 1
        for s in SEEN:
            row[s] += got.get(s, {}).get("n", 0)
        if "open" in got:
            unit = vacant_unit(did, pnu, floor)
            row["wrong"].append({"pnu": pnu, "floor": floor, "name": unit["n"] if unit else None, "certainty": unit["certainty"] if unit else None,
                                 **{s: got[s] for s in SEEN if s in got}})
    return {"ready": ready, "note": NOTE, "districts": sorted(out.values(), key=lambda d: (-d["open"], -d["checked"], d["name"]))}
