import { act, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { getBusinessWorkspace } from "@/lib/api";
import { formatNoticeDate, NOTICE_HASH, NOTICES, sortedNotices, type Notice } from "@/lib/notices";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";
import { clearToken, saveToken } from "@/lib/session";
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

describe("공지사항(2026-12-11 사용자 지시 「고객센터란 옆에 공지사항란 설정」)", () => {
  it("랜딩 머리에서 「고객센터」 바로 옆이 「공지사항」이고, 누르면 고정 공지 → 최근 순 목록이 열린다", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    installFetchStub([]);
    render(<App />);
    expect(barLinks().slice(0, 3)).toEqual([["고객센터", "#help"], ["공지사항", NOTICE_HASH], ["로그인", "#login"]]);
    // 꼬리말도 「자주 묻는 것 · 고객센터」 바로 옆
    const foot = screen.getByRole("contentinfo");
    const footNames = within(foot).getAllByRole("link").map((a) => a.textContent);
    expect(footNames[footNames.indexOf("자주 묻는 것 · 고객센터") + 1]).toBe("공지사항");

    go(NOTICE_HASH);
    expect(await screen.findByRole("heading", { level: 1, name: "공지사항" })).toBeTruthy();
    const items = within(screen.getByRole("list", { name: "공지 목록" })).getAllByRole("listitem");
    const sorted = sortedNotices();
    expect(items).toHaveLength(NOTICES.length);
    expect(items.map((li) => li.querySelector(".lp-notice-title")?.textContent)).toEqual(sorted.map((n) => n.title));
    expect(items.map((li) => li.querySelector("time")?.textContent)).toEqual(sorted.map((n) => formatNoticeDate(n.date)));
    // 고정 공지는 맨 위에 「고정」 표시 · 펼쳐 두는 것은 가장 최근 공지 하나
    expect(within(items[0]).getByText("고정")).toBeTruthy();
    const openId = sorted.find((n) => !n.pinned)!.id;
    expect(items.map((li) => li.querySelector("details")!.open)).toEqual(sorted.map((n) => n.id === openId));
    // 돌아가는 길 — 고객센터 · 처음으로
    for (const a of screen.getAllByRole("link", { name: "고객센터" })) expect(a.getAttribute("href")).toBe("#help");
    expect(screen.getByRole("link", { name: "처음으로" }).getAttribute("href")).toBe("#");
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
  });

  it("로그인했어도 머리 순서는 고객센터 · 공지사항 · 내 정보이고, 공지 화면은 같으며 계정 API 를 부르지 않는다 · 고객센터와 서로 오간다", async () => {
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    installFetchStub([]);
    saveToken("tok");
    render(<App />);
    expect(barLinks().slice(0, 3)).toEqual([["고객센터", "#help"], ["공지사항", NOTICE_HASH], ["내 정보", "#/me"]]);
    go(NOTICE_HASH);
    expect(await screen.findByRole("heading", { level: 1, name: "공지사항" })).toBeTruthy();
    go("#help");
    expect(await screen.findByRole("heading", { level: 1, name: "고객센터" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "공지사항" }).getAttribute("href")).toBe(NOTICE_HASH);
    go(NOTICE_HASH);
    expect(await screen.findByRole("heading", { level: 1, name: "공지사항" })).toBeTruthy();
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
  });
});

describe("공지 목록 규칙(lib/notices)", () => {
  const mk = (id: string, date: string, pinned = false): Notice => ({ id, date, tag: "안내", title: id, body: [id], pinned });

  it("고정이 먼저, 그다음 최근 순 · 같은 날이면 적은 순서 · 날짜는 점으로", () => {
    expect(sortedNotices([mk("a", "2026-12-01"), mk("b", "2026-12-11"), mk("p", "2026-11-01", true), mk("c", "2026-12-11")]).map((n) => n.id))
      .toEqual(["p", "b", "c", "a"]);
    expect(formatNoticeDate("2026-12-11")).toBe("2026.12.11");
  });

  it("공지마다 id 가 겹치지 않고, 올린 날 · 제목 · 본문이 있다", () => {
    const ids = NOTICES.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const n of NOTICES) {
      expect(n.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(n.title.trim()).not.toBe("");
      expect(n.body.length).toBeGreaterThan(0);
    }
  });

  it("「중개」는 부정문으로만(직거래 연결 규칙) · Plan 을 화면에서 숨긴 동안 공지에 Plan 이 없다(2026-12-01 결정)", () => {
    for (const n of NOTICES) {
      for (const text of [n.title, ...n.body]) {
        if (text.includes("중개")) expect(text).toMatch(/중개를 하지 않/);
        if (!PLAN_ON_SCREEN) expect(text).not.toMatch(/\bPlan\b|플랜/);
      }
    }
  });
});
