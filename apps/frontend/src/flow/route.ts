/**
 * 흐름 주소 — 화면마다 주소가 있다(화면설계서 5판 §2-3).
 *
 * 앱 전체가 해시 라우팅이라(App.tsx) 흐름도 해시다. 종전 해시(#login · #account · #admin · #board)와
 * 겹치지 않게 **`#/` 로 시작**한다. 브라우저·휴대폰 뒤로가기가 앞 질문으로 가게 하려고 화면을 옮길 때는
 * 기록을 남기고(`go`), 같은 화면 안에서 값만 바꿀 때는 남기지 않는다(`replace`).
 */
import { useEffect, useState } from "react";
import { screenTrack } from "@/lib/screenFlags";

export type RouteName =
  | "startup-region" | "startup-district" | "start" | "industry" | "industry-other" | "home-district" | "districts" | "industries" | "pivot-next"
  | "district-search" | "district" | "rent-cap" | "spaces" | "space" | "premium" | "payback"
  | "budget" | "contract" | "fitout" | "budget-check"
  // 창업자 경로(2026-12-22) — 분야(start) 다음: 손님 · 시간 · 파는 것 · 가격대 → 상권 종류(T1~T10) → 찾는 자리(12-24) → 맞춤 상권 → 지도 탐색
  | "customer" | "hours" | "product" | "price" | "district-types" | "spot" | "matched"
  // ④ 「작게 확인」(validate · item · period · test-budget · plan)은 2026-11-22 Program 범위 축소로 뺐다 — 옛 주소는 모르는 주소(→ 홈)
  | "home" | "me" | "explore" | "compare" | "corridor"
  // 직거래 연결 층(2026-11-18) — 건물주 확인 매물 · 건물주 등록·관리 · 문의함 · 정액 상품. PPPP 세 화면을 대신하지 않고 더한다
  | "listings" | "listing" | "owner" | "owner-new" | "owner-listing" | "inbox" | "inquiry" | "plans"
  // 입점 희망서(2026-11-21) — 창업자 희망서 · 건물주가 보는 희망서 목록/한 장. 흐름에 더한 화면이다
  | "brief" | "owner-briefs" | "owner-brief"
  // 역할 선택(2026-11-30 · 7판) — 랜딩 「시작하기」의 도착지 · 건물주 Proposal(받은 것) · 건물주 Plan(계약한 창업자의 사전 안내서)
  | "role" | "owner-proposals" | "owner-plans" | "owner-plan";

export interface Route { name: RouteName; param: string | null; path: string }

/* 「/explore」는 흐름 화면이 아니라 PPPP 지도 탐색이다(App.tsx 가 먼저 가른다). 흐름 안에 지도를 따로 두어 그 자리를
   대신하지 않는다 — 10-18 의 /spaces/map · /space/…/map 은 그래서 10-21 에 걷었다(PPPP 화면 보존 규칙). */
const SIMPLE: Record<string, RouteName> = {
  // 「무엇부터 정해 볼까요?」(#/startup-order)는 2026-12-22 에 뺐다 — 창업자는 분야부터 고른다. 옛 주소는 그 첫 질문을 연다
  "/startup-order": "start", "/startup-region": "startup-region",
  "/startup-district": "startup-district",
  "/customer": "customer", "/hours": "hours", "/product": "product", "/price": "price", "/district-types": "district-types", "/spot": "spot", "/matched": "matched",
  "/start": "start", "/industry": "industry", "/industry/other": "industry-other", "/home-district": "home-district",
  "/districts": "districts", "/industries": "industries", "/pivot-next": "pivot-next", "/district-search": "district-search",
  "/rent-cap": "rent-cap", "/spaces": "spaces", "/premium": "premium", "/payback": "payback", "/budget": "budget",
  "/contract": "contract", "/fitout": "fitout", "/budget-check": "budget-check", "/home": "home", "/me": "me", "/explore": "explore",
  "/listings": "listings", "/owner": "owner", "/owner/new": "owner-new", "/inbox": "inbox", "/plans": "plans",
  "/brief": "brief", "/owner/briefs": "owner-briefs",
  "/role": "role", "/owner/proposals": "owner-proposals", "/owner/plans": "owner-plans",
};

