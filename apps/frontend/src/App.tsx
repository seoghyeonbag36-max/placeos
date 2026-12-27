import VisitorFeedback, { OPEN_VISITOR_FEEDBACK } from "@/components/VisitorFeedback";
import WorkspaceRecordsProvider from "@/components/WorkspaceRecordsProvider";
import { loadToken, clearToken, SESSION_CHANGED_EVENT } from "@/lib/session";
import Home from "@/pages/Home";
import SocialCallback from "@/pages/SocialCallback";
import { hasSocialCallback } from "@/lib/socialLogin";
import Landing from "@/pages/Landing";
import { LANDING_ANCHORS } from "@/pages/landing/anchors";
import Help from "@/pages/Help";
import Notices from "@/pages/Notices";
import Qna from "@/pages/Qna";
import { NOTICE_HASH } from "@/lib/notices";
import { isQnaHash } from "@/lib/qna";
import { IconDoc, IconFeedback, IconKey, IconPin, IconSpark, IconUser } from "@/components/TrackIcons";
import { LogoMark } from "@/pages/landing/ui";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { CandidateBar, ExploreStepHeader } from "@/components/ExploreStep";
import type { PostingDraft } from "@/pages/PostingConsole";
import type { TrackKey } from "@/design/tokens/colors";
import PageDashboard from "@/pages/PageDashboard";
import AdminCoverage from "@/pages/AdminCoverage";
import MapHost, { SheetGrab, type SheetHeight, type StageShape } from "@/components/MapHost";
import { typesText } from "@/components/mapHostContext";
import MapSlot from "@/components/MapSlot";
import TrackMapFrame from "@/components/TrackMapFrame";
import BusinessSetup from "@/components/BusinessSetup";
import AccountDialog, { type AccountScreen } from "@/components/AccountDialog";
import { Button } from "@/design/components/Button";
import { getBusinessWorkspace, saveBusinessWorkspace, listDistricts, listIndustries, SESSION_EXPIRED_EVENT, type DistrictSummary, type IndustryOption } from "@/lib/api";
import { businessChipText, customWorkIndustry, findIndustry, workIndustryKey, type BusinessProfile, type BusinessState } from "@/lib/businessProfile";
import { floorFromUnitId, floorNumberOf } from "@/lib/proposalPlace";
import { createPageWorkspace, floorOfSpace, type FloorPick, type PageWorkspace, type BuildingSelection } from "@/lib/workspaceState";
import FlowApp from "@/flow/FlowApp";
import { explorePath, hashWithStep, isExploreHash, isFlowHash, parseExplore, stepOf, type ExploreTrack } from "@/flow/route";
import { clearFlow, flowToBusiness, loadFlow } from "@/flow/state";
import { clearCosts } from "@/lib/needSales";
import { clearPlaceMarks } from "@/lib/placeMarks";
import { useAnswerOrder } from "@/flow/useAnswerOrder";
import { saveStageView, type StageView as StageShows } from "@/lib/sceneSupport";
import { PLAN_ON_SCREEN, visibleTracks } from "@/lib/screenFlags";
import { showsDistrictTypes } from "@/lib/siteScope";
import "./App.css";

/** 흐름 ④ 「작게 확인」이 이 탭에 남기던 검증 계획(아이템·브리프)의 옛 열쇠. 2026-11-22 그 화면을 뺐지만(Program 범위 축소),
 *  그 전에 만든 계획이 이 탭 저장소에 남아 있을 수 있어 계정이 바뀔 때는 여전히 지운다(공용 PC — 다음 사람이 앞사람 아이템을 보지 않게). */
const clearLegacyPlan = () => {
  try { window.sessionStorage.removeItem("placeos.flow.plan.v1"); } catch { /* 지울 것이 없다 */ }
};

/** 무대를 지도로 돌린다 — Page 의 레이어 단추를 3D 에서 눌렀을 때 */
const showMap = () => saveStageView("map");

// 트랙 화면(2026-11-29 넷)은 전부 지도 위 오버레이다. 지도 SDK 는 MapHost 가 받지만, 화면마다
// 거리뷰·층 스택·차트 같은 무거운 자식이 있어 청크를 나눈다.
const loadMapShell = () => import("@/pages/MapShell");
const loadPlatform = () => import("@/pages/PlatformConsole");
const loadPosting = () => import("@/pages/PostingConsole");
const loadProposal = () => import("@/pages/ProposalConsole");
/** 오른쪽 무대(지도 | 3D) — 3D 엔진(three)은 이 안에서 3D 를 켤 때 따로 받는다 */
const StageView = lazy(() => import("@/components/stage/StageView"));
const MapShell = lazy(loadMapShell);
const PlatformConsole = lazy(loadPlatform);
const PostingConsole = lazy(loadPosting);
const ProposalConsole = lazy(loadProposal);
// 계정 화면 3종(B9)은 누를 때만 받는다 — 첫 화면(지도) 번들에 싣지 않는다.
const Login = lazy(() => import("@/pages/Login"));
const Signup = lazy(() => import("@/pages/Signup"));
const ApiKeys = lazy(() => import("@/pages/ApiKeys"));
const Feedback = lazy(() => import("@/pages/Feedback"));
const ACCOUNT_SCREENS: Record<string, AccountScreen> = {
  "#login": "login", "#signup": "signup", "#account": "account", "#feedback": "feedback",
};

/** 첫 화면이 선 뒤 나머지 트랙 청크를 미리 받아 둔다(2026-09-13 로컬 실화면 확인).
 *  아직 안 받은 트랙 탭을 누르면 React 가 Suspense 폴백을 띄우는 동안 **이전 탭 화면을 지우지 않고
 *  숨긴 채** 둔다 — 지도 표식은 DOM 이 아니라 SDK 객체라 숨겨지지 않아, 느린 망에서는
 *  "화면 불러오는 중…" 아래로 이전 트랙의 칩·선이 그대로 보였다. 미리 받아 두면 탭 전환이
 *  멈추지 않아 그 틈이 생기지 않는다. 첫 화면 로딩을 방해하지 않게 잠시 뒤에 받는다. */
const PRELOAD_DELAY_MS = 1500;

