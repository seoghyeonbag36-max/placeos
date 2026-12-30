"""서울 5차 8거점(2026-12-29 등록) — 등록만 되고 서빙·기본 순회에 오르지 않으며, 게이트 근거·임대 표본 표기와 어긋나지 않는다."""
from __future__ import annotations

import json
import math
from pathlib import Path

from data.config import page_hubs as ph
from data.config.rone_districts import DISTRICT_RONE, SHARED_RONE

ROOT = Path(__file__).resolve().parents[2]
GATE = json.loads((ROOT / "reports" / "seoul_batch5_gate_2026-12-29.json").read_text(encoding="utf-8"))
NEW = ph.SEOUL_BATCH5_HUBS


def _m(a: ph.PageHub, b: ph.PageHub) -> float:
    return math.hypot((a.cx - b.cx) * 111320 * math.cos(math.radians(37.55)), (a.cy - b.cy) * 111000)


def test_registered_but_not_served_until_approved():
    assert len(NEW) == 8 and set(NEW) <= set(ph.ALL_HUBS)
    assert set(NEW) & set(ph.ACTIVE_HUBS) == set(ph.SEOUL_BATCH5_SERVED_HUBS) <= set(NEW)
    assert not (set(NEW) & set(ph.HUBS))
    assert all(hub.city == "seoul" and not hub.deferred for hub in NEW.values())


def test_registry_matches_the_gate_evidence():
    """등록한 중심·반경은 게이트를 잰 그 자리여야 한다 — 중심만 옮기고 게이트를 다시 안 재면 근거가 거짓이 된다."""
    rows = {r["slug"]: r for r in GATE["hubs"]}
    assert set(rows) == set(NEW)
    for slug, hub in NEW.items():
        r = rows[slug]
        assert (hub.name, hub.cx, hub.cy, hub.radius_m, hub.stores_radius_m) == (
            r["name"], r["lon"], r["lat"], r["radius_m"], r["stores_radius_m"]), slug
        assert r["stores_per_building"] <= GATE["rule"]["reject_stores_per_building_over"], slug
        assert (r["verdict"] == "주의") == (r["top10_lot_pct"] > GATE["rule"]["caution_top10_lot_pct_over"]), slug


def test_spacing_from_existing_seoul_hubs():
    """이격 1.0km — 예외는 종각·광화문(시청역 879m)과 이수(사당역 980m) 둘뿐이고, 새 거점끼리는 1.5km 이상이다."""
    # 6차 거점(2026-12-30)은 이 기준 시점 밖이다 — 5차의 「기존 거점」에 넣지 않는다(6차 이격은 test_seoul_batch6_hubs 가 본다).
    seoul = {s: h for s, h in ph.ALL_HUBS.items() if h.city == "seoul" and s not in ph.SEOUL_BATCH6_HUBS}
    close = {}
    for slug, hub in NEW.items():
        for other, o in seoul.items():
            if other == slug:
                continue
            d = _m(hub, o)
            assert d >= (1500 if other in NEW else 850), (slug, other, round(d))
            if d < 1000:
                close.setdefault(slug, set()).add(other)
    assert close == {"jonggak": {"cityhall", "ikseon"}, "isu": {"sadang"}}


def test_rent_sample_labels():
    """빌려 쓰는 넷만 공유로 적는다 — 화면이 「*」·rone-shared 로 밝히는 근거다."""
    assert {s: DISTRICT_RONE[s] for s in NEW} == {r["slug"]: r["rone"] for r in GATE["hubs"]}
    assert set(NEW) & SHARED_RONE == {"samseong", "daechi", "isu", "yongridan"}
