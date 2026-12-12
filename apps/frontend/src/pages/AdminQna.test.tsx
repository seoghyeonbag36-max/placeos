import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AdminQna from "./AdminQna";
import { QNA_ANSWER_RULE_MESSAGE, type QnaAdminList, type QnaAdminQuestion } from "@/lib/qna";
import { installFetchStub, type ApiCall } from "@/test/fetchStub";

/** 2026-12-11 사용자 지시 「고객센터에 문의하기를 … Q&A 게시판에 문의하기로」 — 답변 달기 · 고치기 · 질문 지우기는 #admin 의 이 칸에서만,
 *  관리자 토큰(X-Admin-Token)을 싣고 /admin/qna 로 간다. 서버 쪽 막음(403 · 로그인 토큰 거부)은 apps/backend/tests/test_qna.py 가 본다.
 *  응답은 합성 fixture 다. */

const WAITING: QnaAdminQuestion = {
  id: "w1", date: "2026-12-12", title: "계좌이체 영수증을 받을 수 있나요", body: ["비밀로 물어요.", "두 번째 문단"],
  secret: true, answered: false, answer: "", answer_date: null,
};
const DONE: QnaAdminQuestion = {
  id: "d1", date: "2026-12-11", title: "건물주 확인 매물만 보고 싶어요", body: ["거르는 방법이 있나요?"],
  secret: false, answered: true, answer: "목록 거르기에서 고르면 됩니다.", answer_date: "2026-12-12",
};
const BOARD: QnaAdminList = { items: [WAITING, DONE], ready: true, waiting: 1, total: 2 };
const LIST = /\/api\/v1\/admin\/qna$/;
const ANSWER = /\/api\/v1\/admin\/qna\/([^/]+)\/answer$/;
const ONE = /\/api\/v1\/admin\/qna\/([^/]+)$/;
const REQ = { token: "op-token", seq: 1 };

function stub(extra: Parameters<typeof installFetchStub>[0] = [], board: QnaAdminList = BOARD) {
  return installFetchStub([...extra, { match: LIST, body: board }]);
}
const item = (title: string) => screen.getByText(title).closest("li") as HTMLElement;

