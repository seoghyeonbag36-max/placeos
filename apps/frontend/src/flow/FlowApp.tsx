/**
 * 흐름 앱 — 화면설계서 5판(2026-10-12 디자이너 피드백: 우선순위 → 흐름 → 토스·원티드 → 한 화면 한 질문).
 *
 * 3·4판은 지도를 배경으로 깔고 네 트랙 패널을 띄웠다. 처음 온 사람은 로그인부터 했고, 한 패널에 질문이
 * 4~6개 겹쳐 있었다. 5판은 PPPP 순서 그대로 **한 화면에 한 질문씩** 묻는다:
 *   ① 상권(어떤 플랫폼인가) → ② 빈 자리(어떤 page) → ③ 비용(어느 가격대로 posting)
 * 종전 지도 화면은 지우지 않고 「지도」 탭(#/explore)으로 남는다(App.tsx).
 * ⛔ 그 지도 탐색이 PPPP 네 구현 화면이다 — 흐름의 어떤 「지도」도 다른 곳으로 돌리지 않는다(2026-10-21 PPPP 화면 보존 규칙 ·
 *   CLAUDE.md). 10-18 에 흐름 안 지도로 갈아끼웠다가 네 화면으로 가는 길이 UI 에서 사라졌다.
 *
 * 이 컴포넌트가 하는 일: 주소 → 화면 · 답 저장 · 로그인 시트(저장에서만 — AI 검증 계획 생성은 11-22 에 뺐다) · 종전 계정 창 · 토스트 ·
 * 로그인하는 순간 흐름 답을 계정의 「내 사업」으로 옮기기.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import AccountDialog, { type AccountScreen } from "@/components/AccountDialog";
import { getAuthProviders, getBusinessWorkspace, saveBusinessWorkspace, type AuthProviders } from "@/lib/api";
import { FlowContext, forgetResume, loginTitle, rememberResume, type FlowCtx, type LoginReason, type ResumeKind } from "./context";
import { FlowData, FlowDataContext } from "./data";
import { isFlowHash, parseRoute, replace, sharedOf, useHash, type Route } from "./route";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";
import { countStep } from "@/lib/stepCount";

/** Plan 을 화면에서 숨긴 동안 건물주 Plan 주소는 다른 곳에서 연다(기록을 남기지 않는다) — 목록(#/owner/plans)은 건물주 첫 탭,
 *  한 건(#/owner/plan/<대화 id>)은 문의함의 그 대화다(2026-12-11 사용자 지시 — 건물주가 받은 Plan 문서는 문의함에만 보인다) */
function OwnerPlanHidden({ id }: { id?: string }) {
  useEffect(() => { replace(id ? `/inquiry/${encodeURIComponent(id)}` : "/owner"); }, [id]);
  return null;
}
import { SavedProvider } from "./saved";
import { changedSinceLink } from "./share";
import { businessToFlow, clearFlow, emptyFlow, flowToBusiness, isBlank, loadFlow, saveFlow, type FlowState } from "./state";
import { Sheet, Toast, type ToastMsg } from "./ui";
import { BudgetCheck, Budget, Contract, Fitout, Payback, Premium } from "./screens/Cost";
import { Compare } from "./screens/Compare";
import { Corridor, CorridorClosed } from "./screens/Corridor";
import { showsCrossRegion } from "@/lib/siteScope";
import { District, Districts, DistrictSearch, HomeDistrict, Industries, Industry, IndustryOther, PivotNext, Start, StartupRegion, StartupDistrict } from "./screens/Find";
import { Customer, DistrictTypes, Hours, Matched, Price, Product, Spot } from "./screens/Match";
import { Home, LoginPanel, Me } from "./screens/Hub";
import { Shared } from "./screens/Shared";
import { RentCap, SpaceDetail, Spaces } from "./screens/Space";
import { ListingDetail, Listings } from "./screens/Direct";
import { InquiryThread, Inbox } from "./screens/Inbox";
import { OwnerHome, OwnerListing, OwnerNew } from "./screens/Owner";
import { OwnerPlan, OwnerPlans, OwnerProposals } from "./screens/OwnerDocs";
import { RoleGate } from "./screens/Role";
import { Plans } from "./screens/Plans";
import { MyBrief, OwnerBriefDetail, OwnerBriefs } from "./screens/Brief";
import "./flow.css";

