import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "./App";
import { typeCost, useCosts } from "@/lib/needSales";
import { clearToken, saveToken, loadToken } from "@/lib/session";
import { ROLE_KEY } from "@/lib/role";
import { installFetchStub } from "@/test/fetchStub";
import { getBusinessWorkspace, listIndustries, listDistricts } from "@/lib/api";
import type { BusinessState } from "@/lib/businessProfile";

vi.mock("@/lib/api", async (original) => ({
  ...await original<typeof import("@/lib/api")>(),
  getBusinessWorkspace: vi.fn(), login: vi.fn(),
  listIndustries: vi.fn().mockResolvedValue({ industries: [] }),
  listDistricts: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/components/MapHost", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/pages/PlatformConsole", () => ({ default: () => <div>상권 탐색</div> }));
// 구글 로그인(GIS)은 페이지 안에서 끝난다 — 버튼이 하는 일(토큰 저장 → onSignedIn)만 흉내 낸다(2026-12-11 · 로그인 뒤 첫 화면 확인용)
vi.mock("@/components/GoogleSignIn", async () => {
  const { saveToken: save } = await import("@/lib/session");
  return { default: ({ onSignedIn }: { onSignedIn: () => void }) =>
    <button type="button" onClick={() => { save("google-user"); onSignedIn(); }}>구글로 계속하기(시험)</button> };
});
beforeEach(() => {
  clearToken();
  vi.mocked(getBusinessWorkspace).mockReset();
  vi.mocked(listIndustries).mockResolvedValue({ industries: [] });
  vi.mocked(listDistricts).mockResolvedValue([]);
});

// 흐름(5판 · 2026-10-13)의 홈 — 계정에 「내 사업」이 없으면 홈이 첫 질문을 묻는다.
// 2026-12-11 사용자 지시 「구글, 네이버, 카카오로 로그인 했을때도 사진과 같은 화면이 나올 수 있도록 홈화면 설정 변경」:
// 로그인한 사람도 해시 없이 오면 첫 화면은 랜딩이다(그전엔 이 홈이었다). 흐름은 #/home · #/start 로 들어간다.
const FLOW_FIRST_QUESTION = { level: 1, name: "어떤 준비를 하고 계세요?" } as const;

/** 로그인한 사람의 랜딩 — 화면은 같고 계정 링크 둘만 바뀐다(「로그인」 → 「내 정보」 · 「이미 계정이 있어요」 → 「이어서 하기」) */
function expectSignedInLanding(resume = "#/home") {
  expect(screen.getByRole("heading", { level: 1, name: /좋은 자리는\s*숫자로\s*먼저\s*보입니다/ })).toBeTruthy();
  expect(screen.getByRole("link", { name: "내 정보" }).getAttribute("href")).toBe("#/me");
  expect(screen.getByRole("link", { name: "이어서 하기" }).getAttribute("href")).toBe(resume);
  expect(screen.queryByRole("link", { name: "로그인" })).toBeNull();
  expect(screen.queryByRole("link", { name: "이미 계정이 있어요" })).toBeNull();
  expect(screen.getAllByRole("link", { name: "시작하기" })[0].getAttribute("href")).toBe("#/role");
}

it("해시 없는 소셜(네이버) callback도 로그인 교환을 처리하고, 로그인한 사람의 랜딩을 연다(2026-12-11)", async () => {
  vi.mocked(getBusinessWorkspace).mockResolvedValue({ status: "unset" });
  sessionStorage.setItem("placeos.social-login.v1", JSON.stringify({ provider: "naver", state: "mock-state", verifier: "v".repeat(43) }));
  window.history.replaceState(null, "", "/?social=naver&code=mock-code&state=mock-state");
  const api = installFetchStub([{ match: /\/social\/naver\/callback$/, body: { access_token: "social-user", token_type: "bearer" } }]);
  render(<App />);
  await screen.findByRole("heading", { level: 1, name: /좋은 자리는\s*숫자로\s*먼저\s*보입니다/ });
  expectSignedInLanding();
  expect(loadToken()).toBe("social-user");
  expect(api.count(/\/social\/naver\/callback$/)).toBe(1);
  expect(window.location.search).toBe("");
  expect(window.location.hash).toBe("");
  expect(getBusinessWorkspace).not.toHaveBeenCalled();   // 랜딩은 계정의 「내 사업」을 부르지 않는다
});

it("흐름에서 저장하려다 소셜 로그인으로 떠났으면 돌아와서 그 화면을 연다 — 랜딩으로 가로채지 않는다", async () => {
  vi.mocked(getBusinessWorkspace).mockResolvedValue({ status: "unset" });
  sessionStorage.setItem("placeos.social-login.v1", JSON.stringify({ provider: "kakao", state: "mock-state", verifier: "v".repeat(43) }));
  sessionStorage.setItem("placeos.flow.resume.v1", JSON.stringify({ kind: null, hash: "#/me", at: Date.now(), page: "다른 페이지" }));
  window.history.replaceState(null, "", "/?social=kakao&code=mock-code&state=mock-state");
  installFetchStub([{ match: /\/social\/kakao\/callback$/, body: { access_token: "social-user", token_type: "bearer" } }]);
  try {
    render(<App />);
    expect(await screen.findByRole("heading", { level: 1, name: "내 정보" })).toBeTruthy();
    expect(window.location.hash).toBe("#/me");
    expect(screen.queryByRole("heading", { level: 1, name: /좋은 자리는\s*숫자로\s*먼저\s*보입니다/ })).toBeNull();
  } finally { sessionStorage.removeItem("placeos.flow.resume.v1"); }
});

it("기존 세션의 사업 정보가 도착해도 소셜 callback을 중단하지 않는다", async () => {
  vi.mocked(getBusinessWorkspace).mockResolvedValue({ status: "unset" });
  saveToken("previous-user");
  sessionStorage.setItem("placeos.social-login.v1", JSON.stringify({ provider: "kakao", state: "mock-state", verifier: "v".repeat(43) }));
  window.history.replaceState(null, "", "/?social=kakao&code=mock-code&state=mock-state");
  installFetchStub([{ match: /\/social\/kakao\/callback$/, body: { access_token: "next-user", token_type: "bearer" } }]);
  render(<App />);
  await waitFor(() => expect(loadToken()).toBe("next-user"));
  expect(getBusinessWorkspace).toHaveBeenCalledWith("previous-user");
  // 2026-12-11: 새 계정으로 로그인을 마치면 랜딩이다(그전엔 흐름 홈이 새 계정의 「내 사업」을 받았다)
  await screen.findByRole("heading", { level: 1, name: /좋은 자리는\s*숫자로\s*먼저\s*보입니다/ });
  expectSignedInLanding();
});
afterEach(() => { clearToken(); window.location.hash = ""; });

// 로그아웃 첫 화면은 랜딩이다(2026-10-08). 가입·로그인 화면(Home)은 `#login` · `#signup` 해시로 든다.
const LANDING = { level: 1, name: /좋은 자리는\s*숫자로\s*먼저\s*보입니다/ } as const;
const HOME = { name: /내 사업의 시작/ } as const;

it("홈페이지에서 소셜 로그인 세션을 받으면 서버의 개인 사업 정보를 불러온다", async () => {
  vi.mocked(getBusinessWorkspace).mockResolvedValue({ status: "unset" });
  window.location.hash = "#login";
  render(<App />);
  expect(screen.getByRole("heading", HOME)).toBeTruthy();
  act(() => {
    window.location.hash = "#/home";
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    saveToken("user-a");
  });
  expect(await screen.findByRole("heading", FLOW_FIRST_QUESTION)).toBeTruthy();
  await waitFor(() => expect(getBusinessWorkspace).toHaveBeenCalledWith("user-a"));
});

it("계정 전환 후 도착한 이전 계정의 응답은 화면에 남지 않는다", async () => {
  let resolveA!: (state: BusinessState) => void;
  vi.mocked(getBusinessWorkspace).mockImplementation((token) => token === "user-a"
    ? new Promise((resolve) => { resolveA = resolve; }) : Promise.resolve({ status: "unset" }));
  installFetchStub([]);
  saveToken("user-a");
  window.location.hash = "#/home";   // 흐름 홈에서 — 빈 주소는 2026-12-11 부터 로그인했어도 랜딩이다
  render(<App />);
  await waitFor(() => expect(getBusinessWorkspace).toHaveBeenCalledWith("user-a"));
  act(() => saveToken("user-b"));
  await screen.findByRole("heading", FLOW_FIRST_QUESTION);
  await act(async () => resolveA({ status: "set", profile: { goal: "start", industryKey: "cafe", homeDistrictId: null, businessName: "이전 사용자 사업" } }));
  // 늦게 온 이전 계정의 「내 사업」이 홈을 채우지 않는다 — 여전히 첫 질문이다
  expect(screen.getByRole("heading", FLOW_FIRST_QUESTION)).toBeTruthy();
  expect(window.localStorage.getItem("placeos.flow.v1") ?? "").not.toContain("cafe");
  act(clearToken);
  // 5판: 흐름은 로그인 없이 도는 본 화면이다 — 로그아웃하면 (비워진) 홈의 첫 질문으로 돌아온다
  expect(screen.getByRole("heading", FLOW_FIRST_QUESTION)).toBeTruthy();
  expect(window.localStorage.getItem("placeos.flow.v1")).toBeNull();
});

it("계정이 바뀌면 앞사람이 흐름에 남긴 답(금액·아이템)을 지운다 — 공용 PC", async () => {
  vi.mocked(getBusinessWorkspace).mockResolvedValue({ status: "unset" });
  installFetchStub([]);
  window.localStorage.setItem("placeos.flow.v1", JSON.stringify({ v: 1, goal: "start", industryKey: "cafe", item: "앞사람 아이템",
    costs: { budget: 8000 } }));
  act(() => typeCost("price", "6500"));      // 하루 필요 판매량 칸(2026-12-27) — 이 창이 열려 있는 동안 남는다
  saveToken("user-a");
  window.location.hash = "#/home";   // 흐름 홈에서 — 빈 주소는 2026-12-11 부터 로그인했어도 랜딩이다
  render(<App />);
  await waitFor(() => expect(document.querySelector(".fl-screen")).not.toBeNull());
  act(() => saveToken("user-b"));
  expect(window.localStorage.getItem("placeos.flow.v1") ?? "").not.toContain("앞사람 아이템");
  expect(await screen.findByRole("heading", FLOW_FIRST_QUESTION)).toBeTruthy();
  expect(renderHook(useCosts).result.current.price).toBe("");
});

it("#admin 은 로그인 전에도 관리자 화면을 연다 — 관리자 API 는 계정이 아니라 X-Admin-Token 만 본다", async () => {
  window.location.hash = "#admin";
  try {
    render(<App />);
    expect(screen.getByRole("heading", { name: "PlaceOS 관리자" })).toBeTruthy();
    expect(screen.queryByRole("heading", LANDING)).toBeNull();
    expect(screen.queryByRole("heading", HOME)).toBeNull();
    expect(getBusinessWorkspace).not.toHaveBeenCalled();           // 계정 API 는 부르지 않는다
    // 이미 열린 화면에서 해시만 바뀌어도(새로고침 없이) 따라간다
    act(() => { window.location.hash = ""; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(await screen.findByRole("heading", LANDING)).toBeTruthy();
    act(() => { window.location.hash = "#admin"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(await screen.findByRole("heading", { name: "PlaceOS 관리자" })).toBeTruthy();
  } finally { window.location.hash = ""; }
});

it("#admin 이 아니고 해시도 없으면 로그인 전 첫 화면은 랜딩이다 — 가입 폼이 아니다", () => {
  window.location.hash = "";
  render(<App />);
  expect(screen.getByRole("heading", LANDING)).toBeTruthy();
  expect(screen.queryByLabelText("비밀번호")).toBeNull();           // 방문자에게 가입부터 요구하지 않는다
  expect(screen.queryByRole("heading", { name: "PlaceOS 관리자" })).toBeNull();
});

it("랜딩의 「시작하기」는 가입 없이 첫 질문을, 「로그인」은 로그인 화면을 열고, 소개로 돌아올 수 있다", async () => {
  window.location.hash = "";
  installFetchStub([]);
  render(<App />);
  const start = screen.getAllByRole("link", { name: "시작하기" })[0];
  // 5판(2026-10-13): 결과까지 가입 0번 — 「시작하기」는 질문 흐름으로 간다. 7판(2026-11-30): 그 앞에 입장 선택이 있고, 창업자를 고르면 첫 질문이다
  expect(start.getAttribute("href")).toBe("#/role");
  // 브라우저가 하는 일: 해시를 바꾸고 hashchange 를 낸다
  act(() => { window.location.hash = "#/role"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  expect(await screen.findByRole("heading", { level: 1, name: "어떤 입장에서 오셨나요?" })).toBeTruthy();
  fireEvent.click(screen.getByRole("radio", { name: /창업자예요/ }));
  expect(window.location.hash).toBe("#/start");
  // 2026-12-22: 창업자의 첫 질문은 분야다(홈 #/home 의 첫 질문은 그대로 「어떤 준비를 하고 계세요?」)
  expect(await screen.findByRole("heading", { level: 1, name: "어떤 분야로 창업하세요?" })).toBeTruthy();
  expect(screen.queryByRole("heading", LANDING)).toBeNull();
  act(() => { window.location.hash = "#signup"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  expect(await screen.findByRole("heading", HOME)).toBeTruthy();
  expect(await screen.findByRole("heading", { name: "회원가입" })).toBeTruthy();
  expect(screen.queryByRole("heading", LANDING)).toBeNull();
  act(() => { window.location.hash = "#login"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  expect(await screen.findByRole("heading", { name: "로그인" })).toBeTruthy();
  // 「← PlaceOS 소개」 는 해시를 비워 랜딩으로 돌린다
  expect(screen.getByRole("link", { name: /PlaceOS 소개/ }).getAttribute("href")).toBe("#");
  act(() => { window.location.hash = ""; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  expect(await screen.findByRole("heading", LANDING)).toBeTruthy();
});

it("로그아웃·세션 만료 직후 #account 해시가 남아 있으면 소개가 아니라 로그인 화면이다", () => {
  window.location.hash = "#account";
  render(<App />);
  expect(screen.getByRole("heading", HOME)).toBeTruthy();
  expect(screen.queryByRole("heading", LANDING)).toBeNull();
});

it("랜딩의 같은 쪽 앵커(#how)는 랜딩에 머문다", () => {
  window.location.hash = "#how";
  render(<App />);
  expect(screen.getByRole("heading", LANDING)).toBeTruthy();
});

describe("로그인해도 첫 화면은 랜딩(2026-12-11 사용자 지시 — 구글 · 네이버 · 카카오)", () => {
  it("로그인한 사람이 해시 없이 오면 랜딩이다 — 「내 정보」 · 「이어서 하기」(흐름 홈) · 계정 API 를 부르지 않고 주소도 되감지 않는다", async () => {
    installFetchStub([]);
    saveToken("user-a");
    window.location.hash = "";
    render(<App />);
    expectSignedInLanding("#/home");
    expect(screen.getByRole("heading", { name: /세 가지 질문|네 가지 질문/ })).toBeTruthy();   // PPPP 질문(#how)도 그대로
    await new Promise((r) => setTimeout(r, 30));
    expect(window.location.hash).toBe("");
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
    expect(screen.queryByRole("heading", FLOW_FIRST_QUESTION)).toBeNull();
  });

  it("역할이 건물주면 「이어서 하기」는 건물주 첫 탭(#/owner)이다 — 7판 R0 의 「건물주 첫 화면」은 이 버튼이 맡는다", async () => {
    vi.mocked(getBusinessWorkspace).mockResolvedValue({ status: "unset" });
    installFetchStub([]);
    window.localStorage.setItem(ROLE_KEY, "owner");
    try {
      saveToken("owner-a");
      window.location.hash = "";
      render(<App />);
      expectSignedInLanding("#/owner");
      act(() => { window.location.hash = "#/owner"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
      expect(await screen.findByRole("link", { name: "Page" })).toBeTruthy();   // 건물주 탭
    } finally { window.localStorage.removeItem(ROLE_KEY); }
  });

  it("로그인했어도 랜딩 앵커(#how · #owners)는 랜딩에 머문다 — 지도 작업 화면으로 튕기지 않는다", () => {
    installFetchStub([]);
    saveToken("user-a");
    for (const hash of ["#how", "#owners"]) {
      window.location.hash = hash;
      const view = render(<App />);
      expectSignedInLanding();
      expect(screen.queryByRole("navigation", { name: "주요 화면" })).toBeNull();
      view.unmount();
    }
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
  });

  it("구글 로그인(로그인 화면 #login)을 마치면 랜딩이다 — 지도 작업 화면이 아니다", async () => {
    installFetchStub([{ match: /\/auth\/providers$/, body: { google_client_id: "test-client", naver_enabled: true, kakao_enabled: true } }]);
    window.location.hash = "#login";
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "구글로 계속하기(시험)" }));
    expect(await screen.findByRole("heading", LANDING)).toBeTruthy();
    expectSignedInLanding();
    expect(loadToken()).toBe("google-user");
    expect(window.location.hash).toBe("");
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
    expect(screen.queryByRole("navigation", { name: "주요 화면" })).toBeNull();
  });

  it("「내 정보」는 흐름의 내 정보(#/me)를 열고, 빈 주소로 돌아오면 랜딩 · 로그아웃하면 같은 랜딩의 로그인 전 모습이다", async () => {
    vi.mocked(getBusinessWorkspace).mockResolvedValue({ status: "unset" });
    installFetchStub([]);
    saveToken("user-a");
    window.location.hash = "";
    render(<App />);
    act(() => { window.location.hash = "#/me"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(await screen.findByRole("heading", { level: 1, name: "내 정보" })).toBeTruthy();
    act(() => { window.location.hash = ""; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    expect(await screen.findByRole("heading", LANDING)).toBeTruthy();
    expectSignedInLanding();
    act(clearToken);
    // 로그아웃하면 같은 랜딩의 로그인 전 모습 — 「로그인」 · 「이미 계정이 있어요」가 돌아온다
    expect(screen.getByRole("link", { name: "로그인" }).getAttribute("href")).toBe("#login");
    expect(screen.getByRole("link", { name: "이미 계정이 있어요" }).getAttribute("href")).toBe("#login");
    expect(screen.queryByRole("link", { name: "내 정보" })).toBeNull();
  });
});

it("지도 탐색에서 개인 정보 로드가 실패하면 빈 작업 공간으로 진행하지 않는다", async () => {
  // 5판: 흐름(홈)은 계정 값 없이도 선다 — 「내 사업」을 서버에서 받아야 서는 것은 지도 탐색(#/explore)이다
  vi.mocked(getBusinessWorkspace).mockRejectedValue(new Error("offline"));
  saveToken("user-a");
  window.location.hash = "#/explore";
  render(<App />);
  expect(await screen.findByText("내 사업 정보를 불러오지 못했습니다.")).toBeTruthy();
  expect(screen.queryByRole("navigation", { name: "주요 화면" })).toBeNull();
});
