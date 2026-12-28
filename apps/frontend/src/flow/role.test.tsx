/**
 * 역할 선택 · 건물주 세 탭 · 받은 Proposal · 계약한 자리 Plan (2026-11-30 · 화면설계서 7판). 값은 합성이다.
 * 지키는 것: 주소 · 선택하면 바로 이동 · 역할 기억 · 건물주에게 문서가 보이고 읽음 표시가 가는 길 · 계약 전엔 Plan 이 없다 · 나만 보는 값이 문서에 없다.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installFetchStub } from "@/test/fetchStub";
import { loadRole, ROLE_KEY } from "@/lib/role";
import { FlowContext, type FlowCtx } from "./context";
import { FlowData, FlowDataContext } from "./data";
import { parseRoute } from "./route";
import { OwnerPlan, OwnerPlans, OwnerProposals } from "./screens/OwnerDocs";
import { OwnerHome, OwnerNew } from "./screens/Owner";
import { Inbox, InquiryThread } from "./screens/Inbox";
import { OwnerTabs } from "./screens/OwnerTabs";
import { RoleGate } from "./screens/Role";
import { emptyFlow } from "./state";

function renderFlow(ui: ReactNode, over: Partial<FlowCtx> = {}) {
  const ctx: FlowCtx = {
    state: emptyFlow(), update: vi.fn(), token: null, requireLogin: vi.fn(), toast: vi.fn(), openAccount: vi.fn(), openLogin: vi.fn(), ...over,
  };
  render(<FlowContext.Provider value={ctx}><FlowDataContext.Provider value={new FlowData()}>{ui}</FlowDataContext.Provider></FlowContext.Provider>);
  return ctx;
}

const row = (over: Record<string, unknown>) => ({
  id: "I1", role: "owner", kind: "question", kind_label: "문의", status: "open", initiated_by: "founder", listing_id: "L1", listing_title: "합성빌딩 2층",
  confirmed_slot: null, outcome: "", last_message: "입점 희망서를 전해요", updated_at: "2026-11-30T00:00:00+00:00", documents: { proposal: null, plan: null }, ...over,
});
const inbox = (as_owner: unknown[]) => ({ match: /\/api\/v1\/direct\/inbox/, body: { as_owner, as_founder: [], notice: "PlaceOS는 부동산 중개를 하지 않으며 수수료를 받지 않습니다." } });
const doc = (kind: "proposal" | "plan", over: Record<string, unknown> = {}) => ({
  kind, kind_label: kind === "plan" ? "인테리어·시설 사전 안내서(Plan)" : "입점 희망서(Proposal)", title: kind === "plan" ? "인테리어·시설 사전 안내서" : "입점 희망서",
  sections: [{ title: "① 자리", sub: "어느 공실인가", rows: [{ label: "건물·주소", value: "합성빌딩 · 합성로 1" }, { label: "층·호실", value: "2층" }] }],
  seen: false, seen_at: null, updated_at: "2026-11-30T00:00:00+00:00", ...over,
});

beforeEach(() => { window.localStorage.clear(); window.location.hash = "#/role"; });
afterEach(cleanup);

describe("역할 선택 — 주소 · 이동 · 기억", () => {
  it("새 주소 셋(#/role · #/owner/proposals · #/owner/plans) · 한 건 주소(#/owner/plan/:id)를 안다", () => {
    expect(parseRoute("#/role")?.name).toBe("role");
    expect(parseRoute("#/owner/proposals")?.name).toBe("owner-proposals");
    expect(parseRoute("#/owner/plans")?.name).toBe("owner-plans");
    expect(parseRoute("#/owner/plan/i%201")).toMatchObject({ name: "owner-plan", param: "i 1" });
    expect(parseRoute("#/owner/new?step=3")?.name).toBe("owner-new");           // 단계 쿼리는 같은 화면이다
  });

  it("건물주를 누르면 바로 #/owner 로 가고 역할을 기억한다", () => {
    renderFlow(<RoleGate />);
    expect(screen.getByRole("heading", { level: 1, name: "어떤 입장에서 오셨나요?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: /건물주예요/ }));
    expect(window.location.hash).toBe("#/owner");
    expect(loadRole()).toBe("owner");
  });

  it("창업자를 누르면 #/start(첫 질문)로 가고, 역할 칸이 망가져 있으면 없는 것으로 본다", () => {
    renderFlow(<RoleGate />);
    fireEvent.click(screen.getByRole("radio", { name: /창업자예요/ }));
    expect(window.location.hash).toBe("#/start");
    expect(loadRole()).toBe("founder");
    window.localStorage.setItem(ROLE_KEY, "admin");
    expect(loadRole()).toBeNull();
  });

  it("건물주 탭은 Page · Proposal 이고(2026-12-01 Plan 탭은 화면에서 숨김 — lib/screenFlags) 지금 탭을 읽어 주며 역할 바꾸기가 있다", () => {
    render(<>{OwnerTabs({ current: "proposal" })}</>);
    const nav = screen.getByRole("navigation", { name: "건물주 화면" });
    expect([...nav.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Page", "#/owner"], ["Proposal", "#/owner/proposals"],
    ]);
    expect(screen.getByRole("link", { name: "Proposal" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "역할 바꾸기" }).getAttribute("href")).toBe("#/role");
  });
});

describe("건물주 첫 화면 — 로그인 전(2026-12-26 서비스 보고서 개선 7)", () => {
  const listed = (n: number) => ({ match: /\/api\/v1\/direct\/listings$/, body: { items: [], n, notice: "" } });
  const steps = (api: ReturnType<typeof installFetchStub>) => api.matching(/\/metrics\/step$/).map((c) => (c.body as { step: string }).step);

  it("받게 될 희망서의 예시와 지금 올라온 매물 수를 먼저 보이고, 0건이면 0건이라고 적는다 — 로그인은 누를 때만", async () => {
    const api = installFetchStub([listed(0)]);
    window.location.hash = "#/owner";
    const ctx = renderFlow(<OwnerHome />);
    const sample = screen.getByRole("region", { name: "입점 희망서 예시" });
    expect(sample.textContent).toContain("예시");
    expect([...sample.querySelectorAll("dl > div")].map((el) => el.textContent)).toEqual([
      "희망 자리1층, 10평", "하려는 가게카페·디저트, 커피·음료", "찾는 조건1층, 10~20평, 월 500만원까지", "입주 희망계약하고 한 달 안"]);
    expect(await screen.findByText("지금 올라온 건물주 매물 0건.")).toBeTruthy();
    expect(document.querySelector(".ow-now")!.textContent).toBe("지금 올라온 건물주 매물 0건. 서울 81개 상권에서 첫 매물을 기다려요. 올리는 것은 무료예요.");
    expect(screen.getByText(/며칠만 빌려주는 하루 금액도/)).toBeTruthy();
    expect(screen.getByText(/소유자 확인\(등기부등본 고유번호·소유자 이름\)을 거친 매물만/)).toBeTruthy();
    expect(steps(api)).toEqual(["owner-home"]);
    fireEvent.click(screen.getByRole("button", { name: "로그인하고 빈 층 올리기" }));
    expect(ctx.openLogin).toHaveBeenCalledTimes(1);
    expect(steps(api)).toEqual(["owner-home", "owner-login"]);
    expect(api.count(/direct\/me\//)).toBe(0);
  });

  it("매물이 있으면 그 수만 적고, 수를 못 받으면 지어내지 않는다", async () => {
    installFetchStub([listed(3)]);
    renderFlow(<OwnerHome />);
    expect(await screen.findByText("지금 올라온 건물주 매물 3건.")).toBeTruthy();
    expect(document.querySelector(".ow-now")!.textContent).toBe("지금 올라온 건물주 매물 3건. 올리는 것은 무료예요.");
    cleanup();
    const api = installFetchStub([{ match: /\/api\/v1\/direct\/listings$/, status: 503, body: { detail: "준비 중" } }]);
    renderFlow(<OwnerHome />);
    await waitFor(() => expect(api.count(/direct\/listings$/)).toBe(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(document.querySelector(".ow-now")!.textContent).toBe("올리는 것은 무료예요.");
  });

  it("건네받은 한 장의 QR 로 들어오면 한 번만 세고 주소에서 표시를 뗀다 — 로그인한 사람도 센다", async () => {
    const api = installFetchStub([listed(0), { match: /\/api\/v1\/direct\/me\/listings/, body: { notice: "", items: [] } }]);
    window.location.hash = "#/owner?from=sheet";
    renderFlow(<OwnerHome />);
    await waitFor(() => expect(window.location.hash).toBe("#/owner"));
    expect(steps(api).filter((s) => s === "owner-sheet")).toHaveLength(1);
    cleanup();
    renderFlow(<OwnerHome />);          // 새로고침 — 주소에 표시가 없다
    expect(steps(api).filter((s) => s === "owner-sheet")).toHaveLength(1);
    cleanup();
    window.location.hash = "#/owner?from=sheet";
    renderFlow(<OwnerHome />, { token: "t" });
    await waitFor(() => expect(steps(api).filter((s) => s === "owner-sheet")).toHaveLength(2));
    expect(steps(api).filter((s) => s === "owner-home")).toHaveLength(2);      // 로그인한 화면은 「로그인 전 첫 화면」이 아니다
  });
});

describe("건물주 Proposal — 내 건물로 온 것", () => {
  it("로그인 전에는 로그인 안내를 보이고 목록을 부르지 않는다", () => {
    const api = installFetchStub([]);
    renderFlow(<OwnerProposals />);
    expect(screen.getByRole("heading", { level: 1, name: "받은 Proposal 을 보려면 로그인해요" })).toBeTruthy();
    expect(api.count(/direct\/inbox/)).toBe(0);
  });

  it("건물(매물)로 묶어 Proposal 도착 · 안 읽음을 보이고, 칩으로 도착한 것만 거른다", async () => {
    installFetchStub([inbox([
      row({ id: "I1", documents: { proposal: { seen: false, updated_at: "x" }, plan: null } }),
      row({ id: "I2", listing_id: "L2", listing_title: "예시상가 1층", last_message: "주차가 되나요?" }),
    ])]);
    renderFlow(<OwnerProposals />, { token: "t" });
    expect(await screen.findByText("Proposal 도착 · 안 읽음")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "합성빌딩 2층" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "예시상가 1층" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Proposal 도착" }));
    expect(screen.queryByRole("heading", { name: "예시상가 1층" })).toBeNull();
    // 상권 희망서(기존 화면)로 가는 길이 남아 있다
    expect(screen.getByRole("button", { name: /내 상권을 희망한 창업자의 입점 희망서/ })).toBeTruthy();
  });
});

describe("건물주 Plan — 계약한 자리", () => {
  it("계약했다고 표시한 대화만 모이고, 안 올렸으면 그렇게 말한다", async () => {
    installFetchStub([inbox([
      row({ id: "I1", outcome: "contracted", status: "closed", documents: { proposal: null, plan: { seen: false, updated_at: "x" } } }),
      row({ id: "I2", listing_id: "L2", listing_title: "예시상가 1층", outcome: "contracted", status: "closed" }),
      row({ id: "I3", listing_id: "L3", listing_title: "아직 협의중 3층" }),
    ])]);
    renderFlow(<OwnerPlans />, { token: "t" });
    expect(await screen.findByText("Plan 도착 · 안 읽음")).toBeTruthy();
    expect(screen.getByText("창업자가 아직 올리지 않았어요")).toBeTruthy();
    expect(screen.queryByText("아직 협의중 3층")).toBeNull();          // 계약 전 대화는 Plan 탭에 없다
  });

  it("계약한 자리가 없으면 문의함에서 계약 표시를 하라고 안내한다", async () => {
    installFetchStub([inbox([row({})])]);
    renderFlow(<OwnerPlans />, { token: "t" });
    expect(await screen.findByText("계약했다고 표시한 문의가 아직 없어요")).toBeTruthy();
  });

  it("한 건을 열면 문서를 보이고 「읽었어요」가 서버에 간다 — 공사 승인이 아니라고 밝힌다", async () => {
    const thread = { ...row({ outcome: "contracted", status: "closed" }), visit_slots: [], industry_key: "", messages: [], notice: "고지",
      document_bodies: { proposal: null, plan: doc("plan") } };
    const api = installFetchStub([
      { match: /\/api\/v1\/direct\/inquiries\/I1\/documents\/plan\/seen/, body: doc("plan", { seen: true }) },
      { match: /\/api\/v1\/direct\/inquiries\/I1$/, body: thread },
    ]);
    const ctx = renderFlow(<OwnerPlan id="I1" />, { token: "t" });
    expect(await screen.findByText("합성빌딩 · 합성로 1")).toBeTruthy();
    expect(screen.getByText(/공사에 대한 승인 · 동의가 아니에요/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "읽었어요" }));
    await waitFor(() => expect(api.count(/documents\/plan\/seen/)).toBe(1));
    await waitFor(() => expect(ctx.toast).toHaveBeenCalledWith("읽었다고 표시했어요"));
    expect(screen.queryByRole("button", { name: "읽었어요" })).toBeNull();
    expect(api.matching(/documents\/plan\/seen/)[0].method).toBe("POST");
  });

  it("계약한 대화가 아니면(주소로 직접 연 경우) 문서를 보이지 않는다", async () => {
    const thread = { ...row({}), visit_slots: [], industry_key: "", messages: [], notice: "고지", document_bodies: { proposal: null, plan: doc("plan") } };
    installFetchStub([{ match: /\/api\/v1\/direct\/inquiries\/I1$/, body: thread }]);
    renderFlow(<OwnerPlan id="I1" />, { token: "t" });
    expect(await screen.findByText("이 대화는 계약한 내 건물의 것이 아니에요")).toBeTruthy();
    expect(screen.queryByText("합성빌딩 · 합성로 1")).toBeNull();
  });
});

describe("건물주 Page — 내 건물 · 정보 적기 단계", () => {
  const listingRow = (over: Record<string, unknown>) => ({ id: "L1", title: "합성빌딩 2층", district_id: "garosugil", building_id: "B1", address: "서울 합성로 1",
    floor: 2, status: "published", status_label: "게시 중", missing: [], verification: null, promoted_until: null, ...over });

  it("올린 매물을 건물 단위로 묶고, 주 버튼은 건물 고르고 정보 적기(1단계)로 간다", async () => {
    installFetchStub([{ match: /\/api\/v1\/direct\/me\/listings/, body: { notice: "", items: [
      listingRow({}), listingRow({ id: "L2", title: "합성빌딩 3층", floor: 3, status_label: "확인 대기" }),
      listingRow({ id: "L3", title: "예시상가 1층", building_id: null, address: "서울 예시로 9" }),
    ] } }]);
    renderFlow(<OwnerHome />, { token: "t" });
    expect(await screen.findByRole("heading", { name: "서울 합성로 1" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "서울 예시로 9" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "서울 합성로 1 층별 매물" }).querySelectorAll("li").length).toBe(2);   // 같은 건물의 두 층이 한 묶음
    expect(screen.getByRole("link", { name: "Page" }).getAttribute("aria-current")).toBe("page");
    fireEvent.click(screen.getByRole("button", { name: "건물 고르고 정보 적기" }));
    expect(window.location.hash).toBe("#/owner/new?step=1");
  });

  it("다섯 질문으로 나뉘고 필수 칸이 비면 다음이 잠긴다 — 채우면 다음 단계로 가고 주소에 단계가 남는다", async () => {
    installFetchStub([
      { match: /\/api\/v1\/direct\/meta/, body: { use_types: ["근린생활시설"], deal_types: [{ key: "lease", label: "임대" }], relations: [{ key: "owner", label: "소유자 본인" }],
        ledger_uses: [], industries: [], report_reasons: [], long_vacancy_months: 6, notice: "",
        required: { address: "소재지", floor: "층", area_m2: "전용면적", use_type: "건물 용도", price: "월세", popup_price: "팝업 하루 금액" } } },
      { match: /\/api\/v1\/commercial-districts$/, body: [] },
    ]);
    window.location.hash = "#/owner/new?step=1";
    renderFlow(<OwnerNew />, { token: "t" });
    expect(screen.getByRole("heading", { level: 1, name: "어느 건물이에요?" })).toBeTruthy();
    expect(screen.getByRole("list", { name: "정보 적기 진행" }).querySelectorAll("li").length).toBe(5);
    const next = () => screen.getByRole("button", { name: "다음" }) as HTMLButtonElement;
    expect(next().disabled).toBe(true);
    fireEvent.change(screen.getByRole("textbox", { name: /소재지/ }), { target: { value: "서울 합성로 1" } });
    expect(next().disabled).toBe(false);
    fireEvent.click(next());
    expect(window.location.hash).toBe("#/owner/new?step=2");
    expect(await screen.findByRole("heading", { level: 1, name: "어느 층이에요?" })).toBeTruthy();
    expect(next().disabled).toBe(true);                        // 층 · 전용면적 · 용도
  });
});

describe("문의함 — 받은 문의 줄의 Plan 도착(2026-12-11 · Plan 을 화면에서 숨긴 동안)", () => {
  it("건물주가 받은 Plan 은 문의함 「받은 문의」 줄에 도착 · 읽음으로만 보이고, 보낸 문의 줄에는 없다", async () => {
    installFetchStub([{ match: /\/api\/v1\/direct\/inbox/, body: {
      as_owner: [
        row({ id: "I1", listing_title: "합성빌딩 2층", outcome: "contracted", documents: { proposal: null, plan: { seen: false, updated_at: "2026-12-10T00:00:00+00:00" } } }),
        row({ id: "I2", listing_title: "합성빌딩 3층", outcome: "contracted", documents: { proposal: null, plan: { seen: true, updated_at: "2026-12-09T00:00:00+00:00" } } }),
      ],
      as_founder: [row({ id: "F1", role: "founder", listing_title: "보낸 자리 1층", documents: { proposal: null, plan: { seen: false, updated_at: "2026-12-10T00:00:00+00:00" } } })],
      notice: "PlaceOS는 부동산 중개를 하지 않으며 수수료를 받지 않습니다.",
    } }]);
    renderFlow(<Inbox />, { token: "t" });
    expect(await screen.findByText("보낸 자리 1층")).toBeTruthy();
    expect(screen.queryByText(/Plan 도착/)).toBeNull();   // 창업자 쪽은 숨김 그대로
    fireEvent.click(screen.getByRole("tab", { name: "받은 문의(건물주)" }));
    expect(await screen.findByText("Plan 도착 · 안 읽음")).toBeTruthy();
    expect(screen.getByText("Plan 도착 · 읽음")).toBeTruthy();
    fireEvent.click(screen.getByText("합성빌딩 2층"));
    expect(window.location.hash).toBe("#/inquiry/I1");   // 내용은 그 대화에서 읽는다
  });
});

describe("문의 대화 — 창업자가 전한 문서", () => {
  const thread = (role: "owner" | "founder", bodies: Record<string, unknown>) => ({ ...row({ role }), visit_slots: [], industry_key: "", messages: [], notice: "고지",
    document_bodies: bodies });

  it("건물주에게는 Proposal 이 안 읽음으로 보이고 읽었어요가 서버에 간다", async () => {
    const api = installFetchStub([
      { match: /\/api\/v1\/direct\/inquiries\/I1\/documents\/proposal\/seen/, body: doc("proposal", { seen: true }) },
      { match: /\/api\/v1\/direct\/inquiries\/I1$/, body: (_m: unknown) => thread("owner", { proposal: doc("proposal"), plan: null }) },
    ]);
    renderFlow(<InquiryThread id="I1" />, { token: "t" });
    expect(await screen.findByRole("heading", { name: /창업자가 전한 입점 희망서\(Proposal\)/ })).toBeTruthy();
    expect(screen.getByText("합성빌딩 · 합성로 1")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Proposal" }).getAttribute("aria-current")).toBe("page");   // 건물주 탭 안에서 본다
    fireEvent.click(screen.getByRole("button", { name: "읽었어요" }));
    await waitFor(() => expect(api.count(/documents\/proposal\/seen/)).toBe(1));
  });

  it("Plan 을 화면에서 숨긴 동안에도(2026-12-11) 건물주는 받은 Plan 을 문의함 대화에서 읽고 「읽었어요」가 서버에 간다 — 공사 승인이 아니라고 밝힌다", async () => {
    const api = installFetchStub([
      { match: /\/api\/v1\/direct\/inquiries\/I1\/documents\/plan\/seen/, body: doc("plan", { seen: true }) },
      { match: /\/api\/v1\/direct\/inquiries\/I1$/, body: () => thread("owner", { proposal: null, plan: doc("plan") }) },
    ]);
    renderFlow(<InquiryThread id="I1" />, { token: "t" });
    expect(await screen.findByRole("heading", { name: /계약한 창업자의 Plan\(인테리어·시설 사전 안내서\)/ })).toBeTruthy();
    expect(screen.getByText("합성빌딩 · 합성로 1")).toBeTruthy();
    expect(screen.getByText(/공사 승인이 아니에요/)).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Plan" })).toBeNull();   // Plan 탭은 그대로 숨김 — 받은 Plan 은 문의함 대화에서만 본다
    fireEvent.click(screen.getByRole("button", { name: "읽었어요" }));
    await waitFor(() => expect(api.count(/documents\/plan\/seen/)).toBe(1));
  });

  it("Plan 을 화면에서 숨긴 동안 창업자 쪽 대화에는 Plan 문서 칸이 없다", async () => {
    installFetchStub([{ match: /\/api\/v1\/direct\/inquiries\/I1$/, body: () => thread("founder", { proposal: doc("proposal"), plan: doc("plan") }) }]);
    renderFlow(<InquiryThread id="I1" />, { token: "t" });
    expect(await screen.findByRole("heading", { name: /건물주에게 전한 입점 희망서\(Proposal\)/ })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /Plan/ })).toBeNull();
  });

  it("창업자에게는 올린 문서를 거두는 길이 있고 읽었어요는 없다", async () => {
    const api = installFetchStub([
      { match: /\/api\/v1\/direct\/inquiries\/I1\/documents\/proposal$/, body: undefined, status: 204 },
      { match: /\/api\/v1\/direct\/inquiries\/I1$/, body: () => thread("founder", { proposal: doc("proposal"), plan: null }) },
    ]);
    renderFlow(<InquiryThread id="I1" />, { token: "t" });
    expect(await screen.findByRole("heading", { name: /건물주에게 전한 입점 희망서\(Proposal\)/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "읽었어요" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "올린 문서 거두기" }));
    await waitFor(() => expect(api.matching(/documents\/proposal$/)[0]?.method).toBe("DELETE"));
  });
});