const Login = lazy(() => import("@/pages/Login"));
const Signup = lazy(() => import("@/pages/Signup"));
const ApiKeys = lazy(() => import("@/pages/ApiKeys"));
const Feedback = lazy(() => import("@/pages/Feedback"));

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "startup-region": return <StartupRegion />;
    case "startup-district": return <StartupDistrict />;
    case "start": return <Start />;
    // 창업자 경로(2026-12-22) — 분야(Start) 다음 일곱 화면(찾는 자리는 12-24). 끝은 PPPP 지도 탐색이다
    case "customer": return <Customer />;
    case "hours": return <Hours />;
    case "product": return <Product />;
    case "price": return <Price />;
    case "district-types": return <DistrictTypes />;
    case "spot": return <Spot />;
    case "matched": return <Matched />;
    case "industry": return <Industry />;
    case "industry-other": return <IndustryOther />;
    case "home-district": return <HomeDistrict />;
    case "districts": return <Districts />;
    case "industries": return <Industries />;
    case "pivot-next": return <PivotNext />;
    case "district-search": return <DistrictSearch />;
    case "district": return <District id={route.param!} />;
    case "compare": return <Compare param={route.param!} />;
    // 상권 흐름은 파주 · 고양을 잇는다 — 서울만 보일 때(2026-11-10 · lib/siteScope)는 옛 주소로 와도 닫혀 있다
    case "corridor": return showsCrossRegion() ? <Corridor id={route.param!} /> : <CorridorClosed />;
    case "rent-cap": return <RentCap />;
    case "spaces": return <Spaces />;
    case "space": return <SpaceDetail id={route.param!} />;
    case "premium": return <Premium />;
    case "payback": return <Payback />;
    case "budget": return <Budget />;
    case "contract": return <Contract />;
    case "fitout": return <Fitout />;
    case "budget-check": return <BudgetCheck />;
    case "home": return <Home />;
    case "me": return <Me />;
    // 직거래 연결 층(2026-11-18) — 흐름에 더한 화면. PPPP 네 화면(#/explore)은 그대로다
    case "listings": return <Listings />;
    case "listing": return <ListingDetail id={route.param!} />;
    case "owner": return <OwnerHome />;
    case "owner-new": return <OwnerNew />;
    case "owner-listing": return <OwnerListing id={route.param!} />;
    case "inbox": return <Inbox />;
    case "inquiry": return <InquiryThread id={route.param!} />;
    case "plans": return <Plans />;
    // 입점 희망서(2026-11-21) — 창업자 희망서 · 건물주가 보는 희망서. 역시 더한 화면이다
    case "brief": return <MyBrief />;
    case "owner-briefs": return <OwnerBriefs />;
    case "owner-brief": return <OwnerBriefDetail id={route.param!} />;
    // 역할 선택 · 건물주 Proposal / Plan(2026-11-30 · 화면설계서 7판)
    case "role": return <RoleGate />;
    case "owner-proposals": return <OwnerProposals />;
    // 2026-12-01: Plan 을 화면에서 숨긴 동안(lib/screenFlags) 건물주 Plan 주소는 건물주 첫 탭(Page)으로 연다 — 화면 코드는 그대로
    case "owner-plans": return PLAN_ON_SCREEN ? <OwnerPlans /> : <OwnerPlanHidden />;
    case "owner-plan": return PLAN_ON_SCREEN ? <OwnerPlan id={route.param!} /> : <OwnerPlanHidden id={route.param!} />;
    default: return null;
  }
}

