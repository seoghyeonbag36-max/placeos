import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { getBusinessWorkspace } from "@/lib/api";
import {
  BROKERAGE_RULE_MESSAGE, PLAN_HIDDEN_MESSAGE, formatNoticeDate, NOTICE_HASH, noticeWordingProblem, sortedNotices, type Notice,
} from "@/lib/notices";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";
import { clearToken, saveToken } from "@/lib/session";
import { QNA_HASH } from "@/lib/qna";
import { installFetchStub } from "@/test/fetchStub";

vi.mock("@/lib/api", async (original) => ({
  ...await original<typeof import("@/lib/api")>(), getBusinessWorkspace: vi.fn(),
}));
afterEach(() => {
  window.location.hash = "";
  clearToken();
  vi.mocked(getBusinessWorkspace).mockReset();
});

const go = (hash: string) => act(() => { window.location.hash = hash; window.dispatchEvent(new HashChangeEvent("hashchange")); });
const barLinks = () => within(screen.getByRole("navigation", { name: "이용 안내 및 계정" })).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);

/** 서버(GET /api/v1/notices)가 주는 모양 — 고정이 먼저, 그다음 최근 순 */
const ITEMS: Notice[] = [
  { id: "pilot-terms", date: "2026-12-11", tag: "안내", pinned: true, title: "시범 운영 중입니다 — 결제 없이 쓰고, 수수료를 받지 않습니다", body: ["첫 문단", "둘째 문단"] },
  { id: "check-1212", date: "2026-12-12", tag: "점검", pinned: false, title: "12일 밤 점검 안내", body: ["점검 문단"] },
  { id: "notice-open", date: "2026-12-11", tag: "안내", pinned: false, title: "공지사항을 엽니다", body: ["여는 문단"] },
];
const NOTICES_ROUTE = /\/api\/v1\/notices$/;

describe("공지사항(2026-12-11 「고객센터란 옆에 공지사항란 설정」 → 「관리자, 운영자만 작성」)", () => {
  it("랜딩 머리에서 「고객센터」 바로 옆이 「공지사항」이고, 누르면 서버 목록(고정 → 최근 순)이 열린다 · 공개 화면에는 쓰는 길이 없다", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const api = installFetchStub([{ match: NOTICES_ROUTE, body: { items: ITEMS, source: "db" } }]);
    render(<App />);
    // 같은 날 「맨 처음화면 공지사항란 옆에 Q&A 게시판」 — 공지사항 바로 다음이 Q&A
    expect(barLinks().slice(0, 4)).toEqual([["고객센터", "#help"], ["공지사항", NOTICE_HASH], ["Q&A", QNA_HASH], ["로그인", "#login"]]);
    // 꼬리말도 「자주 묻는 것 · 고객센터」 바로 옆(그다음이 Q&A 게시판)
    const foot = screen.getByRole("contentinfo");
    const footNames = within(foot).getAllByRole("link").map((a) => a.textContent);
    expect(footNames[footNames.indexOf("자주 묻는 것 · 고객센터") + 1]).toBe("공지사항");
    expect(footNames[footNames.indexOf("자주 묻는 것 · 고객센터") + 2]).toBe("Q&A 게시판");

    go(NOTICE_HASH);
    expect(await screen.findByRole("heading", { level: 1, name: "공지사항" })).toBeTruthy();
    const list = await screen.findByRole("list", { name: "공지 목록" });
    const items = within(list).getAllByRole("listitem");
    const sorted = sortedNotices(ITEMS);
    expect(items.map((li) => li.querySelector(".lp-notice-title")?.textContent)).toEqual(sorted.map((n) => n.title));
    expect(items.map((li) => li.querySelector("time")?.textContent)).toEqual(sorted.map((n) => formatNoticeDate(n.date)));
    // 고정 공지는 맨 위에 「고정」 표시 · 펼쳐 두는 것은 가장 최근 공지 하나
    expect(within(items[0]).getByText("고정")).toBeTruthy();
    expect(items.map((li) => li.querySelector("details")!.open)).toEqual([false, true, false]);
    expect(within(items[0]).getByText("둘째 문단")).toBeTruthy();
    // 읽기만 — 쓰기 칸 · 수정 · 삭제가 없고, 부른 것은 공개 목록 GET 한 번(관리자 토큰 · 계정 토큰 없이)
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByRole("button", { name: /공지 올리기|수정|삭제/ })).toBeNull();
    const calls = api.matching(NOTICES_ROUTE);
    expect(calls.map((c) => c.method)).toEqual(["GET"]);
    expect(calls[0].headers).toEqual({});
    expect(api.matching(/\/admin\//)).toHaveLength(0);
    // 돌아가는 길 — 고객센터 · 처음으로
    for (const a of screen.getAllByRole("link", { name: "고객센터" })) expect(a.getAttribute("href")).toBe("#help");
    expect(screen.getByRole("link", { name: "처음으로" }).getAttribute("href")).toBe("#");
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
  });

  it("로그인했어도 머리 순서는 고객센터 · 공지사항 · Q&A · 내 정보이고, 공지 목록에 계정 토큰을 싣지 않으며 계정 API 를 부르지 않는다 · 고객센터와 서로 오간다", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    const api = installFetchStub([{ match: NOTICES_ROUTE, body: { items: ITEMS, source: "db" } }]);
    saveToken("tok");
    render(<App />);
    expect(barLinks().slice(0, 4)).toEqual([["고객센터", "#help"], ["공지사항", NOTICE_HASH], ["Q&A", QNA_HASH], ["내 정보", "#/me"]]);
    go(NOTICE_HASH);
    expect(await screen.findByRole("heading", { level: 1, name: "공지사항" })).toBeTruthy();
    await screen.findByRole("list", { name: "공지 목록" });
    expect(api.matching(NOTICES_ROUTE)[0].headers.Authorization).toBeUndefined();
    go("#help");
    expect(await screen.findByRole("heading", { level: 1, name: "고객센터" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "공지사항" }).getAttribute("href")).toBe(NOTICE_HASH);
    go(NOTICE_HASH);
    expect(await screen.findByRole("heading", { level: 1, name: "공지사항" })).toBeTruthy();
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
  });

  it("불러오는 동안 「불러오는 중」 · 못 불러오면 알리고 「다시 불러오기」로 다시 부른다", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    let n = 0;
    const api = installFetchStub([{ match: NOTICES_ROUTE, status: () => (n++ === 0 ? 500 : 200), body: { items: ITEMS, source: "seed" } }]);
    window.location.hash = NOTICE_HASH;
    render(<App />);
    expect(screen.getByRole("status").textContent).toContain("불러오는 중");
    expect((await screen.findByRole("alert")).textContent).toContain("공지를 불러오지 못했습니다");
    expect(screen.queryByRole("list", { name: "공지 목록" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "다시 불러오기" }));
    // 공지 표가 아직 없는 DB(source "seed")여도 읽는 사람에게는 같은 목록이다
    expect(within(await screen.findByRole("list", { name: "공지 목록" })).getAllByRole("listitem")).toHaveLength(ITEMS.length);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(api.count(NOTICES_ROUTE)).toBe(2);
  });

  it("공지가 하나도 없으면 「아직 올라온 공지가 없습니다」", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    installFetchStub([{ match: NOTICES_ROUTE, body: { items: [], source: "db" } }]);
    window.location.hash = NOTICE_HASH;
    render(<App />);
    expect(await screen.findByText("아직 올라온 공지가 없습니다.")).toBeTruthy();
    expect(screen.queryByRole("list", { name: "공지 목록" })).toBeNull();
  });
});