describe("관리자 콘솔 Q&A 칸(AdminQna)", () => {
  it("토큰 전에는 아무것도 부르지 않는다", () => {
    const api = stub();
    render(<AdminQna request={null} />);
    expect(screen.getByText("관리자 토큰을 입력한 뒤 조회해 주세요.")).toBeTruthy();
    expect(api.calls).toHaveLength(0);
  });

  it("관리자 토큰으로 전체 목록을 읽는다 — 비밀글도 본문까지 · 답변 대기가 먼저 · 「답변 대기만」으로 거른다", async () => {
    const api = stub();
    render(<AdminQna request={REQ} />);
    expect(await screen.findByText("질문 2건 · 답변 대기 1건")).toBeTruthy();
    const [get] = api.matching(LIST);
    expect(get.headers["X-Admin-Token"]).toBe("op-token");
    expect(get.headers.Authorization).toBeUndefined();
    const list = within(screen.getByRole("list", { name: "올라온 질문" }));
    expect(list.getAllByRole("listitem").map((li) => li.querySelector(".admin-notice-title")?.textContent)).toEqual([WAITING.title, DONE.title]);
    expect(within(item(WAITING.title)).getByText("두 번째 문단")).toBeTruthy();
    expect(item(WAITING.title).textContent).toContain("비밀글");
    expect(item(DONE.title).textContent).toContain("답변 완료(2026.12.12) · 2026.12.11 질문");
    fireEvent.click(screen.getByRole("checkbox", { name: "답변 대기만" }));
    expect(screen.queryByText(DONE.title)).toBeNull();
    expect(screen.getByText(WAITING.title)).toBeTruthy();
  });

  it("답변 올리기 — 다듬은 답을 PUT …/answer 로 보내고 목록을 다시 부른다", async () => {
    const api = stub([{ match: ANSWER, body: { ...WAITING, answered: true, answer: "가능합니다.", answer_date: "2026-12-12" } }]);
    render(<AdminQna request={REQ} />);
    await screen.findByText("질문 2건 · 답변 대기 1건");
    const save = screen.getByRole("button", { name: `답변 올리기: ${WAITING.title}` }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);                       // 빈 답은 못 올린다
    fireEvent.change(screen.getByLabelText(`답변: ${WAITING.title}`), { target: { value: "\n입금 확인 뒤 메일로 보내 드립니다.\n" } });
    fireEvent.click(save);
    expect((await screen.findByRole("status")).textContent).toContain("답변을 올렸습니다");
    const [put] = api.matching(ANSWER);
    expect(put.method).toBe("PUT");
    expect(put.url).toBe("/api/v1/admin/qna/w1/answer");
    expect(put.headers["X-Admin-Token"]).toBe("op-token");
    expect(put.body).toEqual({ answer: "입금 확인 뒤 메일로 보내 드립니다." });
    await waitFor(() => expect(api.matching(LIST)).toHaveLength(2));
  });

  it("답변의 「중개」는 부정문으로만 — 걸리면 보내지 않는다", async () => {
    const api = stub();
    render(<AdminQna request={REQ} />);
    await screen.findByText("질문 2건 · 답변 대기 1건");
    fireEvent.change(screen.getByLabelText(`답변: ${WAITING.title}`), { target: { value: "제휴 공인중개사가 중개해 드립니다." } });
    fireEvent.click(screen.getByRole("button", { name: `답변 올리기: ${WAITING.title}` }));
    expect((await screen.findByRole("alert")).textContent).toBe(QNA_ANSWER_RULE_MESSAGE);
    expect(api.matching(ANSWER)).toHaveLength(0);
  });

  it("단 답변은 원문이 칸에 들어 있고, 바꾸기 전에는 저장 단추가 잠겨 있다", async () => {
    const api = stub([{ match: ANSWER, body: { ...DONE, answer: "고친 답변" } }]);
    render(<AdminQna request={REQ} />);
    await screen.findByText("질문 2건 · 답변 대기 1건");
    const box = screen.getByLabelText(`답변: ${DONE.title}`) as HTMLTextAreaElement;
    expect(box.value).toBe(DONE.answer);
    const save = screen.getByRole("button", { name: `답변 고치기: ${DONE.title}` }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(box, { target: { value: "고친 답변" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect((await screen.findByRole("status")).textContent).toBe("답변을 고쳤습니다.");
    expect(api.matching(ANSWER)[0].body).toEqual({ answer: "고친 답변" });
  });

  it("질문 지우기 — 확인한 뒤 DELETE /admin/qna/<id>", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const api = stub([{ match: ONE, status: (c: ApiCall) => (c.method === "DELETE" ? 204 : 404) }]);
    render(<AdminQna request={REQ} />);
    await screen.findByText("질문 2건 · 답변 대기 1건");
    fireEvent.click(screen.getByRole("button", { name: `질문 삭제: ${DONE.title}` }));
    expect(confirm).toHaveBeenCalled();
    expect((await screen.findByRole("status")).textContent).toBe("질문을 지웠습니다.");
    const del = api.calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe("/api/v1/admin/qna/d1");
    expect(del.headers["X-Admin-Token"]).toBe("op-token");
  });

  it("표가 아직 없으면(마이그레이션 전) 그 말을 적고 목록을 그리지 않는다 · 토큰이 틀리면 칸 이름을 단 안내", async () => {
    stub([], { items: [], ready: false, waiting: 0, total: 0 });
    const { unmount } = render(<AdminQna request={REQ} />);
    expect(await screen.findByText(/Q&A 표\(DB 마이그레이션 f2a3b4c5d6e7\)를 적용하기 전입니다/)).toBeTruthy();
    expect(screen.queryByRole("list", { name: "올라온 질문" })).toBeNull();
    unmount();

    installFetchStub([{ match: LIST, status: 403, body: { detail: "forbidden" } }]);
    render(<AdminQna request={{ token: "wrong", seq: 2 }} />);
    expect((await screen.findByRole("alert")).textContent).toBe("Q&A — 토큰이 올바르지 않거나 서버에 ADMIN_TOKEN 이 설정되지 않았습니다.");
  });
});
