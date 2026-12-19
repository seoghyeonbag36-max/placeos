import { act, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import App from "@/App";
import { getBusinessWorkspace } from "@/lib/api";
import { QNA_HASH, QNA_NEW_HASH } from "@/lib/qna";
import { installFetchStub } from "@/test/fetchStub";

vi.mock("@/lib/api", async (original) => ({
  ...await original<typeof import("@/lib/api")>(), getBusinessWorkspace: vi.fn(),
}));
afterEach(() => { window.location.hash = ""; });

it("랜딩은 FAQ 대신 고객센터로 연결하고 돌아올 수 있다", async () => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  installFetchStub([]);
  render(<App />);
  expect(screen.queryByText("비용이 드나요?")).toBeNull();
  expect(screen.getByRole("link", { name: "고객센터" }).getAttribute("href")).toBe("#help");
  // 2026-11-19 사용자 결정(랜딩 점검 #3): 이용 순서는 접지 않고 펼쳐 둔다 — 「…보기」 토글이 아니라 펼친 목록이다(10-17 간소화의 접힘을 되돌림)
  // 2026-12-14 점검 #8: 제목을 되풀이하던 라벨 「주요 이용 순서」를 뺐다 — 목록의 이름은 절 제목이 준다
  // 2026-12-19 시안 그대로: 이용 순서는 「06 이용 방법」의 네 단계다(절 제목 「네 단계면 입점 검토가 끝납니다」) — 여전히 펼친 목록이다
  const steps = screen.getByRole("list", { name: /네 단계면\s*입점 검토가\s*끝납니다/ });
  expect(steps.closest("details")).toBeNull();
  expect(within(steps).getAllByRole("listitem")).toHaveLength(4);
  act(() => { window.location.hash = "#help"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  expect(await screen.findByRole("heading", { name: "고객센터" })).toBeTruthy();
  expect(screen.getByText("비용이 드나요?").closest("details")?.open).toBe(false);
  // 2026-12-11 사용자 지시 「이메일로 문의하기 말고 Q&A 게시판에 문의하기로」 — 문의는 게시판으로, 메일 단추는 없다
  expect(screen.getByRole("link", { name: "Q&A 게시판에 문의하기" }).getAttribute("href")).toBe(QNA_NEW_HASH);
  expect(screen.getByRole("link", { name: "다른 질문과 답변 보기" }).getAttribute("href")).toBe(QNA_HASH);
  expect(screen.queryByRole("link", { name: "이메일로 문의하기" })).toBeNull();
  expect(document.querySelector('main a[href^="mailto:"]')).toBeNull();
  // 머리에서도 공지사항 옆에 Q&A
  const top = within(screen.getByRole("navigation", { name: "이용 안내" })).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")]);
  expect(top).toEqual([["공지사항", "#notice"], ["Q&A", QNA_HASH], ["처음으로", "#"]]);
  expect(getBusinessWorkspace).not.toHaveBeenCalled();
  act(() => { window.location.hash = ""; window.dispatchEvent(new HashChangeEvent("hashchange")); });
  expect(await screen.findByRole("heading", { level: 1, name: /좋은 자리는\s*숫자로\s*먼저\s*보입니다/ })).toBeTruthy();
});