/**
 * PlaceOS 프론트엔드 진입점.
 * TODO: react-router 도입 시 /platform, /page, /posting 으로 분리.
 *
 * 2026-08-29: **PPPP 세 트랙이 각자 화면을 갖는다.**
 *   Platform → PlatformConsole  (상권 정체성 + 자리별 업종)
 *   Page     → MapShell         (공실 히트맵 4레이어 + 2D 층 스택·거리뷰)
 *   Posting  → PostingConsole   (3-Tier 비용-효용 + 권리금 입력 계약)
 *
 * 2026-08-29: 상단 네비바를 **좌측 아이콘 레일**로 옮겼다(네이버지도식).
 *
 * 2026-09-13: 레일에서 **서울·거점 두 탭을 뺐다.** 레일에는 PPPP 세 트랙만 남는다.
 *   · 서울(SeoulDashboard) — 25구 로드맵 표. 거점 선택은 이미 세 트랙 화면마다 있는
 *     상권 선택기가 하고 있어 따로 둘 이유가 없었다.
 *   · 거점(HubExplorer) — 거점 목록 + 실측 범위 경계. 경계 그리기(`lib/hubBoundary`)는
 *     Platform 지도가 이어받았다("이 상권이 어디까지인가"는 Platform 의 질문이다).
 *
 * 2026-09-13: **세 트랙 모두 지도 전체화면이다.** 그전에는 Page 만 지도 위에 살고
 *   Platform·Posting 은 지도가 없는 대시보드였다. 이제 넷 다 같은 지도(MapHost)
 *   위에 좌측 패널로 뜨고(TrackMapFrame), 각자 자기 답을 지도에 그린다 —
 *   Platform=실측 범위·자리별 추천 / Page=공실·임대시세 / Posting=입점 자리와 월임대료 /
 *   상권 선택도 **세 트랙이 하나를 공유한다.** 같은 place 에 대한 세 질문이라, 탭을 옮길
 *   때마다 상권을 다시 고르게 하면 흐름이 끊긴다.
 *
 * 2026-11-08: **넓은 화면(≥1200px)은 「머리 / 왼쪽 · 지도 · 오른쪽」 칸 배치다**(사용자 피드백 — 지도가 크고 기능이
 *   작아 쓰기 불편했다). 지도는 여전히 하나(MapHost)이고 가운데 칸에 선다. 트랙 화면은 고르기 덩어리(상권 목록 ·
 *   건물 목록 · 비용 입력 · 기능 메뉴)를 왼쪽 칸에, 답을 오른쪽 칸에 꽂는다(components/mapLayoutContext.ts · MapSlot).
 *   좁은 화면은 예전처럼 지도 위 패널 하나다. 레일 · 세 구현 화면 · 진입로는 그대로다(PPPP 화면 보존 규칙).
 *
 * 2026-09-13(화면설계서 3판): **「내 사업」을 세 트랙이 공유한다.** 주요 고객이 상권을 먼저 고르는
 *   분석가에서 업종·지금 가게에서 출발하는 사업자(창업 · 업종 바꾸기 · 상권 옮기기)로 바뀌었다.
 *   상권과 같은 급의 공유 값이라 여기 둔다 — 처음 방문이면 카드를 펴고, 「시작」하면
 *   Platform 의 「내 업종으로 본 상권」부터 답한다(2026-09-26 부터 첫 화면이 Platform 이라
 *   카드도 그 위에 펴진다. 그전에는 Page 지도 위였다).
 *
 * 2026-09-23(B9): **계정 화면 3종**은 해시로 연다 — #login · #signup · #account(API 키).
 *   화면을 갈아끼우지 않고 지도 위 모달(AccountDialog)로 띄운다. 트랙 패널도 그대로 남아,
 *   닫으면 보던 자리로 돌아온다. 레일 맨 아래 「계정」이 입구다(그 바로 위가 「의견 보내기」 — 2026-11-08).
 *   2026-09-28(P2): #feedback(파일럿 피드백 — NPS·결제 의향)을 같은 틀에 더했다. 입구는 #account 화면.
 *   2026-09-28(P1): 로그인해 있으면 분석 요청에도 토큰이 실린다(lib/api.ts analysisFetch). 그 토큰이
 *   만료되면 분석은 익명으로 계속 돌고, 여기서 「로그인이 만료됐습니다」 한 줄을 띄운다.
 *
 * 2026-12-24(사용자 승인 「예시 그대로」): **왼쪽 세로 메뉴(레일)를 없앴다.** 로고 · 홈 · 의견 보내기 · 계정은 패널 머리에, Platform · Page ·
 *   Proposal 은 그 아래 **탭**에 있다(`nav.dock`). 오른쪽은 화면 높이 전체가 무대(지도 · 3D)다. 메뉴가 선 자리만 바뀌었고 PPPP 화면 보존
 *   규칙은 그대로다 — 셋 다 · 이 순서로 · 로그인 없이 · 늘 보인다(접어도, 휴대폰 시트를 내려도).
 *   → docs/decision-panel-tabs-stage-2026-12-24.md
 *
 * #admin 해시는 관리자 커버리지 패널로 간다. 네비게이션에 버튼을 두지 않는다 —
 * 지도에서 제외된 건물 수는 공개 대상이 아니다(2026-07-26). 데이터 자체도
 * X-Admin-Token 이 있어야 오므로 해시를 안다고 값이 보이지는 않는다.
 */
type View = "platform" | "map" | "proposal" | "posting";

/* 탭이 **어느 트랙인지 색으로** 말한다(2026-09-06 레일 · 2026-12-24 부터 패널 위쪽 탭). 값은 CSS 가 --track-* 토큰에서
   가져오고(App.css), 여기서는 **이름만** 넘긴다(색 하드코딩 금지 — design skill 규칙).
   ⚠ view key 와 track 이름은 하나만 어긋난다 — Page 트랙의 화면 key 는 "map" 이다. */
const NAV: { key: View; label: string; icon: JSX.Element; track: TrackKey }[] = [
  // PPPP 세 트랙. 전통 4P 와 1:1 대응한다(2026-09-05 재정의): Place▶Platform · Product▶Page ·
  // Price▶Proposal.
  // ⛔ 2026-10-21 PPPP 화면 보존 규칙(사용자 확정 · CLAUDE.md): 세 트랙의 구현 화면은 절대 화면에서 빼지 않는다 —
  //   이 배열에서 빼거나 · 숨기거나 · 다른 화면으로 갈아끼우지 않는다. 가드는 src/ppppScreens.test.tsx.
  // 2026-09-26: 레일 순서를 **Platform → Page → Proposal** 으로 되돌렸다 —
  //   PPPP 프레임워크 순서 그대로다. 그전(2026-09-15)에는 사용자가 밟는 순서를 따라
  //   Page 를 맨 위에 뒀는데, 레일이 프레임워크를 말하지 않는 쪽이 더 헷갈렸다.
  //   첫 화면도 같이 Platform 으로 옮겼다(아래 useState<View>) — 레일 맨 위와 처음 열리는
  //   화면이 어긋나지 않게.
  { key: "platform", label: "Platform", icon: <IconSpark />, track: "platform" },
  { key: "map", label: "Page", icon: <IconPin />, track: "page" },
  // 2026-11-29 사용자 「방금 만든 html 파일대로 PlaceOS 홈페이지에 배포」 — 레일이 넷이 됐다: Page 와 계산 사이에 **Proposal**(입점 희망서 —
  //   PlaceOS 에 입력한 값으로 채우고 PDF 로 저장 · pages/ProposalConsole)을 새로 두고, 그전 Proposal(입점 계산)은 이름만 **Plan** 으로 바꿨다.
  //   트랙 키 `posting` 은 그대로다(옛 주소 `track=posting` · 저장한 계산 · 색이 그대로 간다) → docs/decision-proposal-plan-split-2026-11-29.md
  { key: "proposal", label: "Proposal", icon: <IconDoc />, track: "proposal" },
  // 2026-12-01 사용자 「plan 파트 데이터는 없애지말고 화면에만 안보이게」 — 항목은 그대로 두고 레일은 visibleTracks(NAV)만 그린다
  //   (lib/screenFlags.PLAN_ON_SCREEN · 코드 · 저장값 보존) → docs/decision-plan-hidden-2026-12-01.md
  { key: "posting", label: "Plan", icon: <IconKey />, track: "posting" },
];