/** `#/space/vfu-1` → { name: "space", param: "vfu-1" }. 모르는 주소는 null(호출부가 홈으로 돌린다).
 *  `#/compare/a,b` 는 상권 나란히 보기(2026-10-24) — 상권 id 를 쉼표로 잇는다(`comparePath`).
 *  `#/corridor/paju-goyang-seoul` 은 상권 흐름(2026-10-26) — 여러 도시를 고객 유입 흐름으로 잇는다. */
export function parseRoute(hash: string): Route | null {
  if (!hash.startsWith("#/")) return null;
  const path = hash.slice(1).split("?")[0].replace(/\/+$/, "") || "/";
  if (SIMPLE[path]) return { name: SIMPLE[path], param: null, path };
  const m = /^\/(district|space|compare|corridor|listing|inquiry)\/([^/]+)$/.exec(path);
  if (m) {
    try { return { name: m[1] as RouteName, param: decodeURIComponent(m[2]), path }; } catch { return null; }
  }
  const owned = /^\/owner\/listing\/([^/]+)$/.exec(path);
  if (owned) {
    try { return { name: "owner-listing", param: decodeURIComponent(owned[1]), path }; } catch { return null; }
  }
  const plan = /^\/owner\/plan\/([^/]+)$/.exec(path);
  if (plan) {
    try { return { name: "owner-plan", param: decodeURIComponent(plan[1]), path }; } catch { return null; }
  }
  const brief = /^\/owner\/brief\/([^/]+)$/.exec(path);
  if (brief) {
    try { return { name: "owner-brief", param: decodeURIComponent(brief[1]), path }; } catch { return null; }
  }
  return null;
}

/** 답이 담긴 링크(share.ts)의 `a` — 맞춤 상권과 자리 상세만 받는다. 없으면 null */
export function sharedOf(hash: string): string | null {
  const name = parseRoute(hash)?.name;
  return name === "matched" || name === "space" ? new URLSearchParams(hash.split("?")[1]).get("a") : null;
}

/** 상권 나란히 보기 주소 — 상권 id 마다 인코딩하고 쉼표로 잇는다 */
export const comparePath = (ids: string[]) => `/compare/${ids.map(encodeURIComponent).join(",")}`;

/** 상권 흐름 주소 */
export const corridorPath = (id: string) => `/corridor/${encodeURIComponent(id)}`;

export const isFlowHash = (hash: string) => hash.startsWith("#/");

/* ── 지도 탐색으로 가는 주소 ──────────────────────────────────────────────
 * 2026-10-24: 흐름이 지도 탐색을 **어느 트랙 · 어느 상권 · 어느 건물**로 열지 쿼리로 싣는다(홈의 「지도에서 내 자리 보기」 ·
 * 지도 미리보기). 그전에는 늘 Platform 첫 화면에 아무것도 고르지 않은 채 열려, 세 단계를 다 마친 사람이 고른 자리를 지도에서
 * 다시 찾아야 했다. 쿼리가 붙어도 지도 탐색이다(`isExploreHash`) — App 이 해시를 `===` 로 비교하면 지도 탐색이 흐름으로 샌다.
 * ⛔ 기존 진입로 셋(허브 탭 · R2 「지도에서 자세히」 · R3 「지도」)은 쿼리 없이 `#/explore` 그대로 간다(PPPP 화면 보존 규칙). */

/** 지도 탐색 레일의 트랙 — 흐름 홈의 세 단계(PLATFORM·PAGE·POSTING)와 1:1 */
/** 지도 탐색 레일의 트랙(레일 순서). 2026-11-29: `proposal`(입점 희망서 · 새 화면)을 Page 와 Plan 사이에 더했다 —
 *  `posting` 은 그전 Proposal(입점 계산)의 키 그대로이고 레일 이름만 **Plan** 이다(옛 주소 `track=posting` 은 계속 계산 화면을 연다). */
export type ExploreTrack = "platform" | "page" | "proposal" | "posting";
export const EXPLORE_TRACKS: readonly ExploreTrack[] = ["platform", "page", "proposal", "posting"];

export interface ExploreTarget { track: ExploreTrack | null; district: string | null; building: string | null }

/** 흐름 주소(`go` 에 넘긴다). 대상이 없으면 `/explore` 그대로 */
export function explorePath(target: Partial<ExploreTarget> = {}): string {
  const q = new URLSearchParams();
  if (target.track) q.set("track", target.track);
  if (target.district) q.set("district", target.district);
  if (target.building) q.set("building", target.building);
  const query = q.toString();
  return query ? `/explore?${query}` : "/explore";
}