describe("공지 목록 규칙(lib/notices)", () => {
  const mk = (id: string, date: string, pinned = false): Notice => ({ id, date, tag: "안내", title: id, body: [id], pinned });

  it("고정이 먼저, 그다음 최근 순 · 같은 날이면 받은 순서 · 날짜는 점으로", () => {
    expect(sortedNotices([mk("a", "2026-12-01"), mk("b", "2026-12-11"), mk("p", "2026-11-01", true), mk("c", "2026-12-11")]).map((n) => n.id))
      .toEqual(["p", "b", "c", "a"]);
    expect(formatNoticeDate("2026-12-11")).toBe("2026.12.11");
  });

  it("「중개」는 부정문으로만 — 문장마다 본다(서버 services/notices 와 같은 규칙 · 직거래 연결 규칙)", () => {
    expect(noticeWordingProblem("PlaceOS 는 부동산 중개를 하지 않으며 중개보수 · 성사 수수료를 받지 않습니다.")).toBeNull();
    expect(noticeWordingProblem("PlaceOS 는 중개 서비스가 아닙니다.")).toBeNull();
    expect(noticeWordingProblem("제휴 중개사가 계약을 돕습니다.")).toBe(BROKERAGE_RULE_MESSAGE);
    // 앞 문장의 부정문이 다음 문장의 「중개」를 덮지 않는다
    expect(noticeWordingProblem("중개를 하지 않습니다. 중개 수수료는 정액입니다.")).toBe(BROKERAGE_RULE_MESSAGE);
    expect(noticeWordingProblem("중개를 하지 않습니다\n중개 상담을 엽니다")).toBe(BROKERAGE_RULE_MESSAGE);
    // 칸 여럿 — 제목이 괜찮아도 본문을 본다
    expect(noticeWordingProblem("점검 안내", "중개 문의를 받습니다")).toBe(BROKERAGE_RULE_MESSAGE);
    expect(noticeWordingProblem("점검 안내", "12일 밤 점검이 있습니다.")).toBeNull();
  });

  it("Plan 을 화면에서 숨긴 동안 공지에 Plan 을 쓰지 않는다(2026-12-01 결정) · PlaceOS 는 걸리지 않는다", () => {
    expect(noticeWordingProblem("PlaceOS 공지")).toBeNull();
    for (const text of ["Plan 화면이 열렸습니다", "plan 을 써 보세요", "새 플랜 안내"]) {
      expect(noticeWordingProblem(text)).toBe(PLAN_ON_SCREEN ? null : PLAN_HIDDEN_MESSAGE);
    }
  });
});