/** 지도 탐색이 여는 해시(2026-10-13 · 화면설계서 5판 §10). 계정 창을 닫으면 여기로 돌아온다 — 해시를 비우면
 *  랜딩으로 간다(2026-12-11 부터 로그인했어도 · 그전엔 홈(흐름)).
 *  ⛔ PPPP 세 구현 화면의 입구다. 흐름의 「지도」 진입로(허브 탭 · 상권 소개 · 빈 자리 목록)는 늘 여기로 온다
 *  (2026-10-21 PPPP 화면 보존 규칙).
 *  2026-10-24: 홈이 트랙·상권·건물을 쿼리로 실어 올 수 있다(`#/explore?track=page&…` — flow/route.explorePath).
 *  그래서 지도 탐색인지는 `===` 가 아니라 `isExploreHash` 로 가른다. */
export const EXPLORE_HASH = "#/explore";

/** 쿼리의 트랙 → 레일 화면 key(Page 트랙의 화면 key 만 "map" 이다 — 위 NAV 주석) */
const TRACK_VIEW: Record<ExploreTrack, View> = { platform: "platform", page: "map", proposal: "proposal", posting: "posting" };

/**
 * 지도 탐색 — 3·4판의 지도 + 세 트랙 화면(5판 §10). 5판부터 **로그인 없이도** 연다(token = null).
 * 로그인 전에는 「내 사업」을 흐름의 답에서 받아 쓰고 서버에 저장하지 않는다.
 */