/** 지도 탐색 해시면 실어 온 대상을, 아니면 null. 모르는 트랙 이름은 버린다(첫 화면 규칙에 맡긴다) */
export function parseExplore(hash: string): ExploreTarget | null {
  if (!hash.startsWith("#/")) return null;
  const [path, query = ""] = hash.slice(1).split("?");
  if (path.replace(/\/+$/, "") !== "/explore") return null;
  const q = new URLSearchParams(query);
  const track = EXPLORE_TRACKS.find((t) => t === q.get("track")) ?? null;
  // 2026-12-01: Plan 을 화면에서 숨긴 동안(lib/screenFlags.PLAN_ON_SCREEN) 옛 주소 `track=posting` 은 Page 로 연다 — 고른 건물은 그대로
  return { track: track && screenTrack(track), district: q.get("district") || null, building: q.get("building") || null };
}

export const isExploreHash = (hash: string) => parseExplore(hash) !== null;

/** 한 페이지씩 적는 화면(Proposal · Plan — 2026-11-30)의 단계. 주소 쿼리 `step`(1부터) — 없거나 이상하면 null */
export function stepOf(hash: string): number | null {
  const query = hash.split("?")[1];
  if (!query) return null;
  const n = Number(new URLSearchParams(query).get("step"));
  return Number.isInteger(n) && n >= 1 ? n : null;
}

/** 지도 탐색 주소의 트랙(지도 탐색이 아니면 null) — 단계 화면이 「이 주소가 내 트랙의 것인가」를 가를 때 쓴다.
 *  `track` 이 없으면 Platform 이다 — 허브 탭 「지도」처럼 쿼리 없이 들어온 주소를 App 이 그렇게 연다 */
export function trackOfHash(hash: string): string | null {
  if (!isExploreHash(hash)) return null;
  return new URLSearchParams(hash.split("?")[1]).get("track") ?? "platform";
}

/** 주소에 `step` 을 적거나(n 이 숫자) 뗀다(null). 다른 쿼리(track · district · building)는 그대로 둔다 */
export function hashWithStep(hash: string, step: number | null): string {
  const [path, query = ""] = hash.split("?");
  const q = new URLSearchParams(query);
  if (step == null) q.delete("step"); else q.set("step", String(step));
  const next = q.toString();
  return next ? `${path}?${next}` : path;
}

/** 흐름 안에서 몇 화면째인가 — 기록(history.state)에 싣는다. 주소로 바로 열었거나 랜딩 링크로 들어왔으면 0 */
const depth = (): number => (window.history.state as { flowDepth?: number } | null)?.flowDepth ?? 0;
const url = (path: string) => `${window.location.pathname}${window.location.search}#${path}`;

/** 다음 화면으로 — 기록을 남긴다(브라우저 뒤로가기가 여기로 돌아온다) */
export function go(path: string): void {
  if (window.location.hash === `#${path}`) return;
  // 떠나는 화면의 스크롤을 지금 기록에 남긴다 — 뒤로 오면 FlowScreen 이 복원한다(목록 → 상세 → 목록)
  window.history.replaceState({ ...window.history.state, flowScroll: document.documentElement.scrollTop }, "");
  window.history.pushState({ flowDepth: depth() + 1 }, "", url(path));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/** 지금 화면을 바꿔치기 — 기록을 남기지 않는다(앞 답이 없어 질문으로 돌려보낼 때) */
export function replace(path: string): void {
  window.history.replaceState({ flowDepth: depth() }, "", url(path));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

/** 화면 안 「뒤로」. 흐름 안에서 연 기록이 있으면 브라우저 뒤로가기와 같고, 없으면(주소로 바로 열었다)
 *  화면설계서의 「앞」 화면(`fallback`)으로 간다 — 흐름 밖(랜딩·외부)으로 튕겨 나가지 않게. */
export function back(fallback: string): void {
  if (depth() > 0) window.history.back();
  else replace(fallback);
}

export function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const on = () => setHash(window.location.hash);
    window.addEventListener("hashchange", on);
    // 안쪽 화면의 이펙트가 이보다 먼저 돈다 — 주소로 바로 열었는데 앞 답이 없으면 useNeed 가 이미 주소를 바꾼 뒤다. 그 신호를 놓쳤으니
    // 한 번 다시 읽는다. 읽지 않으면 빈 화면에 멈춘다(2026-12-22 실화면: 저장값 없이 #/rent-cap · #/industry 를 바로 열었을 때)
    on();
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return hash;
}