export default function FlowApp({ token }: { token: string | null }) {
  const hash = useHash();
  const route = parseRoute(hash);
  const shared = sharedOf(hash);      // 답이 담긴 링크로 들어왔다 — 답을 옮길 때까지 그 화면을 열지 않는다(screens/Shared)
  const [data] = useState(() => new FlowData());
  const [state, setState] = useState<FlowState>(loadFlow);
  const update = useCallback((fn: (s: FlowState) => FlowState) => {
    setState(fn);
  }, [setState]);
  // 렌더 중 재평가될 수 있는 updater에서 저장하면 이전 답이 최신 선택을 덮는다.
  // 화면에 반영된 최종 상태만 저장한다.
  useEffect(() => {
    if (isBlank(state)) clearFlow();
    else saveFlow(state);
  }, [state]);
  // 받은 링크의 답을 바꿨다 — 한 번 세고, 그때부터는 이 사람의 답이다
  const changed = changedSinceLink(state);
  useEffect(() => {
    if (!changed) return;
    countStep("link-change");
    update((s) => ({ ...s, link: null }));
  }, [changed, update]);

  // 모르는 흐름 주소 → 홈. 단 이 앱이 맡지 않는 주소는 되감지 않는다 — 지도 탐색(#/explore)과 흐름 밖 해시(#login · #admin …),
  // 그리고 빈 해시(랜딩)는 App 이 가른다. 2026-12-11 부터 빈 해시는 로그인했어도 랜딩이다 — 여기서 홈(7판 R0: 건물주는 #/owner)으로
  // 되감으면 로그인한 사람은 랜딩에 닿지 못한다(App 보다 이 앱이 새 주소를 먼저 보는 경우 · 아래 「왜」).
  // 왜: 브라우저가 낸 hashchange(탭의 <a href> · 주소창 · 뒤로가기)는 리스너 사이마다 렌더가 끼어(React 는 hashchange 를
  //   동기로 처리한다), 흐름을 주소로 바로 열어 이 앱의 리스너가 App 보다 먼저 등록돼 있으면 이 앱이 새 주소를 먼저 본다.
  //   그때 홈으로 되감으면 App 은 #/home 만 보게 된다 — 10-21 실측: 허브 탭 「지도」가 #/explore → #/home 으로 튕겨
  //   PPPP 네 화면이 열리지 않았다(PPPP 화면 보존 규칙 · src/ppppScreens.test.tsx).
  const unknown = !route && isFlowHash(hash);
  useEffect(() => { if (unknown) replace("/home"); }, [unknown]);
  // 질문 화면이 열린 횟수 — 하루 합계만 센다(lib/stepCount 의 목록에 있는 여덟 화면만)
  const opened = shared == null ? route?.path : undefined, openedName = route?.name;
  useEffect(() => { if (opened) countStep(`q-${openedName}`); }, [opened, openedName]);

  // 「이어서」가 갈 마지막 화면 — 허브는 빼고 기록한다(렌더 중 파생 상태 갱신: 이펙트 안 setState 를 피한다)
  const [seenPath, setSeenPath] = useState<string | null>(null);
  if (route && shared == null && route.path !== seenPath) {
    setSeenPath(route.path);
    if (route.name !== "home" && route.name !== "me" && route.name !== "explore" && state.lastPath !== route.path) {
      update((s) => ({ ...s, lastPath: route.path }));
    }
  }

  /* ── 로그인 시트 — 저장에서만 ─────────────────────────────────────────── */
  const [login, setLogin] = useState<LoginReason | null>(null);
  const pending = useRef<((t: string) => void) | null>(null);
  const [seenToken, setSeenToken] = useState(token);
  if (seenToken !== token) {
    setSeenToken(token);
    if (token) setLogin(null);   // 로그인했다 — 시트를 걷는다(할 일은 아래 이펙트가 잇는다)
    // 계정이 바뀌었거나 로그아웃했다 — 앞사람의 답을 화면에서도 지운다(저장소는 App 이 이미 지웠다)
    if (seenToken && seenToken !== token) setState(emptyFlow());
  }
  useEffect(() => {
    if (!token || !pending.current) return;
    const run = pending.current;
    pending.current = null;
    forgetResume();
    run(token);
  }, [token]);
  const requireLogin = useCallback((reason: LoginReason, kind: ResumeKind | null, run: (t: string) => void) => {
    if (token) { run(token); return; }
    pending.current = run;
    rememberResume(kind);   // 네이버·카카오는 페이지를 떠난다 — 돌아와서 이을 할 일
    setLogin(reason);
  }, [token]);
  const closeLogin = useCallback(() => { pending.current = null; forgetResume(); setLogin(null); }, []);
  const openLogin = useCallback(() => { pending.current = null; rememberResume(null); setLogin("login"); }, []);

  /* ── 종전 계정 창(이메일 로그인 · API 키 · 의견) ──────────────────────── */
  const [account, setAccount] = useState<AccountScreen | null>(null);
  const [providers, setProviders] = useState<AuthProviders | undefined>();
  const openAccount = useCallback((screen: AccountScreen) => {
    setAccount(screen);
    getAuthProviders().then(setProviders, () => { /* 이메일 폼만 그린다 */ });
  }, []);
  const accountGo = useCallback((next: AccountScreen) => {
    // 로그인·가입이 끝나면 화면들은 "account" 로 보낸다 — 흐름에서는 창을 닫고 하려던 일을 잇는다
    if ((account === "login" || account === "signup") && next === "account") { setAccount(null); return; }
    // 로그아웃·탈퇴는 "login" 으로 보낸다 — 흐름에서는 창을 닫는다(홈이 로그인 버튼을 보인다)
    if (account === "account" && next === "login") { setAccount(null); return; }
    setAccount(next);
  }, [account]);

  /* ── 토스트 ──────────────────────────────────────────────────────────── */
  const [toastMsg, setToastMsg] = useState<ToastMsg | null>(null);
  const toast = useCallback((text: string, action?: ToastMsg["action"]) => setToastMsg({ id: Date.now(), text, action }), []);
  const clearToast = useCallback(() => setToastMsg(null), []);

  /* ── 흐름 답 ↔ 계정의 「내 사업」 ─────────────────────────────────────── */
  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; });
  const lastSyncedToken = useRef<string | null>(token);
  useEffect(() => {
    if (!token) { lastSyncedToken.current = null; return; }
    const justSignedIn = lastSyncedToken.current !== token;
    lastSyncedToken.current = token;
    const mine = flowToBusiness(stateRef.current);
    if (mine.status === "set") {
      // 로그인하는 순간 그때까지 고른 것을 계정으로 옮긴다 — 지도 탐색이 같은 값을 읽는다. 받은 링크 그대로인 답은 이 사람이 고른 것이 아니라 옮기지 않는다
      if (justSignedIn && !stateRef.current.link) saveBusinessWorkspace(token, mine).catch(() => { /* 다음 저장 때 다시 */ });
      return;
    }
    // 흐름이 비어 있으면 계정 값으로 시작한다(다른 기기에서 이어 가기)
    let alive = true;
    getBusinessWorkspace(token).then((b) => { if (alive) update((s) => (s.goal ? s : businessToFlow(b, s))); }, () => {});
    return () => { alive = false; };
  }, [token, update]);

  const ctx = useMemo<FlowCtx>(() => ({ state, update, token, requireLogin, toast, openAccount, openLogin }),
    [state, update, token, requireLogin, toast, openAccount, openLogin]);

  return (
    <FlowContext.Provider value={ctx}>
      <FlowDataContext.Provider value={data}>
        <SavedProvider>
          <div className="flow ref-theme">
            {route && !unknown && (shared == null ? <Screen key={route.path} route={route} /> : <Shared key={hash} route={route} text={shared} />)}
          </div>
          <Sheet open={login !== null && !token} onClose={closeLogin} title={loginTitle(login ?? "login")}>
            <LoginPanel reason={login ?? "login"} />
          </Sheet>
          <Toast msg={toastMsg} onDone={clearToast} />
          {account && (
            <AccountDialog onClose={() => { setAccount(null); if (!token) { pending.current = null; forgetResume(); } }}>
              <Suspense fallback={<p className="acct-lede">불러오는 중…</p>}>
                {account === "login" && <Login go={accountGo} googleClientId={providers?.google_client_id} socialProviders={providers} />}
                {account === "signup" && <Signup go={accountGo} googleClientId={providers?.google_client_id} socialProviders={providers} />}
                {account === "account" && <ApiKeys go={accountGo} />}
                {account === "feedback" && <Feedback go={accountGo} />}
              </Suspense>
            </AccountDialog>
          )}
        </SavedProvider>
      </FlowDataContext.Provider>
    </FlowContext.Provider>
  );
}