export function WorkspaceApp({ initialBusiness, token }: { initialBusiness: BusinessState; token: string | null }) {
  // 흐름이 실어 보낸 대상(2026-10-24) — 홈의 「지도에서 내 자리 보기」·지도 미리보기가 트랙·상권·건물을 쿼리로 싣는다.
  // 열리는 순간 한 번만 읽는다. 쿼리 없는 진입(허브 탭 · R2 「지도에서 자세히」 · R3 · 주소창)은 아래 기본 규칙 그대로다.
  // R2 하단 주 버튼(2026-11-01)은 쿼리를 싣는다 — 그 상권 · Platform 트랙.
  const [target] = useState(() => parseExplore(window.location.hash));
  const [openedFlow] = useState(loadFlow);
  // 첫 화면은 **Platform** 이다(2026-09-26 — 그전 Page 지도, 2026-09-12). 되돌리려면 이 한 줄만 바꾼다.
  // 「내 사업」 카드는 이 위에 펴진다. 「시작」이 가는 곳도 Platform 이라(startBusiness) 이제
  // 같은 화면이고, 「그냥 둘러보기」는 카드만 걷고 Platform 에 남는다(그전에는 Page 지도).
  // 흐름이 트랙을 실어 왔으면 그 트랙으로 연다 — 레일 넷은 그대로이고 첫 화면만 다르다.
  const [view, updateView] = useState<View>(() => (target?.track ? TRACK_VIEW[target.track] : "platform"));
  // 입력 초안은 이번 작업 동안만 보관한다. 지도 표식은 비활성 트랙과 함께 해제한다.
  const [postingDrafts] = useState(() => new Map<string, PostingDraft>());
  // 흐름에서 고른 상권으로 연다(2026-10-21). 그전에는 늘 가로수길로 열려, 흐름에서 「지도」를 누르면 보던 상권이 바뀌었다.
  // 10-18 PR #141 은 그 문제를 고치려고 흐름의 「지도」를 흐름 자체 지도로 돌렸고, 그 바람에 PPPP 세 화면으로 가는 길이
  // UI 에서 사라졌다 — 문제는 진입로가 아니라 여기서 고친다(PPPP 화면 보존 규칙 · CLAUDE.md).
  // 흐름의 상권 목록도 이 화면과 같은 gold 거점이고, 목록에 없으면 MapShell·PlatformConsole 이 첫 거점으로 물러난다.
  // 쿼리의 상권·건물이 흐름의 상권보다 앞선다(그 주소를 연 화면이 고른 것이다). 건물은 Page 의 선택 건물로 들어가고,
  // MapShell 이 건물 목록을 받은 뒤 카메라를 그 건물로 옮긴다(PG-07 — Platform 「Page에서 이 건물 보기」와 같은 길).
  const [pageWorkspace, setPageWorkspace] = useState(() => {
    const workspace = createPageWorkspace();
    const districtId = target?.district ?? openedFlow.districtId;
    return {
      ...workspace, ...(districtId ? { districtId } : {}),
      selectedId: target?.building && districtId ? target.building : null,
    };
  });
  // Posting 트랙으로 건물까지 실어 왔으면 그 건물의 입점 계산으로 연다(Page 「입점 검토」와 같은 인계 — 유닛이 없으면 화면이 말한다)
  const [postingSelection, setPostingSelection] = useState<(BuildingSelection & { requestId: number }) | undefined>(() => {
    const districtId = target?.district ?? openedFlow.districtId;
    if ((target?.track !== "posting" && target?.track !== "proposal") || !target.building || !districtId) return undefined;
    const at = openedFlow.spaceAt;
    const name = at && at.buildingId === target.building && at.name ? at.name : "고른 건물";
    return { districtId, buildingId: target.building, buildingName: name, requestId: 1 };
  });
  // 패널 모양(접힘 · 휴대폰 시트 높이) — MapHost 가 알려 준다. 도크의 탭이 시트를 따라 움직이고, 접으면 도크만 남는다(App.css)
  const [mapShape, setMapShape] = useState<StageShape>({ collapsed: false, sheet: "half" });
  const [formSheet, setFormSheet] = useState<SheetHeight>("half");
  const shape: StageShape = view === "proposal" ? { collapsed: false, sheet: formSheet } : mapShape;
  // 탭의 작은 글 — 지금 고른 상권 · 건물의 이름. 목록을 이미 받은 트랙 화면이 알려 준다(이름 때문에 목록을 또 부르지 않는다)
  const [named, setNamed] = useState<Partial<Record<"district" | "building", { id: string; name: string }>>>({});
  const onNamed = useCallback((kind: "district" | "building", id: string, name: string) => setNamed((prev) =>
    prev[kind]?.id === id && prev[kind]?.name === name ? prev : { ...prev, [kind]: { id, name } }), []);
  const [blanks, setBlanks] = useState<number | null>(null);
  // 무대(2026-12-24) — 고른 층은 Page 의 「빈 층 임대료」 표와 오른쪽 3D 가 같이 쓰고, 자리 비교 단계는 지도 위 칩으로 골라 지도로 연다.
  // 흐름에서 고른 자리의 건물로 열었으면 그 층이 골라져 있다(2026-12-27) — 비워 두면 Page 는 「층을 고르지 않아」라고 하는데 희망서에는 그 층이 적힌다
  const [floorPick, setFloorPick] = useState<FloorPick | null>(() => floorOfSpace(openedFlow.spaceId, pageWorkspace.selectedId));
  const [platformStep, setPlatformStep] = useState("pick");
  // 무대가 지금 보이는 것(아직 모르면 null) — Page 의 레이어 단추를 3D 에서 누르면 지도로 돌아가 그 자료를 보인다. Proposal 은 지도를 볼 때만 네이버 지도를 켠다
  const [stageShows, setStageShows] = useState<StageShows | null>(null);
  const pageWorkspaceRef = useRef(pageWorkspace);
  useLayoutEffect(() => { pageWorkspaceRef.current = pageWorkspace; }, [pageWorkspace]);
  const setView = useCallback((asked: View, selection?: Partial<BuildingSelection>) => {
    // Plan 을 화면에서 숨긴 동안(PLAN_ON_SCREEN) 계산 화면으로 가려던 길은 Page 로 연다 — 주소 `track=posting` 과 같은 규칙(flow/route)
    const next: View = asked === "posting" && !PLAN_ON_SCREEN ? "map" : asked;
    updateView(next);
    const track = NAV.find((item) => item.key === next)!.track as ExploreTrack;
    const postingTarget = next === "posting" || next === "proposal" ? postingSelection : undefined;
    // 희망서는 Page 에서 지금 고른 건물이 먼저다(아래 proposalPlace) — 주소에 앞서 연 건물을 적으면 새로고침 · 뒤로가기가 그 건물의 희망서를 연다
    const building = next === "proposal" ? pageWorkspace.selectedId ?? postingTarget?.buildingId : postingTarget?.buildingId ?? pageWorkspace.selectedId;
    const path = explorePath({ track, district: selection?.districtId ?? postingTarget?.districtId ?? pageWorkspace.districtId,
      building: selection?.buildingId ?? building });
    if (window.location.hash !== `#${path}`) {
      window.history.pushState(null, "", `#${path}`);
    }
  }, [pageWorkspace.districtId, pageWorkspace.selectedId, postingSelection]);
  const navigateStep = (track: ExploreTrack) => setView(TRACK_VIEW[track]);
  const reviewBuilding = (selection: BuildingSelection) => {
    setPostingSelection((previous) => previous?.districtId === selection.districtId
      && previous.buildingId === selection.buildingId && previous.unitId === selection.unitId
      ? previous : { ...selection, requestId: (previous?.requestId ?? 0) + 1 });
    // 2026-11-30 사용자 승인(D2): Page 의 주 버튼은 입점 희망서(Proposal)로 잇는다 — Plan 은 계약 이후 서비스라 Proposal 의 끝에서 연다
    setView("proposal", selection);
  };
  // 세 트랙이 공유하는 상권. 단일 출처는 Page 작업공간이다 — 거점을 바꾸면 Page 의
  // 검색·선택이 비워지는 규칙(MapShell setDistrictId)을 다른 트랙에서 바꿔도 똑같이 지킨다.
  const districtId = pageWorkspace.districtId;
  const setDistrictId = useCallback((id: string) => {
    if (id !== districtId) {
      postingDrafts.clear();
      setPostingSelection(undefined);
    }
    setPageWorkspace((w) => (w.districtId === id ? w
      : { ...w, districtId: id, query: "", status: "all", selectedId: null }));
    const route = parseExplore(window.location.hash);
    if (route && route.district !== id) window.history.replaceState(null, "", `#${explorePath({ track: route.track, district: id })}`);
  }, [districtId, postingDrafts]);
  // ── 트랙 간 인계(화면설계서 2판 인계 표) ─────────────────────────────────────
  // Platform → Page: 그 건물을 Page 에서 연다. 상권·선택 건물은 Page 작업공간 하나에 쓰고,
  // 검색어·상태 필터는 비운다 — 조건에 걸려 넘겨받은 건물이 목록에서 안 보이면 안 된다.
  const openInPage = useCallback((selection: BuildingSelection) => {
    setPageWorkspace((w) => ({
      ...w, districtId: selection.districtId, selectedId: selection.buildingId, query: "", status: "all",
    }));
    setView("map", selection);
  }, [setView]);
  // 창업자가 맞춤 상권에서 고른 후보(2026-12-22 · flow/screens/Match). 후보가 아닌 상권으로 열었으면(「다른 상권 직접 고르기」) 고른 것은
  // 그 상권이라 줄을 그리지 않는다. 답은 브라우저에 하나뿐이라, 후보가 없는 범위(고양·파주 전용 지도)로 열 때도 그리지 않는다
  const [picks] = useState(() => {
    const { picks: all } = openedFlow.target;
    return showsDistrictTypes() && all.length > 1 && all.some((p) => p.id === pageWorkspace.districtId) ? all : null;
  });
  // Platform · Page 는 그 자리에서 상권만 바꾼다. 상권이 바뀌면 오른쪽 칸이 통째로 새로 그려져(아래 기록의 key) 누른 단추가 사라진다 —
  // 새로 그린 단추로 초점을 돌려준다. Platform 은 보던 단계도 지킨다(같은 질문을 상권마다 견준다). Page 의 단계는 고른 건물에 대한 것이라 처음부터다
  const [pressedCandidate, setPressedCandidate] = useState<string | null>(null);
  const switchCandidate = (id: string) => {
    const step = view === "platform" ? stepOf(window.location.hash) : null;
    setPressedCandidate(id);
    setDistrictId(id);
    if (step) window.history.replaceState(null, "", hashWithStep(window.location.hash, step));
  };
  // Proposal 은 자리 하나에 대한 문서라 그 상권의 빈 자리(Page)부터 연다. 떠나는 주소는 그대로 둔다 — 뒤로 오면 쓰던 상권의 Proposal 이다
  const openCandidate = (id: string) => {
    if (id === districtId) return;
    setPressedCandidate(id);
    postingDrafts.clear();
    setPostingSelection(undefined);      // 남기면 레일로 다시 연 Proposal 의 주소가 앞 상권 · 앞 건물이 된다
    setPageWorkspace((w) => ({ ...w, districtId: id, query: "", status: "all", selectedId: null }));
    setView("map", { districtId: id, buildingId: "" });
  };
  // 핸들러 수명을 고정한다. 입력·건물 선택마다 목록 조회 이펙트를 재시작하지 않는다.
  const changePageWorkspace = useCallback((update: React.SetStateAction<PageWorkspace>) => {
    const next = typeof update === "function" ? update(pageWorkspaceRef.current) : update;
    pageWorkspaceRef.current = next;
    if (next.districtId !== districtId) setDistrictId(next.districtId);
    setPageWorkspace(next);
    const route = parseExplore(window.location.hash);
    // 한 페이지씩(2026-11-30)의 step 은 그대로 둔다 — 건물 선택을 주소에 맞추다 step 을 떼면 뒤로가기 기록이 어긋난다
    if (route?.track === "page") window.history.replaceState(null, "", hashWithStep(`#${explorePath({
      track: "page", district: next.districtId, building: next.selectedId,
    })}`, stepOf(window.location.hash)));
  }, [districtId, setDistrictId]);

  /** 3D 에서 건물을 눌렀다 — Platform 이면 Page 로 이어 열고, Page 면 그 건물로 바꾼다(목록 조건에 걸려 안 보이면 안 되니 조건을 비운다) */
  const pickOnStage = useCallback((buildingId: string) => {
    if (view === "platform") openInPage({ districtId, buildingId, buildingName: "고른 건물" });
    else changePageWorkspace((w) => ({ ...w, selectedId: buildingId, query: "", status: "all" }));
  }, [view, districtId, openInPage, changePageWorkspace]);

  // ── 「내 사업」(화면설계서 3판 공통 프레임) ───────────────────────────────────
  const [business, setBusiness] = useState<BusinessState>(initialBusiness);
  const [bizOpen, setBizOpen] = useState(() => business.status === "unset");
  const [industries, setIndustries] = useState<IndustryOption[] | null | "error">(null);
  // 상권 목록은 카드(지금 가게 상권)와 칩 문구(지금 상권 이름), 링크로 바로 연 희망서의 상권 이름(탭 · 3D 받침)에만 쓴다 — 필요할 때 한 번만 받는다.
  // 요약 응답은 상권마다 격자를 다시 계산해 무겁다(services/business_fit._served 독스트링).
  const [bizDistricts, setBizDistricts] = useState<DistrictSummary[]>([]);
  const profile = business.status === "set" ? business.profile : null;
  const answers = useAnswerOrder(openedFlow, profile, view === "platform");
  const needDistricts = bizOpen || !!profile?.homeDistrictId || (view === "proposal" && named.district?.id !== districtId);
  useEffect(() => {
    let alive = true;
    listIndustries().then((r) => alive && setIndustries(r.industries)).catch(() => alive && setIndustries("error"));
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    if (!needDistricts || bizDistricts.length) return;
    let alive = true;
    listDistricts()
      .then((all) => alive && setBizDistricts(all.filter((d) => d.vacancy_source === "gold")))
      .catch(() => { /* 카드의 상권 칸만 비활성 — 목적·업종은 계속 고를 수 있다 */ });
    return () => { alive = false; };
  }, [needDistricts, bizDistricts.length]);
  const [bizAnnounce, setBizAnnounce] = useState("");
  const [saveError, setSaveError] = useState("");
  const [saving, setSaving] = useState(false);
  const startBusiness = useCallback(async (next: BusinessProfile) => {
    const state: BusinessState = { status: "set", profile: next };
    if (token) {
      setSaving(true);
      setSaveError("");
      try { await saveBusinessWorkspace(token, state); }
      catch { setSaveError("사업 정보를 저장하지 못했습니다. 다시 시도해 주세요."); return; }
      finally { setSaving(false); }
    }
    setBusiness(state);
    setBizOpen(false);
    if (next.homeDistrictId) setDistrictId(next.homeDistrictId);
    setBizAnnounce(`${businessChipText(state, Array.isArray(industries) ? industries : null, bizDistricts)}로 설정됨`);
    setView("platform", next.homeDistrictId ? { districtId: next.homeDistrictId } : undefined);
  }, [industries, bizDistricts, setDistrictId, setView, token]);
  const browse = useCallback(async () => {
    const state: BusinessState = { status: "browsing" };
    if (token) {
      setSaving(true);
      setSaveError("");
      try { await saveBusinessWorkspace(token, state); }
      catch { setSaveError("사업 정보를 저장하지 못했습니다. 다시 시도해 주세요."); return; }
      finally { setSaving(false); }
    }
    setBusiness(state);
    setBizOpen(false);
  }, [token]);
  const industryList = Array.isArray(industries) ? industries : null;
  // 「내 업종」 — 지금 가게의 업종(바꾸기) 또는 할 업종(창업·옮기기). Page 강조·Platform 순위의 기준이다.
  const myIndustry = findIndustry(industryList, profile?.industryKey);
  // Posting 의 업종 **기본값** — 해 볼 업종이다. 바꾸기면 바꿀 업종(없으면 빈칸)이고, 지금(버릴) 업종이
  // 아니다(2026-10-06 · docs/finding-project-review-4roles-2026-10-06.md §2-1).
  const workIndustry = findIndustry(industryList, workIndustryKey(profile));
  const customIndustry = customWorkIndustry(profile);
  // Platform 업종 바꾸기 표 → Posting 업종칸(인계 표 「Platform → Posting」).
  const [postingIndustry, setPostingIndustry] = useState<{ input: string; requestId: number }>();
  const tryIndustry = useCallback((input: string) => {
    setPostingIndustry((prev) => ({ input, requestId: (prev?.requestId ?? 0) + 1 }));
    setView("posting");
    // 바꾸기: 순위표에서 고른 업종을 「바꿀 업종」으로 남긴다 — 다음에 Posting 에 바로 들어와도 그 업종으로
    // 시작한다. 저장이 실패해도 이번 방문 동안은 메모리 값으로 돈다(인계 자체는 이미 끝났다).
    const picked = industryList?.find((i) => i.input === input);
    if (profile?.goal === "pivot" && picked && picked.key !== profile.industryKey
        && picked.key !== profile.targetIndustryKey) {
      const next: BusinessState = { status: "set", profile: { ...profile, targetIndustryKey: picked.key, targetIndustryDetailKey: null } };
      setBusiness(next);
      if (token) saveBusinessWorkspace(token, next).catch(() => { /* 위 주석 */ });
    }
  }, [industryList, profile, setView, token]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      // 실패해도 조용히 넘어간다 — 그 탭을 누를 때 lazy 가 다시 받는다.
      for (const load of [loadMapShell, loadPlatform, ...(PLAN_ON_SCREEN ? [loadPosting] : [])]) load().catch(() => {});
    }, PRELOAD_DELAY_MS);
    return () => window.clearTimeout(t);
  }, []);
  // 희망서의 자리 — Page 「이 자리 비용 확인」 · 「입점 검토」로 넘긴 자리(층까지). Page 에서 그 뒤 다른 건물을 골랐으면 그 건물(층은 모른다)
  const handed = postingSelection?.districtId === districtId ? postingSelection : undefined;
  const proposalPlace = pageWorkspace.selectedId && pageWorkspace.selectedId !== handed?.buildingId
    ? { districtId, buildingId: pageWorkspace.selectedId, buildingName: "고른 건물", requestId: 0 } : handed;
  const stageName = (named.district?.id === districtId ? named.district.name : null)
    ?? picks?.find((p) => p.id === districtId)?.name ?? bizDistricts.find((d) => d.id === districtId)?.name;
  const buildingNameOf = (id: string | null | undefined) => (id && named.building?.id === id ? named.building.name : undefined);
  const floorOf = (buildingId: string | null | undefined) => (floorPick && floorPick.buildingId === buildingId ? floorPick.lv : null);
  // 희망서의 층 — 매물로 넘어온 층, 없으면 Page 와 3D 가 함께 보는 층(단추 대신 위쪽 탭으로 왔을 때)
  const proposalFloor = floorNumberOf(floorFromUnitId(proposalPlace?.unitId)) ?? floorOf(proposalPlace?.buildingId);
  const tabNote: Record<View, string> = {
    platform: stageName ?? "상권 고르기",
    map: !pageWorkspace.selectedId ? "건물 고르기" : buildingNameOf(pageWorkspace.selectedId) ?? "고른 건물",
    proposal: blanks == null ? "희망서 쓰기" : blanks ? `${blanks}칸 남음` : "다 채웠어요",
    posting: "입점 계산",
  };
  const [hash, setHash] = useState(() => window.location.hash);
  const isAdmin = hash === "#admin";
  const isBoard = hash === "#board";
  const accountScreen = ACCOUNT_SCREENS[hash];
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    const onExpired = () => setSessionExpired(true);
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  useEffect(() => {
    const onHash = () => {
      setHash(window.location.hash);
      const next = parseExplore(window.location.hash);
      if (!next) return;
      updateView(next.track ? TRACK_VIEW[next.track] : "platform");
      if (next.district && next.district !== districtId) setDistrictId(next.district);
      if ((next.track === "posting" || next.track === "proposal") && next.district && next.building) {
        const { district: selectedDistrict, building } = next;
        setPostingSelection((previous) => previous?.districtId === selectedDistrict && previous.buildingId === building
          ? previous : { districtId: selectedDistrict, buildingId: building, buildingName: "고른 건물",
            requestId: (previous?.requestId ?? 0) + 1 });
      }
      if (next.district) setPageWorkspace((w) => ({ ...w, districtId: next.district!,
        ...(w.districtId !== next.district ? { query: "", status: "all" as const, selectedId: null } : {}),
        ...(next.building ? { selectedId: next.building } : {}),
      }));
    };
    window.addEventListener("hashchange", onHash);
    window.addEventListener("popstate", onHash);
    return () => { window.removeEventListener("hashchange", onHash); window.removeEventListener("popstate", onHash); };
  }, [districtId, setDistrictId]);
  // 레일에서 열 때만 기록을 남긴다(휴대폰 뒤로가기가 창을 닫게). 창 안에서 화면을 옮기거나
  // 닫을 때는 기록을 바꿔치기만 한다 — 가입→로그인→키를 오간 만큼 뒤로가기를 누르게 하지 않는다.
  const openAccount = useCallback(() => {
    // 로그인 전이면 흐름의 「내 정보」로 — 거기서 로그인한다(종전 계정 창은 로그인 뒤 화면이다)
    if (!token) { window.location.hash = "#/me"; return; }
    window.location.hash = "#account";
    setHash("#account");
  }, [token]);
  const relogin = useCallback(() => {
    setSessionExpired(false);
    window.location.hash = "#login";
    setHash("#login");
  }, []);
  const goAccount = useCallback((screen: AccountScreen) => {
    window.history.replaceState(null, "", `#${screen}`);
    setHash(`#${screen}`);
  }, []);
  const closeAccount = useCallback(() => {
    // 해시를 비우면 랜딩으로 간다(2026-12-11 부터 로그인했어도) — 보던 지도로 돌아오게 지도 탐색 해시를 둔다
    window.history.replaceState(null, "", window.location.pathname + window.location.search + EXPLORE_HASH);
    setHash(EXPLORE_HASH);
  }, []);

  if (isAdmin) return <AdminCoverage />;
  // #board 는 종전 거점 보드(PageDashboard). 층별 매물·입점·마케팅 섹션이 아직 다른
  // 화면으로 다 옮겨지지 않아 지우지 않고 해시로 남겼다. TODO: 이사가 끝나면 뺀다.
  if (isBoard) return <PageDashboard />;

  return (
    // 세 트랙 모두 왼쪽 패널 + 오른쪽 무대라 셸은 늘 문서 스크롤을 잠근다(패널이 스스로 스크롤한다).
    <div className={["appshell is-map", view === "proposal" ? "is-form" : view === "posting" ? "is-wide" : "",
      shape.collapsed ? "is-folded" : "", `is-sheet-${shape.sheet}`].filter(Boolean).join(" ")}>
      {/* 도크(2026-12-24) — 세로 메뉴(레일)가 있던 것들이 전부 여기 있다: 로고 · 홈 · 의견 보내기 · 계정은 머리 줄, 세 트랙은 그 아래 탭.
          ⛔ PPPP 화면 보존 규칙: 탭은 visibleTracks(NAV) 를 그대로 그린다. 패널을 접어도 · 휴대폰 시트를 내려도 도크는 걷지 않는다. */}
      <nav className="dock" aria-label="주요 화면">
        <div className="dock-head">
          {/* 2026-09-13: 로고 자리를 "S" 한 글자에서 **PlaceOS** 워드마크로 바꿨다("S"는 SpaceOS 시절 머리글자 — 개명 09-12).
              2026-12-24: 글자 "P" 대신 랜딩과 같은 심볼(층을 쌓은 건물)을 쓴다. */}
          <div className="dock-logo" title="PlaceOS" aria-label="PlaceOS">
            <LogoMark size={27} />
            <span className="dock-logo-word">PlaceOS</span>
          </div>
          {/* 5판(2026-10-13): 지도 탐색에서 질문 흐름으로 돌아가는 길 — 흐름이 이 앱의 첫 화면이다 */}
          <a className="dock-link" href="#/home"><IconHome /><span>홈</span></a>
          {/* 2026-11-08: 의견 보내기는 떠 있는 버튼이 아니라 메뉴에 둔다 — 떠 있을 때는 지도 · 패널 글을 가렸다. 의견창(VisitorFeedback)은
              OPEN_VISITOR_FEEDBACK 로 같은 창을 연다. 누른 버튼을 실어 보내 닫을 때 초점이 이 버튼으로 돌아온다. */}
          <button type="button" className="dock-link dock-feedback" aria-haspopup="dialog"
            onClick={(event) => window.dispatchEvent(new CustomEvent(OPEN_VISITOR_FEEDBACK, { detail: { opener: event.currentTarget } }))}>
            <IconFeedback />
            <span>의견 보내기</span>
          </button>
          <button type="button" className={"dock-link dock-account" + (accountScreen ? " active" : "")}
            aria-haspopup="dialog" onClick={openAccount}>
            <IconUser />
            <span>계정</span>
          </button>
        </div>
        {/* 탭 아래 작은 글은 그 화면에서 지금 고른 것이다(상권 · 건물 · 남은 칸). 버튼 이름(Platform · Page · Proposal)에 섞지 않는다 —
            이름은 트랙 이름 그대로여야 하고(가드 · 낭독기), 작은 글은 설명으로 이어 준다. */}
        <div className="dock-tabs">
          {visibleTracks(NAV).map((n) => (
            <div key={n.key} className={"dock-tab" + (view === n.key ? " active" : "")} data-track={n.track}>
              {n.icon}
              <button type="button" data-track={n.track} aria-current={view === n.key ? "page" : undefined}
                aria-describedby={`dock-note-${n.track}`} onClick={() => setView(n.key)}>{n.label}</button>
              <small id={`dock-note-${n.track}`}>{tabNote[n.key]}</small>
            </div>
          ))}
        </div>
      </nav>

      {/* 지도는 앱 수명 동안 **하나**다. 탭이 바뀌어도 언마운트하지 않고 오버레이만
          갈아끼운다 — 그래야 사용자가 맞춰 둔 중심·줌이 탭 왕복에도 남는다. */}
      {/* 2026-11-30 사용자 승인(화면설계서 6판 6-1): Proposal · Plan 은 **한 페이지에 한 질문씩** 넘어가는 화면이다.
          2026-12-24 사용자 승인 「예시 그대로」: Proposal 도 왼쪽 패널 + 오른쪽 무대다 — 무대에는 고른 자리의 3D 가 선다. Plan 은 무대가 없다.
          2026-12-25 사용자 요청 「Proposal에도 Platform, Page와 같은 지도 형식」: 무대(지도 · 3D)는 세 화면이 하나를 같이 쓴다. Proposal 의 왼쪽만 제 패널(.steppage)이다.
          지도 인스턴스는 MapHost 가 그대로 쥐고(숨길 뿐 지우지 않는다) Page 로 돌아오면 카메라 · 후보 · 레이어가 그대로다.
          기록(WorkspaceRecordsProvider)과 「내 사업」 창은 두 모드가 같이 쓰므로 지도 밖에 둔다. */}
      <WorkspaceRecordsProvider key={`${districtId}:${token ?? "anonymous"}`} districtId={districtId}>
      <MapHost active={view !== "posting"} bare={view === "proposal"} idle={view === "proposal" && stageShows !== "map"} onShape={setMapShape}>
        {/* 무대 — 지도 위에 3D 를 얹는다. 패널 · 레이어 단추보다 먼저 그려 그 아래에 깔린다 */}
        <Suspense fallback={null}>
          <StageView districtId={districtId} districtName={stageName} onNamed={onNamed} onView={setStageShows} {...(view === "proposal" ? {
            // Proposal 은 자리를 보여 주기만 한다 — 무대를 눌러 바꾸면 적던 희망서가 다른 건물 것이 된다
            track: "proposal", buildingId: proposalPlace?.buildingId ?? null, buildingName: buildingNameOf(proposalPlace?.buildingId), prefer: "3d",
            floor: proposalFloor,
          } : {
            track: view === "map" ? "page" : "platform", buildingId: view === "map" ? pageWorkspace.selectedId : null, buildingName: buildingNameOf(pageWorkspace.selectedId),
            prefer: view === "map" ? (pageWorkspace.selectedId ? "3d" : "map") : platformStep === "sites" ? "map" : "3d", floor: floorOf(pageWorkspace.selectedId),
            chips: platformStep === "sites", onPick: pickOnStage, onFloor: (lv) => { if (pageWorkspace.selectedId) setFloorPick({ buildingId: pageWorkspace.selectedId, lv }); },
          })} />
        </Suspense>
        {/* 후보 줄은 질문 띠 바로 위다 — 단계 설명(패널 맨 아래)에 넣으면 스크롤해야 보인다 */}
        {picks && view !== "proposal" && <MapSlot name="right" className="candidate-slot" track={view === "map" ? "page" : "platform"}>
          <CandidateBar picks={picks} current={districtId} onPick={switchCandidate} focusCurrent={pressedCandidate === districtId} />
        </MapSlot>}
        <Suspense fallback={<div className="map-loading">화면 불러오는 중…</div>}>
          {view === "platform" && (
            <TrackMapFrame track="platform" label="상권 정체성">
              <PlatformConsole guided districtId={districtId} onNamed={onNamed} onStep={setPlatformStep} after={<ExploreStepHeader track="platform" onNavigate={navigateStep} />} onNext={() => setView("map")} onDistrictChange={setDistrictId} onOpenInPage={openInPage}
                business={profile} industries={Array.isArray(industries) ? industries : null} answers={answers}
                onOpenBusiness={() => setBizOpen(true)} onTryIndustry={PLAN_ON_SCREEN ? tryIndustry : undefined} onOpenPage={() => { setPageWorkspace((w) => ({ ...w, query: "", status: "all", openTwin: true })); setView("map"); }} />
            </TrackMapFrame>
          )}
          {view === "map" && <MapShell workspace={pageWorkspace} onWorkspaceChange={changePageWorkspace} onReview={reviewBuilding}
            floorPick={floorPick} onFloorPick={setFloorPick} onShowMap={stageShows === "3d" ? showMap : undefined} myIndustry={myIndustry} industries={industryList} workKey={workIndustryKey(profile)} onNamed={onNamed} stepHeader={<ExploreStepHeader track="page" onNavigate={navigateStep} />} onPreviousStep={() => setView("platform")} />}
        </Suspense>
      </MapHost>
      {(view === "proposal" || view === "posting") && (
        <div className="steppage" onFocusCapture={(e) => { if (typesText(e.target)) setFormSheet("full"); }}>
          {view === "proposal" && <SheetGrab sheet={formSheet} onChange={setFormSheet} />}
          <Suspense fallback={<div className="map-loading">화면 불러오는 중…</div>}>
            {view === "proposal" && (
              <ProposalConsole districtId={districtId} onBlanks={setBlanks}
                header={picks && <CandidateBar picks={picks} current={districtId} onPick={openCandidate} note="다른 상권을 누르면 그 상권의 빈 자리(Page)부터 열려요. 여기 적은 내용은 남지 않아요." />}
                onOpenPlan={PLAN_ON_SCREEN ? () => setView("posting") : undefined}
                selection={proposalPlace} floor={proposalFloor}
                industryKey={workIndustryKey(profile)} industryLabel={workIndustry?.label ?? customIndustry ?? null} />
            )}
            {view === "posting" && PLAN_ON_SCREEN && (customIndustry ? <div className="fitcard"><h2>{customIndustry} · 입점 비용 검토</h2>
                <p>이 업종의 매출·순익·회수기간 자동 계산은 미지원입니다. 지도에서 후보를 저장해 「후보 비교」에서 직접 확인한 조건을 비교하세요.</p>
                <Button onClick={() => setView("map")}>지도에서 후보 찾기</Button>
                <Button variant="ghost" onClick={() => setBizOpen(true)}>업종 수정</Button>
              </div> : <PostingConsole drafts={postingDrafts} selection={postingSelection?.districtId === districtId ? postingSelection : undefined} districtId={districtId} onDistrictChange={setDistrictId}
                defaultIndustry={workIndustry?.input}
                industryRequest={postingIndustry} />)}
          </Suspense>
        </div>
      )}
      <BusinessSetup state={business} industries={industries} districts={bizDistricts} districtId={districtId}
        open={bizOpen} onOpenChange={setBizOpen} onStart={startBusiness} onBrowse={browse} saving={saving}
        showChip={view === "platform" || view === "map"} />
      </WorkspaceRecordsProvider>
      {saving && <p className="session-note" role="status">사업 정보 저장 중…</p>}
      {saveError && <p className="session-note" role="alert">{saveError}</p>}
      <span className="sr-only" aria-live="polite">{bizAnnounce}</span>
      {sessionExpired && !accountScreen && (
        <p className="caveat-note caveat-withheld session-note" role="status">
          로그인이 만료됐습니다. 지도는 그대로 쓸 수 있지만 사용 기록이 조직에 남지 않습니다.
          <Button variant="ghost" onClick={relogin}>다시 로그인</Button>
          <Button variant="ghost" aria-label="알림 닫기" onClick={() => setSessionExpired(false)}>닫기</Button>
        </p>
      )}
      {accountScreen && (
        <AccountDialog onClose={closeAccount}>
          <Suspense fallback={<p className="acct-lede">불러오는 중…</p>}>
            {accountScreen === "login" && <Login go={goAccount} />}
            {accountScreen === "signup" && <Signup go={goAccount} />}
            {accountScreen === "account" && <ApiKeys go={goAccount} />}
            {accountScreen === "feedback" && <Feedback go={goAccount} />}
          </Suspense>
        </AccountDialog>
      )}
    </div>
  );
}

