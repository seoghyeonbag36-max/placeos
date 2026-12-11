import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminCoverage from "./AdminCoverage";
import AdminNotices from "./AdminNotices";
import { BROKERAGE_RULE_MESSAGE, PLAN_HIDDEN_MESSAGE, type Notice } from "@/lib/notices";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";
import { installFetchStub, type Route } from "@/test/fetchStub";

/** 2026-12-11 사용자 지시 「공지사항은 홈페이지 관리자, 운영자만 작성 가능하게끔」 — 쓰기 · 고치기 · 지우기는 #admin 의 이 칸에서만,
 *  관리자 토큰(X-Admin-Token)을 싣고 /admin/notices 로 간다. 서버 쪽 막음(403 · 405)은 apps/backend/tests/test_notices.py 가 본다. */

const ITEMS: Notice[] = [
  { id: "pilot-terms", date: "2026-12-11", tag: "안내", pinned: true, title: "시범 운영 중입니다", body: ["첫 문단", "둘째 문단"] },
  { id: "notice-open", date: "2026-12-11", tag: "안내", pinned: false, title: "공지사항을 엽니다", body: ["여는 문단"] },
];
const LIST = /\/api\/v1\/notices$/;
const ADMIN = /\/api\/v1\/admin\/notices(\/[^/?]+)?$/;
const REQ = { token: "op-token", seq: 1 };

function stub(extra: Route[] = [], source: "db" | "seed" = "db") {
  return installFetchStub([...extra, { match: LIST, body: { items: ITEMS, source } }]);
}
const form = () => screen.getByRole("form", { name: /새 공지 쓰기|공지 고치기/ });
const fill = (title: string, body: string) => {
  fireEvent.change(within(form()).getByLabelText(/^제목/), { target: { value: title } });
  fireEvent.change(within(form()).getByLabelText(/^본문/), { target: { value: body } });
};

