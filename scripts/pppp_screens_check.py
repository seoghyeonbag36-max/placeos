#!/usr/bin/env python
"""PPPP 화면 보존 규칙의 실화면 검사 — jsdom 가드가 원리상 못 보는 것을 실제 브라우저로 잰다.

## 왜 필요한가

2026-10-21 사용자 확정 규칙: 「Platform/Page/Posting/Program 의 구현 화면은 절대 화면에서 제외하지 않는다」
(루트 CLAUDE.md 「PPPP 화면 보존 규칙」 · docs/decision-pppp-screens-always-on-2026-10-21.md).

가드 테스트 `apps/frontend/src/ppppScreens.test.tsx` 는 CI 에서 돌고 빨개지면 배포를 막는다. 그런데 jsdom 이라
두 가지는 원리상 못 본다:

  1. **CSS 파일로 숨김** — jsdom 은 CSS 파일을 읽지 않는다. 메뉴 탭을 `display:none` 으로 감춰도 초록이다.
  2. **브라우저가 낸 이벤트의 순서** — 탭의 `<a href>` · 주소창 · 뒤로가기가 낸 hashchange 는 리스너 사이마다
     렌더가 낀다. 10-21 에 바로 이것 때문에, 흐름을 주소로 바로 열면 허브 탭 「지도」가 #/explore → #/home 으로
     튕겼다 — 그때 테스트 339건은 전부 초록이었다.

⚠ 같은 페이지에서 해시만 바꿔 옮겨 다니면 그 튕김이 가려진다(흐름 앱이 나중에 다시 마운트되기 때문). 그래서 진입로
검사는 매번 **새 페이지로 주소를 바로 연 뒤** 누른다(10-21 에 한 번 그렇게 놓쳤다).

## 무엇을 재는가

  ⚠ 2026-12-24 사용자 승인(「예시 그대로」)으로 메뉴가 좌측 레일에서 **왼쪽 패널 위쪽 탭**(`nav.dock`)으로 옮겨 왔다. 재는 것은 그대로이고
    (같은 `nav button[data-track]`), 접은 패널 · 내린 휴대폰 시트에서도 탭이 눌리는지(P9 · P10)를 더했다.
  ⚠ 2026-12-01 사용자 지시로 Plan(키 posting)은 **화면 설정으로만** 숨긴다 — 기대값은 앱과 같은 설정
    (apps/frontend/src/lib/screenFlags.ts 의 PLAN_ON_SCREEN)을 읽어 정한다. 끈 동안 아래의 「넷」은 셋(Platform·Page·Proposal) ·
    「네 단계」는 「세 단계」 · 「→ Plan」 없음이고, P1b 가 옛 주소 track=posting 이 Page 를 여는지 잰다.

  P1  #/explore 를 바로 열면(로그인 없이) 메뉴에 Platform·Page·Proposal·Plan 넷이 이 순서로 **보인다**(2026-11-29 넷 —
      Proposal(입점 희망서)을 새로 두고 그전 Proposal(입점 계산 · 키 posting)은 이름만 Plan)
  P2  네 버튼이 각자 자기 화면을 연다 — 「상권 정체성」 · 「지도 데이터 레이어」 · 「입점 희망서」 · 「입점 계산」이 **보인다**
  P3  흐름의 「지도」 진입로 — 허브 탭(데스크톱 상단 · 휴대폰 하단) · 상권 소개 「지도에서 자세히」 · 빈 자리 목록 「지도」
      — 을 누르고 2.5초 뒤에도 #/explore 에 머물며 메뉴 네 트랙이 보인다
  P4  지도 탐색이 흐름에서 고른 상권으로 열린다(설계서 5판 §10 C2) — Platform · Page 의 상권 선택 값
  P5  랜딩의 PPPP 질문(#how · 넷)이 접히지 않고 보인다
  P6  (2026-10-24) 홈의 새 입구 — 계약 전 세 단계를 다 마친 홈(11-22 부터 ④ 는 「개업 후」라 세지 않는다)의 주 버튼 「지도에서 내 자리 보기」 · 지도 미리보기 「지도에서 이어
      보기」 · 칩 「상권 Platform」 — 를 누르고 2.5초 뒤에도 #/explore?track=… 에 머물며 메뉴 네 트랙이 보이고, 그 트랙 화면이
      서며(Page 면 고른 건물이 골라져 「← 건물 목록」이 보인다) 메뉴의 현재 트랙이 맞다. 새 입구는 같은 네 화면으로 간다
  P7  (2026-11-01) 상권 소개(R2) 하단 주 버튼 「이 상권 네 단계로 따져 보기」(그전 「빈 자리 보기」 · 11-29 까지 「세 단계」 · 버튼 위 한 줄
      「Platform → Page → Proposal → Plan」이 보이는지도 잰다) — 데스크톱 ·
      휴대폰에서 #/district/{상권} 을 바로 열고 누르면 2.5초 뒤에도 #/explore?track=platform&district={상권} 에 머물며 메뉴 네 트랙이
      보이고, Platform 이 현재 트랙이며 Platform 의 상권 선택 값이 그 상권이다. 버튼 글자가 한 줄인지 데스크톱 · 390px · 360px 에서 잰다
  P9  (2026-12-24) 데스크톱에서 패널을 접어도(Platform · Page) 메뉴 트랙이 다 화면 안에 있고 **눌린다** — 다른 것에 덮였는지까지 본다.
      접은 채로 다른 트랙을 누르면 그 화면이 선다
  P10 (2026-12-24) 휴대폰(390px · 320px)에서 시트를 끝까지 내려도(Platform · Page · Proposal) 메뉴 트랙이 다 화면 안에 있고 눌린다
  (기록만) 콘솔 에러 · API 5xx — 지도 키(.env)가 없는 로컬에서는 지도 칸이 「지도를 불러오지 못했습니다」로 선다.
  그건 이 규칙과 무관하다(지도 SDK 는 메뉴·패널을 가리지 않는다).

## 실행 — 백엔드·프론트를 먼저 띄운다(/verify 「띄우기」)

    # 터미널 1  cd apps\\backend ; py -3.11 -m uvicorn app.main:app --port 8000
    # 터미널 2  cd apps\\frontend ; npm run dev
    set PYTHONIOENCODING=utf-8
    py -3.11 scripts/pppp_screens_check.py                         # 첫 gold 상권으로
    py -3.11 scripts/pppp_screens_check.py --district bulgwang --screens
    py -3.11 scripts/pppp_screens_check.py --headed --slowmo 300   # 브라우저 창을 띄워 눈으로 따라 본다(2026-10-24)

⚠ 프론트는 **localhost:5173** 으로 띄운다 — 네이버 지도 키에 등록된 로컬 주소가 그것뿐이라, 다른 포트에서는 지도 인증(401)이
  깨져 SDK 가 스스로 무너지고 화면이 하얗게 될 수 있다(규칙과 무관한 헛실패).

종료코드 0 = 전부 통과, 1 = 하나라도 실패. 결과는 `reports/pppp_screens/result.json`(+ `--screens` 면 PNG) — git 밖이다.
흐름 · App.tsx · 랜딩 · 메뉴를 건드린 변경은 /verify 에서 이 검사를 돌린다.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FLOW_KEY = "placeos.flow.v1"
# PLAN_KEY("placeos.flow.plan.v1" · ④ 작게 확인의 검증 계획)는 2026-11-22 에 걷었다 — 홈의 ④ 는 이제 「개업 후」(지도 탐색 Program 입구)라
# 「다 봤다」를 계약 전 ①~③ 으로만 센다. 그래서 P6 씨앗에 검증 계획을 심을 필요가 없다.

def plan_on_screen() -> bool:
    """앱과 같은 설정을 읽는다 — apps/frontend/src/lib/screenFlags.ts 의 PLAN_ON_SCREEN(2026-12-01 사용자 지시로 Plan 을 화면에서만 숨김).
    값을 못 읽으면 검사를 멈춘다(기대값을 짐작하지 않는다)."""
    src = (ROOT / "apps" / "frontend" / "src" / "lib" / "screenFlags.ts").read_text(encoding="utf-8")
    m = re.search(r"export const PLAN_ON_SCREEN(?::\s*boolean)?\s*=\s*(true|false)", src)
    if not m:
        raise SystemExit("lib/screenFlags.ts 에서 PLAN_ON_SCREEN 을 못 읽었다")
    return m.group(1) == "true"


PLAN_ON = plan_on_screen()
# 메뉴 트랙 — 네 트랙(2026-11-29)에서 **설정으로 숨긴 Plan 만** 뺀다(2026-12-01). 셋 중 하나라도 빠지면 실패한다
ALL_TRACKS = ["Platform", "Page", "Proposal", "Plan"]
TRACKS = [t for t in ALL_TRACKS if PLAN_ON or t != "Plan"]
# 메뉴 탭 → 그 화면이 섰다는 표지(역할 · 접근성 이름). Page(MapShell)만 TrackMapFrame 패널이 아니라 레이어 묶음이다.
# 2026-11-30 사용자 승인(화면설계서 6판 6-1): Proposal · Plan 은 지도 위 패널(complementary)이 아니라 **한 페이지씩 화면**(region · components/step/StepFlow)이다.
# 2026-12-25 부터 Proposal 은 그 옆 무대에 Platform · Page 와 같은 지도를 켠다 — 표지는 그대로다
ALL_PANELS = [("Platform", "complementary", "상권 정체성"), ("Page", "group", "지도 데이터 레이어"),
              ("Proposal", "region", "입점 희망서"), ("Plan", "region", "입점 계산")]
PANELS = [p for p in ALL_PANELS if p[0] in TRACKS]
# 랜딩 #how 의 트랙(data-track) — 메뉴와 같은 규칙
LANDING_TRACKS = ["platform", "page", "proposal", "posting"] if PLAN_ON else ["platform", "page", "proposal"]
SETTLE_MS = 2500
# 상권 소개(R2) 하단 주 버튼(2026-11-01 사용자 결정) — flow/screens/Find.tsx 의 PPPP_CTA 와 같은 글자
R2_CTA = "이 상권 네 단계로 따져 보기" if PLAN_ON else "이 상권 세 단계로 따져 보기"
# 그 버튼 위 한 줄 — 「네 단계」의 이름(Find.tsx 의 PPPP_STEPS). 메뉴 순서와 같아야 한다
R2_STEPS = "Platform → Page → Proposal → Plan" if PLAN_ON else "Platform → Page → Proposal"
# 버튼 글자가 버튼 안에 한 줄로 드는가 — 넘침(scrollWidth > clientWidth)과 줄 수(글자 범위의 줄 사각형 top 개수)
FIT_JS = ("b => { const r = document.createRange(); r.selectNodeContents(b); "
          "const tops = new Set([...r.getClientRects()].map((x) => Math.round(x.top))); "
          "return { sw: b.scrollWidth, cw: b.clientWidth, lines: tops.size }; }")
# 하단 고정 버튼 영역이 본문을 가리는가 — 맨 아래로 내린 뒤 잰다. 본문 글자 범위의 아래끝이 영역 위끝보다 위여야 하고(gap >= 0),
# 마지막 버튼 · 링크의 가운데를 누르면 영역이 아니라 그것이 받아야 한다
CLEAR_JS = ("() => { const cta = document.querySelector('.fl-cta').getBoundingClientRect(); "
            "const body = document.querySelector('.fl-main .fl-body'); const r = document.createRange(); r.selectNodeContents(body); "
            "const acts = [...body.querySelectorAll('a, button, summary')].filter((e) => e.getBoundingClientRect().height > 0); "
            "const last = acts[acts.length - 1]; const lb = last ? last.getBoundingClientRect() : null; "
            "const hit = lb ? document.elementFromPoint(lb.left + lb.width / 2, lb.top + lb.height / 2) : null; "
            "return { cta_h: Math.round(cta.height), gap: Math.round(cta.top - r.getBoundingClientRect().bottom), "
            "last: last ? last.innerText.trim().slice(0, 30) : null, last_hit_cta: !!(hit && hit.closest('.fl-cta')) }; }")


def wait_http(url: str, timeout: int = 180) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            with urllib.request.urlopen(url, timeout=10) as r:
                if r.status < 500:
                    return
        except Exception:
            pass
        time.sleep(1)
    raise SystemExit(f"응답 없음: {url} — 백엔드·프론트를 먼저 띄운다(이 파일 머리말 「실행」)")


def get_json(url: str):
    with urllib.request.urlopen(url, timeout=60) as r:
        return json.loads(r.read().decode("utf-8"))


def first_space(base: str, district_id: str) -> dict | None:
    """그 상권의 빈 자리 하나(건물 id · 좌표가 있는 것) — 흐름의 빈 자리 목록(R3)과 같은 출처: 임대시세 매물, 없으면 층 목록"""
    for path, key in ((f"/api/v1/heatmap/rent?district={district_id}", "listings"),
                      (f"/api/v1/commercial-districts/{district_id}/floor-vacancies?limit=50", "units")):
        try:
            rows = get_json(base + path).get(key, [])
        except Exception:
            continue
        for r in rows:
            if r.get("building_id") and r.get("lat") is not None and r.get("lng") is not None:
                return {"id": r["id"], "building_id": r["building_id"], "name": r.get("name") or r.get("n") or r["building_id"],
                        "floor": r.get("floor"), "lat": r["lat"], "lng": r["lng"]}
    return None


class Report:
    def __init__(self) -> None:
        self.checks: list[dict] = []

    def add(self, cid: str, ok: bool, detail) -> None:
        self.checks.append({"id": cid, "ok": bool(ok), "detail": detail})
        print(f"{'PASS' if ok else 'FAIL'}  {cid}  {json.dumps(detail, ensure_ascii=False)}", flush=True)

    @property
    def failed(self) -> list[dict]:
        return [c for c in self.checks if not c["ok"]]


def menu(page) -> list[list]:
    """메뉴 트랙 버튼 — [라벨, 보이는가]"""
    btns = page.locator("nav button[data-track]")
    return [[b.inner_text().strip(), b.is_visible()] for b in btns.all()]


def menu_ok(state: list[list]) -> bool:
    return [name for name, _ in state] == TRACKS and all(vis for _, vis in state)


# 탭이 정말 눌리는가 — 버튼 가운데가 화면 안에 있고, 그 자리를 누르면 그 탭이 받는가(다른 것이 덮으면 is_visible 은 여전히 참이다)
PRESS_JS = ("() => [...document.querySelectorAll('nav button[data-track]')].map((b) => { const r = b.getBoundingClientRect(); "
            "const x = r.left + r.width / 2, y = r.top + r.height / 2; const inside = x >= 0 && y >= 0 && r.bottom <= innerHeight && r.right <= innerWidth; "
            "const hit = inside ? document.elementFromPoint(x, y) : null; const at = hit && hit.closest('nav [data-track]'); "
            "return [b.innerText.trim(), !!at && at.dataset.track === b.dataset.track]; })")


def settled(page) -> dict:
    """누른 뒤 SETTLE_MS 기다려도 #/explore 에 머물며 메뉴 네 트랙이 보이는가 — 10-21 #/explore → #/home 되감기를 잡은 자리"""
    page.wait_for_timeout(SETTLE_MS)
    return {"hash": page.evaluate("() => location.hash"), "menu": menu(page)}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--base", default="http://localhost:5173", help="프론트(Vite) 주소 — /api 는 그 프록시를 탄다")
    ap.add_argument("--district", default=None, help="흐름에서 고른 상권 id(기본: 첫 gold 상권)")
    ap.add_argument("--out", default=str(ROOT / "reports" / "pppp_screens"))
    ap.add_argument("--screens", action="store_true", help="화면마다 PNG 를 남긴다")
    ap.add_argument("--headed", action="store_true", help="브라우저 창을 띄운다 — 사람이 눈으로 따라 볼 때")
    ap.add_argument("--slowmo", type=int, default=0, help="동작마다 멈출 ms(--headed 와 같이 — 눈으로 따라갈 수 있게)")
    ap.add_argument("--require-map-tiles", action="store_true", help="지도 타일의 실수신과 요청 실패 여부도 검사한다")
    args = ap.parse_args()

    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    from playwright.sync_api import sync_playwright  # 설치 확인을 실행 시점으로 미룬다

    base = args.base.rstrip("/")
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    wait_http(base + "/")
    wait_http(base + "/api/v1/commercial-districts")
    gold = [d for d in get_json(base + "/api/v1/commercial-districts") if d.get("vacancy_source") == "gold"]
    if not gold:
        raise SystemExit("gold 상권이 없다 — 백엔드가 Gold 산출물을 읽는지부터 본다")
    target = next((d for d in gold if d["id"] == args.district), None) if args.district else gold[0]
    if target is None:
        raise SystemExit(f"--district {args.district} 는 gold 상권이 아니다")
    industries = get_json(base + "/api/v1/ai/industries").get("industries", [])
    industry = next((i for i in industries if i.get("model_label")), industries[0] if industries else None)
    flow = {"v": 1, "goal": "start", "industryKey": industry["key"] if industry else None, "districtId": target["id"]}
    seed = f"localStorage.setItem('{FLOW_KEY}', {json.dumps(json.dumps(flow))})"
    # P6 — 계약 전 세 단계(상권·빈 자리·비용)를 다 마친 흐름 답. 자리는 그 상권의 실제 빈 자리(건물 id 가 있는 것) 하나다 — 지어낸
    # 건물 id 로는 Page 가 「선택한 건물을 찾지 못했습니다」를 띄워 「고른 건물이 골라진다」를 잴 수 없다
    space = first_space(base, target["id"])
    done_seed = None
    if space:
        floor = space.get("floor")
        done = {**flow, "spaceId": space["id"], "spaceLabel": f"{space['name']} {floor}층" if floor and floor >= 1 else space["name"],
                "spaceAt": {"buildingId": space["building_id"], "name": space["name"], "lat": space["lat"], "lng": space["lng"]},
                "premium": {"kind": "none"}}
        done_seed = f"localStorage.setItem('{FLOW_KEY}', {json.dumps(json.dumps(done))})"

    rep = Report()
    errors: list[str] = []
    bad_api: list[str] = []

    failed_tiles: list[str] = []

    def is_tile(url: str) -> bool:
        return "/styles/" in url and ".png?" in url and (
            url.startswith("https://nrbe.pstatic.net/") or url.startswith("http://nrbe.map.naver.net/")
        )

    def watch(page, tag: str):
        page.on("pageerror", lambda e: errors.append(f"[{tag}] pageerror: {e}"))
        page.on("console", lambda m: errors.append(f"[{tag}] console.error: {m.text}") if m.type == "error" else None)
        page.on("response", lambda r: bad_api.append(f"[{tag}] {r.status} {r.url}") if "/api/" in r.url and r.status >= 500 else None)
        if args.require_map_tiles:
            page.on("requestfailed", lambda r: failed_tiles.append(f"[{tag}] {r.url}") if
                    is_tile(r.url) and r.failure != "net::ERR_ABORTED" else None)
            page.on("response", lambda r: failed_tiles.append(f"[{tag}] {r.url}") if
                    is_tile(r.url) and r.status >= 400 else None)
        return page

    def shot(page, name: str) -> None:
        if args.screens:
            page.screenshot(path=str(out / f"{name}.png"))

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=not args.headed, slow_mo=args.slowmo)
        desk = dict(viewport={"width": 1440, "height": 900}, locale="ko-KR")
        clean = browser.new_context(**desk)                      # 흐름 답 없음 — 랜딩 · 로그인 없이 바로 연 지도 탐색
        flowctx = browser.new_context(**desk)                    # 흐름 답(상권·업종)을 심은 데스크톱
        flowctx.add_init_script(seed)
        mobile = browser.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True, has_touch=True)
        mobile.add_init_script(seed)

        # P1 · P2 — 로그인 없이 #/explore 를 바로 연다
        pg = watch(clean.new_page(), "explore")
        pg.goto(base + "/#/explore")
        pg.locator("nav button[data-track]").first.wait_for(timeout=60000)
        state = menu(pg)
        rep.add(f"P1 메뉴 {len(TRACKS)}트랙 · 순서 · 보임" + ("" if PLAN_ON else "(Plan 은 설정으로 숨김)"), menu_ok(state), state)
        for name, role, label in PANELS:
            pg.get_by_role("button", name=name, exact=True).click()
            try:
                pg.get_by_role(role, name=label).first.wait_for(state="visible", timeout=60000)
                ok = True
            except Exception:
                ok = False
            current = pg.get_by_role("button", name=name, exact=True).get_attribute("aria-current")
            rep.add(f"P2 {name} → 「{label}」", ok and current == "page", {"visible": ok, "aria-current": current})
            shot(pg, f"p2-{name.lower()}")
        pg.close()

        # P1b(2026-12-01) — Plan 은 설정(lib/screenFlags)으로만 숨긴다: 숨긴 동안 옛 주소 track=posting 은 Page 를 연다
        if not PLAN_ON:
            pg = watch(clean.new_page(), "plan-url")
            pg.goto(base + f"/#/explore?track=posting&district={target['id']}")
            pg.locator("nav button[data-track]").first.wait_for(timeout=60000)
            try:
                pg.get_by_role("group", name="지도 데이터 레이어").first.wait_for(state="visible", timeout=60000)
                page_shown = True
            except Exception:
                page_shown = False
            st = settled(pg)
            current = pg.get_by_role("button", name="Page", exact=True).get_attribute("aria-current")
            plan_btn = pg.locator("nav button[data-track=posting]").count()
            rep.add("P1b 옛 주소 track=posting 은 Page 를 연다(Plan 숨김)", page_shown and current == "page" and plan_btn == 0 and menu_ok(st["menu"]),
                    {**st, "page_panel": page_shown, "aria-current": current, "plan_buttons": plan_btn})
            shot(pg, "p1b-plan-url")
            pg.close()

        # P3 — 흐름의 진입로. 매번 새 페이지로 주소를 바로 연다(같은 페이지에서 옮기면 튕김이 가려진다)
        def entry(ctx, cid: str, start_hash: str, press) -> None:
            page = watch(ctx.new_page(), cid)
            page.goto(base + "/" + start_hash)
            try:
                press(page)
                st = settled(page)
                rep.add(cid, st["hash"] == "#/explore" and menu_ok(st["menu"]), st)
            except Exception as e:  # 버튼을 못 찾는 것도 실패다
                rep.add(cid, False, {"error": str(e).splitlines()[0][:200]})
            shot(page, cid.split()[0].lower())
            page.close()

        def hub_desktop(page):
            tab = page.locator(".fl-tabs-top").get_by_role("link", name="지도", exact=True)
            tab.wait_for(state="visible", timeout=60000)
            page.wait_for_timeout(800)
            tab.click()

        def hub_mobile(page):
            tab = page.locator(".fl-tabbar").get_by_role("link", name="지도", exact=True)
            tab.wait_for(state="visible", timeout=60000)
            page.wait_for_timeout(800)
            tab.tap()

        def district_more(page):
            btn = page.get_by_role("button", name="지도에서 자세히", exact=True)
            btn.wait_for(state="visible", timeout=60000)
            btn.click()

        def spaces_map(page):
            page.locator("h1.fl-title").filter(has_text="빈 자리").first.wait_for(timeout=60000)
            btn = page.get_by_role("button", name="지도", exact=True)
            btn.wait_for(state="visible", timeout=60000)
            btn.click()

        entry(flowctx, "P3a 허브 탭 「지도」(데스크톱 · #/home 바로 열기)", "#/home", hub_desktop)
        entry(mobile, "P3b 허브 탭 「지도」(휴대폰 · #/home 바로 열기)", "#/home", hub_mobile)
        entry(flowctx, f"P3c 상권 소개 「지도에서 자세히」(#/district/{target['id']})", f"#/district/{target['id']}", district_more)
        entry(flowctx, "P3d 빈 자리 목록 「지도」(#/spaces)", "#/spaces", spaces_map)

        # P4 — 흐름의 상권으로 열리는가(C2)
        pg = watch(flowctx.new_page(), "c2")
        pg.goto(base + "/#/explore")
        pg.get_by_role("complementary", name="상권 정체성").wait_for(timeout=60000)
        pg.wait_for_timeout(2000)
        sel = pg.locator("aside[aria-label='상권 정체성'] select").first
        platform_value = sel.input_value() if sel.count() else None
        pg.get_by_role("button", name="Page", exact=True).click()
        pg.get_by_role("group", name="지도 데이터 레이어").wait_for(timeout=60000)
        pg.wait_for_timeout(2000)
        hub = pg.locator("select.hub-select").first
        page_value = hub.input_value() if hub.count() else None
        rep.add("P4 흐름 상권으로 연다(Platform · Page)", platform_value == target["id"] and page_value == target["id"],
                {"expected": target["id"], "platform": platform_value, "page": page_value})
        pg.close()

        # P5 — 랜딩의 네 질문
        pg = watch(clean.new_page(), "landing")
        pg.goto(base + "/")
        pg.locator("#how").wait_for(timeout=60000)
        steps = pg.locator("#how li[data-track]")
        tracks = [steps.nth(i).get_attribute("data-track") for i in range(steps.count())]
        visible = [steps.nth(i).is_visible() for i in range(steps.count())]
        closed = pg.evaluate("() => [...document.querySelectorAll('#how li[data-track]')].filter(li => li.closest('details:not([open])')).length")
        rep.add(f"P5 랜딩 질문 {len(LANDING_TRACKS)}개가 펼쳐져 보임", tracks == LANDING_TRACKS and all(visible) and closed == 0,
                {"tracks": tracks, "visible": visible, "in_closed_details": closed})
        if args.screens:
            pg.locator("#how").screenshot(path=str(out / "p5-landing-how.png"))
        pg.close()

        # P6 — 홈의 새 입구(2026-10-24). 진입로 검사와 같이 매번 새 페이지로 #/home 을 바로 연 뒤 누른다
        if not done_seed:
            rep.add("P6 홈의 새 입구", False, {"error": f"{target['id']} 에 건물 id 가 있는 빈 자리가 없다 — 다른 --district 로"})
        else:
            for ctx_name, opts in (("desktop", desk), ("mobile", dict(viewport={"width": 390, "height": 844}, locale="ko-KR", is_mobile=True, has_touch=True))):
                donectx = browser.new_context(**opts)
                donectx.add_init_script(done_seed)

                def opened(page, cid: str, track: str, panel: tuple[str, str, str], building: bool) -> None:
                    st = settled(page)
                    want = f"#/explore?track={track}"
                    try:
                        page.get_by_role(panel[1], name=panel[2]).first.wait_for(state="visible", timeout=60000)
                        shown = True
                    except Exception:
                        shown = False
                    current = page.get_by_role("button", name=panel[0], exact=True).get_attribute("aria-current")
                    chosen = None
                    if building:
                        try:
                            page.get_by_role("button", name="← 건물 목록").wait_for(state="visible", timeout=30000)
                            chosen = True
                        except Exception:
                            chosen = False
                    detail = {**st, "panel": shown, "aria-current": current, **({"building_selected": chosen} if building else {})}
                    rep.add(cid, st["hash"].startswith(want) and menu_ok(st["menu"]) and shown and current == "page"
                            and (chosen is not False), detail)

                def click_or_tap(page, loc) -> None:
                    loc.wait_for(state="visible", timeout=60000)
                    page.wait_for_timeout(800)
                    loc.tap() if ctx_name == "mobile" else loc.click()

                for cid, press, track, panel, building in (
                    (f"P6a 홈 주 버튼 「지도에서 내 자리 보기」({ctx_name})",
                     lambda p: click_or_tap(p, p.get_by_role("button", name="지도에서 내 자리 보기", exact=True)), "page", PANELS[1], True),
                    (f"P6b 지도 미리보기 「지도에서 이어 보기」({ctx_name})",
                     lambda p: click_or_tap(p, p.get_by_role("link", name="지도에서 이어 보기", exact=True)), "page", PANELS[1], True),
                    (f"P6c 지도 미리보기 칩 「상권 Platform」({ctx_name})",
                     lambda p: click_or_tap(p, p.get_by_role("navigation", name="지도에서 단계별로 보기").get_by_role("link").first), "platform", PANELS[0], False),
                ):
                    page = watch(donectx.new_page(), cid)
                    page.goto(base + "/#/home")
                    try:
                        press(page)
                        opened(page, cid, track, panel, building)
                    except Exception as e:
                        rep.add(cid, False, {"error": str(e).splitlines()[0][:200]})
                    shot(page, cid.split()[0].lower() + f"-{ctx_name}")
                    page.close()
                donectx.close()

        # P7 — 상권 소개(R2) 하단 주 버튼(2026-11-01). 진입로 검사와 같이 매번 새 페이지로 주소를 바로 연 뒤 누른다
        for ctx_name, ctx in (("desktop", flowctx), ("mobile", mobile)):
            cid = f"P7 상권 소개 주 버튼 「{R2_CTA}」({ctx_name} · #/district/{target['id']})"
            page = watch(ctx.new_page(), cid)
            page.goto(base + f"/#/district/{target['id']}")
            try:
                btn = page.get_by_role("button", name=R2_CTA, exact=True)
                btn.wait_for(state="visible", timeout=60000)
                # 글자가 버튼 안에 한 줄로 들어가는가(넘치거나 두 줄로 접히면 실패) · 네 단계의 이름 한 줄이 보이는가
                fit = btn.evaluate(FIT_JS)
                steps = page.get_by_text(R2_STEPS, exact=True).first.is_visible()
                shot(page, f"p7-r2-{ctx_name}")
                page.wait_for_timeout(800)
                btn.tap() if ctx_name == "mobile" else btn.click()
                st = settled(page)
                want = f"#/explore?track=platform&district={target['id']}"
                page.get_by_role("complementary", name="상권 정체성").first.wait_for(state="visible", timeout=60000)
                page.wait_for_timeout(1500)
                sel = page.locator("aside[aria-label='상권 정체성'] select").first
                value = sel.input_value() if sel.count() else None
                current = page.get_by_role("button", name="Platform", exact=True).get_attribute("aria-current")
                rep.add(cid, st["hash"] == want and menu_ok(st["menu"]) and current == "page" and value == target["id"]
                        and fit["sw"] <= fit["cw"] and fit["lines"] == 1 and steps,
                        {**st, "aria-current": current, "platform_district": value, "button": fit, "steps_line": steps})
            except Exception as e:
                rep.add(cid, False, {"error": str(e).splitlines()[0][:200]})
            shot(page, f"p7-{ctx_name}")
            page.close()
        # P7 글자 — 320px 휴대폰(버튼 안 폭 280px). 안 A 를 고른 근거가 이 폭이다 — 버튼 글자(181px)와 세 단계 한 줄(244px)이 한 줄로 든다.
        # 390px 휴대폰(위 mobile)은 넉넉해 그 회귀를 못 잡는다(리뷰 2026-11-01). 첫 판 글자(285px)는 여기서 두 줄이라 360px 을 쟀었다
        cid = "P7 상권 소개 주 버튼 · 단계 이름 한 줄 — 글자 한 줄(320px 휴대폰)"
        narrow = browser.new_context(viewport={"width": 320, "height": 640}, locale="ko-KR", is_mobile=True, has_touch=True)
        narrow.add_init_script(seed)
        page = watch(narrow.new_page(), cid)
        page.goto(base + f"/#/district/{target['id']}")
        try:
            btn = page.get_by_role("button", name=R2_CTA, exact=True)
            btn.wait_for(state="visible", timeout=60000)
            page.wait_for_timeout(800)
            fit = btn.evaluate(FIT_JS)
            note = page.get_by_text(R2_STEPS, exact=True).first.evaluate(FIT_JS)
            rep.add(cid, fit["sw"] <= fit["cw"] and fit["lines"] == 1 and note["sw"] <= note["cw"] and note["lines"] == 1,
                    {"button": fit, "steps_line": note})
        except Exception as e:
            rep.add(cid, False, {"error": str(e).splitlines()[0][:200]})
        shot(page, "p7-r2-320")
        page.close()
        narrow.close()
        # P7 여백 — 글자를 키우면 세 단계 한 줄이 두 줄로 접혀 하단 영역이 커진다. 화면 아래 여백이 그 높이를 따라가야 한다(BottomCTA 가 잰다).
        # 112px 고정이던 때 글자 150% 에서 R2 마지막 링크가 영역 밑에 깔렸고, 기본 글자 크기만 재서 못 잡았다(2026-11-01 검증)
        for width, height, scale in ((360, 780, "150%"), (320, 640, "125%")):
            cid = f"P7 하단 영역이 본문을 가리지 않는다(글자 {scale} · {width}px 휴대폰)"
            big = browser.new_context(viewport={"width": width, "height": height}, locale="ko-KR", is_mobile=True, has_touch=True)
            big.add_init_script(seed)
            big.add_init_script("document.addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '%s'; })" % scale)
            page = watch(big.new_page(), cid)
            page.goto(base + f"/#/district/{target['id']}")
            try:
                page.get_by_role("button", name=R2_CTA, exact=True).wait_for(state="visible", timeout=60000)
                page.get_by_text("무엇이 모여 있나요").wait_for(timeout=60000)   # 불러오기가 끝나야 본문 길이가 맞다
                page.wait_for_timeout(800)
                page.evaluate("() => window.scrollTo(0, document.documentElement.scrollHeight)")
                page.wait_for_timeout(500)
                clear = page.evaluate(CLEAR_JS)
                rep.add(cid, clear["gap"] >= 0 and not clear["last_hit_cta"], clear)
            except Exception as e:
                rep.add(cid, False, {"error": str(e).splitlines()[0][:200]})
            shot(page, f"p7-r2-font{scale.rstrip('%')}-{width}")
            page.close()
            big.close()
        # P9 · P10(2026-12-24) — 메뉴가 패널 위쪽 탭이라, 패널을 걷으면 메뉴까지 걷힐 수 있다. 접은 상태 · 내린 상태에서 눌러 본다
        next_panel = {"platform": PANELS[1], "page": PANELS[0], "proposal": PANELS[0]}

        def tucked(page, cid: str, track: str, tuck, tap: bool) -> None:
            page.goto(base + f"/#/explore?track={track}&district={target['id']}")
            try:
                page.locator("nav button[data-track]").first.wait_for(timeout=60000)
                how = tuck(page)
                page.wait_for_timeout(700)
                state, press = menu(page), page.evaluate(PRESS_JS)
                shot(page, cid.split()[0].lower() + f"-{track}-{page.viewport_size['width']}")
                name, role, label = next_panel[track]
                btn = page.get_by_role("button", name=name, exact=True)
                btn.tap() if tap else btn.click()
                page.get_by_role(role, name=label).first.wait_for(state="attached", timeout=60000)
                current = page.get_by_role("button", name=name, exact=True).get_attribute("aria-current")
                rep.add(cid, menu_ok(state) and menu_ok(press) and current == "page", {"tucked": how, "menu": state, "pressable": press, f"{name} aria-current": current})
            except Exception as e:
                rep.add(cid, False, {"error": str(e).splitlines()[0][:200]})
            page.close()

        def fold(label: str):
            def run(page) -> str:
                page.get_by_role("button", name=f"{label} 접기", exact=True).click(timeout=60000)
                page.get_by_role("button", name=f"☰ {label}", exact=True).wait_for(state="visible", timeout=10000)
                return "접힘"
            return run

        def lower(page) -> str:
            grab = page.get_by_role("button", name=re.compile("^시트 높이 바꾸기"))
            grab.wait_for(state="visible", timeout=60000)
            for _ in range(3):
                if (grab.get_attribute("aria-label") or "").endswith("접힘"):
                    return "접힘"
                grab.tap()
                page.wait_for_timeout(300)
            raise RuntimeError("시트가 접히지 않는다: " + (grab.get_attribute("aria-label") or ""))

        for track, label in (("platform", "상권 정체성"), ("page", "건물 목록")):
            cid = f"P9 패널을 접어도 메뉴가 눌린다({track} · 데스크톱)"
            tucked(watch(clean.new_page(), cid), cid, track, fold(label), False)
        for width, height in ((390, 844), (320, 640)):
            small = browser.new_context(viewport={"width": width, "height": height}, locale="ko-KR", is_mobile=True, has_touch=True)
            for track in ("platform", "page", "proposal"):
                cid = f"P10 시트를 내려도 메뉴가 눌린다({track} · {width}px 휴대폰)"
                tucked(watch(small.new_page(), cid), cid, track, lower, True)
            small.close()

        if args.require_map_tiles:
            page = watch(browser.new_page(viewport={"width": 1280, "height": 900}), "P8")
            painted = False
            try:
                page.goto(base + f"/#/explore?track=page&district={target['id']}")
                page.wait_for_function("""() => [...document.querySelectorAll('.map-canvas img')]
                    .some(image => /nrbe\\.(pstatic\\.net|map\\.naver\\.net)\\/styles\\//.test(image.src)
                        && image.complete && image.naturalWidth > 0)""", timeout=20000)
                painted = True
                page.wait_for_timeout(SETTLE_MS)
            except Exception:
                pass
            rep.add("P8 네이버 지도 타일이 표시되고 요청 실패가 없다", painted and not failed_tiles,
                    {"painted": painted, "failed_tiles": sorted(set(failed_tiles))})
            page.close()
        browser.close()

    result = {
        "district": target["id"], "industry": industry["key"] if industry else None,
        "passed": len(rep.checks) - len(rep.failed), "failed": len(rep.failed),
        "checks": rep.checks, "console_errors": errors, "api_5xx": bad_api,
    }
    (out / "result.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n{result['passed']} 통과 · {result['failed']} 실패 · 콘솔 에러 {len(errors)} · API 5xx {len(bad_api)} → {out / 'result.json'}")
    return 1 if rep.failed else 0


if __name__ == "__main__":
    sys.exit(main())