/* 레일 아이콘은 components/TrackIcons.tsx 로 옮겼다(2026-10-08 — 랜딩이 같은 그림을 쓴다). */
const IconHome = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
    <path d="M4 11.5 12 5l8 6.5V20a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);

/** 로그인 전 지도 탐색의 「내 사업」 — 흐름의 답. 아직 없으면 「둘러보기」(3판 카드를 다시 펴지 않는다 — 흐름이 그 질문을 한다) */
function anonymousBusiness(): BusinessState {
  const fromFlow = flowToBusiness(loadFlow());
  return fromFlow.status === "set" ? fromFlow : { status: "browsing" };
}

/** 로그아웃 상태에서 가입·로그인 화면(Home)을 내는 해시. 이 밖의 해시(없음 · #how 같은 랜딩 앵커)는 랜딩이다.
 *  #account · #feedback 도 포함하는 이유: 로그아웃·세션 만료 직후 해시가 그대로 남아 있어, 랜딩으로 보내면
 *  방금 쓰던 사람이 로그인 화면이 아니라 소개 페이지를 만난다(그전에는 늘 Home 이었다). */
const AUTH_HASHES = new Set(["#login", "#signup", "#account", "#feedback"]);

/** 로그인했어도 랜딩을 내는 해시 — 빈 주소와 랜딩의 같은 쪽 앵커(LANDING_ANCHORS · 2026-12-19 시안 그대로 옮기며 늘었다 · 12-20 #service 를 지워 #explore ~ #limits).
 *  2026-12-11 사용자 지시 「구글, 네이버, 카카오로 로그인 했을때도 사진과 같은 화면이 나올 수 있도록 홈화면 설정 변경」 —
 *  그전(5판 2026-10-13)엔 로그인한 사람이 해시 없이 오면 홈(흐름 · 7판부터 건물주는 #/owner)이 첫 화면이었고,
 *  랜딩 앵커는 지도 작업 화면으로 튕겼다 → docs/decision-landing-home-signed-in-2026-12-11.md
 *  앵커 목록은 랜딩이 쓰는 id 와 한 곳(pages/landing/anchors.ts)에서 온다 — 여기 없는 앵커를 누르면 로그인한 사람은 작업 화면으로 튕긴다. */