describe("관리자 콘솔 공지사항 칸(AdminNotices)", () => {
  it("토큰 전에는 쓰는 칸이 없고 아무것도 부르지 않는다", () => {
    const api = stub();
    render(<AdminNotices request={null} />);
    expect(screen.getByText("관리자 토큰을 입력한 뒤 조회해 주세요.")).toBeTruthy();
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByRole("button", { name: /공지 올리기|수정|삭제/ })).toBeNull();
    expect(api.calls).toHaveLength(0);
  });

  it("새 공지 — 다듬은 값을 관리자 토큰과 함께 POST /admin/notices 로 보내고, 목록을 다시 부른다", async () => {
    const api = stub([{ match: ADMIN, status: 201, body: { ...ITEMS[1], id: "new-1" } }]);
    render(<AdminNotices request={REQ} />);
    expect(await screen.findByText("공지사항을 엽니다")).toBeTruthy();
    expect(screen.getByText("올라온 공지 2건")).toBeTruthy();
    fireEvent.change(within(form()).getByLabelText("분류"), { target: { value: "점검" } });
    fill("  12일 밤 점검 안내  ", "\n12일 밤 10시부터 30분 동안 점검합니다.\n그동안 저장이 안 될 수 있습니다.\n");
    fireEvent.click(within(form()).getByLabelText("맨 위에 고정"));
    fireEvent.click(screen.getByRole("button", { name: "공지 올리기" }));

    expect((await screen.findByRole("status")).textContent).toContain("공지를 올렸습니다");
    const [post] = api.matching(ADMIN);
    expect(post.method).toBe("POST");
    expect(post.url).toBe("/api/v1/admin/notices");
    expect(post.headers["X-Admin-Token"]).toBe("op-token");
    expect(post.headers.Authorization).toBeUndefined();
    expect(post.body).toEqual({
      tag: "점검", title: "12일 밤 점검 안내", pinned: true,
      body: "12일 밤 10시부터 30분 동안 점검합니다.\n그동안 저장이 안 될 수 있습니다.",
    });
    // 올린 날은 보내지 않는다 — 서버가 정한다
    expect(post.body).not.toHaveProperty("date");
    await waitFor(() => expect(api.count(LIST)).toBe(2));
    expect((within(form()).getByLabelText(/^제목/) as HTMLInputElement).value).toBe("");
  });

  it("수정 — 그 공지로 칸을 채우고 PATCH /admin/notices/{id} · 삭제 — 확인한 뒤에만 DELETE(204)", async () => {
    const api = stub([{ match: ADMIN, status: (c) => (c.method === "DELETE" ? 204 : 200), body: ITEMS[1] }]);
    render(<AdminNotices request={REQ} />);
    fireEvent.click(await screen.findByRole("button", { name: "수정: 시범 운영 중입니다" }));
    expect(screen.getByRole("form", { name: "공지 고치기" })).toBeTruthy();
    expect((within(form()).getByLabelText(/^본문/) as HTMLTextAreaElement).value).toBe("첫 문단\n둘째 문단");
    expect((within(form()).getByLabelText("맨 위에 고정") as HTMLInputElement).checked).toBe(true);
    fireEvent.change(within(form()).getByLabelText(/^제목/), { target: { value: "시범 운영 중입니다(고침)" } });
    fireEvent.click(screen.getByRole("button", { name: "고친 내용 저장" }));
    expect((await screen.findByRole("status")).textContent).toBe("공지를 고쳤습니다.");
    const [patch] = api.matching(ADMIN);
    expect([patch.method, patch.url, patch.headers["X-Admin-Token"]]).toEqual(["PATCH", "/api/v1/admin/notices/pilot-terms", "op-token"]);
    expect(patch.body).toEqual({ tag: "안내", title: "시범 운영 중입니다(고침)", body: "첫 문단\n둘째 문단", pinned: true });
    expect(screen.getByRole("form", { name: "새 공지 쓰기" })).toBeTruthy();

    // 확인 창에서 취소하면 아무것도 보내지 않는다
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    await waitFor(() => expect(screen.getByRole("button", { name: "삭제: 공지사항을 엽니다" }).hasAttribute("disabled")).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "삭제: 공지사항을 엽니다" }));
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(api.matching(ADMIN).filter((c) => c.method === "DELETE")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "삭제: 공지사항을 엽니다" }));
    expect(await screen.findByText("공지를 지웠습니다.")).toBeTruthy();
    const del = api.matching(ADMIN).filter((c) => c.method === "DELETE");
    expect(del.map((c) => [c.url, c.headers["X-Admin-Token"]])).toEqual([["/api/v1/admin/notices/notice-open", "op-token"]]);
  });

  it("「중개」를 부정문 밖에서 쓰거나 Plan 을 쓰면 보내지 않고 이유를 알린다 · 빈 칸도 보내지 않는다", async () => {
    const api = stub([{ match: ADMIN, status: 201, body: ITEMS[1] }]);
    render(<AdminNotices request={REQ} />);
    await screen.findByText("공지사항을 엽니다");
    fill("제휴 안내", "제휴 중개사가 계약을 돕습니다.");
    fireEvent.click(screen.getByRole("button", { name: "공지 올리기" }));
    expect(screen.getByRole("alert").textContent).toBe(BROKERAGE_RULE_MESSAGE);
    if (!PLAN_ON_SCREEN) {
      fill("Plan 이 열렸습니다", "계약 뒤 화면을 씁니다.");
      fireEvent.click(screen.getByRole("button", { name: "공지 올리기" }));
      expect(screen.getByRole("alert").textContent).toBe(PLAN_HIDDEN_MESSAGE);
    }
    fill("   ", "본문");
    fireEvent.click(screen.getByRole("button", { name: "공지 올리기" }));
    expect(screen.getByRole("alert").textContent).toBe("제목과 본문을 적어 주세요.");
    expect(api.matching(ADMIN)).toHaveLength(0);
  });

  it.each([
    [403, { detail: "관리자 토큰이 올바르지 않습니다" }, "토큰이 올바르지 않거나 서버에 ADMIN_TOKEN 이 설정되지 않았습니다."],
    [429, { detail: "too many" }, "토큰 시도가 너무 많아 잠시 막혔습니다. 15분 뒤 다시 시도해 주세요."],
    [422, { detail: "「중개」는 부정문으로만(서버)" }, "「중개」는 부정문으로만(서버)"],
    [422, { detail: [{ loc: ["body", "title"], msg: "too long" }] }, "입력을 확인해 주세요 — 분류 · 제목(80자까지) · 본문(2000자까지)이 필요합니다."],
    [503, { detail: "공지 쓰기는 준비 중입니다 — 서버 문구" }, "공지 쓰기는 준비 중입니다 — 서버 문구"],
  ])("서버가 %i 로 거절하면 그 이유를 알리고 칸을 지우지 않는다", async (status, body, text) => {
    stub([{ match: ADMIN, status, body }]);
    render(<AdminNotices request={REQ} />);
    await screen.findByText("공지사항을 엽니다");
    fill("점검 안내", "12일 밤 점검이 있습니다.");
    fireEvent.click(screen.getByRole("button", { name: "공지 올리기" }));
    expect((await screen.findByRole("alert")).textContent).toBe(text);
    expect((within(form()).getByLabelText(/^제목/) as HTMLInputElement).value).toBe("점검 안내");
  });

  it("공지 표가 아직 없으면(source seed) 마이그레이션이 먼저라고 적고 쓰기 · 수정 · 삭제를 막는다", async () => {
    const api = stub([], "seed");
    render(<AdminNotices request={REQ} />);
    expect(await screen.findByText(/DB 마이그레이션 e1f2a3b4c5d6/)).toBeTruthy();
    expect((screen.getByRole("group") as HTMLFieldSetElement).disabled).toBe(true);
    for (const n of ITEMS) {
      expect(screen.getByRole("button", { name: `수정: ${n.title}` }).hasAttribute("disabled")).toBe(true);
      expect(screen.getByRole("button", { name: `삭제: ${n.title}` }).hasAttribute("disabled")).toBe(true);
    }
    expect(api.matching(ADMIN)).toHaveLength(0);
  });

  it("목록을 못 불러오면 알리고 쓰는 칸을 막는다", async () => {
    installFetchStub([{ match: LIST, status: 500, body: { detail: "boom" } }]);
    render(<AdminNotices request={REQ} />);
    expect((await screen.findByRole("alert")).textContent).toBe("공지 목록을 불러오지 못했습니다.");
    expect((screen.getByRole("group") as HTMLFieldSetElement).disabled).toBe(true);
  });

  it("#admin 콘솔 — 조회한 토큰으로 공지 칸이 열린다", async () => {
    const api = installFetchStub([{ match: LIST, body: { items: ITEMS, source: "db" } }]);
    render(<AdminCoverage />);
    const section = screen.getByRole("region", { name: "공지사항" });
    expect(within(section).getByText("관리자 토큰을 입력한 뒤 조회해 주세요.")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("ADMIN_TOKEN"), { target: { value: "op-token" } });
    fireEvent.click(screen.getByRole("button", { name: "조회" }));
    expect(await within(section).findByText("공지사항을 엽니다")).toBeTruthy();
    expect(within(section).getByRole("form", { name: "새 공지 쓰기" })).toBeTruthy();
    expect(api.count(LIST)).toBe(1);
  });
});