const LANDING_HASHES = new Set(["", "#", ...LANDING_ANCHORS.map((id) => `#${id}`)]);

/** 계정이 바뀌면 작업 화면을 다시 마운트한다. */
function AppContent() {
  const [socialCallback, setSocialCallback] = useState(hasSocialCallback);
  const [token, setToken] = useState(loadToken);
  const lastToken = useRef(token);
  const [workspace, setWorkspace] = useState<BusinessState | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  // #admin 은 로그인 전에도 열린다(2026-10-05). 관리자 API 는 계정과 무관하게 X-Admin-Token 만 보는데,
  // 이 해시 분기가 로그인 뒤에만 서는 WorkspaceApp 안에 있어 계정 없는 운영자는 화면에 못 들어왔다.
  // 로그인 상태의 경로(WorkspaceApp 의 isAdmin)는 그대로 둔다 — 작업 화면 상태를 지키려고 언마운트하지 않는다.
  // 로그아웃 상태의 화면(랜딩 · 가입/로그인 · 관리자)도 같은 해시가 가른다(2026-10-08). 랜딩의 CTA 가 `#signup` · `#login` 이다.
  const [hash, setHash] = useState(() => window.location.hash);
  const adminHash = hash === "#admin";
  useEffect(() => {
    const onHash = () => { setHash(window.location.hash); setSocialCallback(false); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    const changed = () => {
      setSocialCallback(false); setWorkspace(null); setError("");
      // 로그인 직전에 주소를 replaceState 로 바꾸는 길이 있다(소셜 callback 이 「돌아갈 흐름 주소」를 놓는다) — hashchange 가 없어도
      // 지금 주소로 다시 가른다. 그전엔 흐름이 빈 해시를 맡아 실제 주소를 읽었지만, 빈 해시는 이제 로그인해도 랜딩이다(2026-12-11)
      setHash(window.location.hash);
      const prev = lastToken.current, next = loadToken();
      lastToken.current = next;
      // 계정이 바뀌거나 로그아웃하면 이 브라우저의 흐름 답을 지운다 — 공용 PC 에서 다음 사람이 앞사람의 금액·아이템을
      // 보지 않게. 로그인 전 → 로그인은 지우지 않는다(그때까지 고른 것을 계정으로 옮긴다 · 5판 C5)
      if (prev && prev !== next) { clearFlow(); clearLegacyPlan(); clearPlaceMarks(); clearCosts(); }
      setToken(next);
    };
    window.addEventListener(SESSION_CHANGED_EVENT, changed);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, changed);
  }, []);
  // 5판(2026-10-13): 「#/」 로 시작하는 해시는 질문 흐름(FlowApp)이다 — 로그인 없이 끝까지 간다. 지도 탐색(#/explore)만 종전 화면이다.
  // 2026-12-11: 해시 없이(또는 랜딩 앵커로) 오면 로그인했어도 랜딩이 첫 화면이다(LANDING_HASHES — 구글 · 네이버 · 카카오 모두).
  //   로그인한 사람의 랜딩은 「로그인」 대신 「내 정보」, 「이미 계정이 있어요」 대신 「이어서 하기」(건물주 #/owner · 그 밖 #/home)다.
  // 그 밖의 해시(#admin · #board · 계정 창)는 종전대로 지도 위에서 연다.
  const explore = isExploreHash(hash);
  const flowView = !socialCallback && isFlowHash(hash) && !explore;
  const landingView = !socialCallback && !!token && LANDING_HASHES.has(hash);
  // 고객센터(#help) · 공지사항(#notice · 2026-12-11)은 로그인과 상관없이 같은 읽기 화면이다 — 계정 API 를 부르지 않는다.
  // Q&A 게시판(#qna · 같은 날)도 같은 껍데기다 — 로그인했으면 토큰만 넘겨 「내 질문」 · 질문 쓰기에 쓰고, 작업 공간(내 사업)은 부르지 않는다
  const qnaPage = isQnaHash(hash);
  const readPage = hash === "#help" || hash === NOTICE_HASH || qnaPage;
  const needWorkspace = !!token && !flowView && !landingView && !readPage;
  useEffect(() => {
    if (!token || !needWorkspace) return;
    let alive = true;
    getBusinessWorkspace(token).then((data) => { if (alive) setWorkspace(data); }, (err: unknown) => {
      if (!alive) return;
      if (err instanceof Error && "status" in err && err.status === 401) clearToken();
      else setError("내 사업 정보를 불러오지 못했습니다.");
    });
    return () => { alive = false; };
  }, [token, retry, needWorkspace]);
  if (socialCallback) return <SocialCallback />;
  if (hash === "#help") return <Help />;
  if (hash === NOTICE_HASH) return <Notices />;
  if (qnaPage) return <Qna token={token} hash={hash} />;
  if (flowView) return <FlowApp token={token} />;
  if (!token) {
    if (explore) return <WorkspaceApp key="anonymous" token={null} initialBusiness={anonymousBusiness()} />;
    if (adminHash) return <AdminCoverage />;
    return AUTH_HASHES.has(hash) ? <Home /> : <Landing />;
  }
  if (landingView) return <Landing signedIn />;
  if (!workspace) return <main className="acct"><h1>PlaceOS</h1><p role="status">{error || "내 사업 정보 불러오는 중…"}</p>
    {error && <Button onClick={() => { setError(""); setRetry((n) => n + 1); }}>다시 시도</Button>}
    <Button variant="ghost" onClick={clearToken}>로그인 화면으로</Button></main>;
  // 흐름에서 고른 목적·업종이 있으면 그것이 최신이다(흐름은 로그인하는 순간 계정에도 쓴다)
  const fromFlow = flowToBusiness(loadFlow());
  return <WorkspaceApp key={token} token={token} initialBusiness={fromFlow.status === "set" ? fromFlow : workspace} />;
}

export default function App() {
  return <><AppContent /><VisitorFeedback /></>;
}
