import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "@/App";
import { rememberResume } from "@/flow/context";
import { getBusinessWorkspace } from "@/lib/api";
import {
  QNA_ANSWER_RULE_MESSAGE, QNA_FALLBACK_EMAIL, QNA_HASH, QNA_NEW_HASH,
  answerWordingProblem, qnaQuestionHash, qnaRoute, rememberQnaReturn, takeQnaReturn,
  type QnaList, type QnaQuestion, type QnaSummary,
} from "@/lib/qna";
import { clearToken, loadToken, saveToken } from "@/lib/session";
import { installFetchStub, type ApiCall } from "@/test/fetchStub";
import SocialCallback from "./SocialCallback";

/** 2026-12-11 사용자 지시 「고객센터에 문의하기를 '이메일로 문의하기' 말고 Q&A 게시판에 문의하기로 변경 후 맨 처음화면 공지사항란 옆에
 *  Q&A 게시판」 — 읽기는 누구나 · 질문은 로그인한 사람 · 답변은 관리자 · 운영자(#admin). 서버 쪽 막음은 apps/backend/tests/test_qna.py 가 본다.
 *  응답은 합성 fixture 다. */

vi.mock("@/lib/api", async (original) => ({
  ...await original<typeof import("@/lib/api")>(), getBusinessWorkspace: vi.fn(),
}));
beforeEach(() => { vi.spyOn(window, "scrollTo").mockImplementation(() => {}); });
afterEach(() => {
  window.location.hash = "";
  clearToken();
  window.sessionStorage.clear();
  vi.mocked(getBusinessWorkspace).mockReset();
});

const go = (hash: string) => act(() => { window.location.hash = hash; window.dispatchEvent(new HashChangeEvent("hashchange")); });

const LIST = /\/api\/v1\/qna(\?[^/]*)?$/;
const ONE = /\/api\/v1\/qna\/([A-Za-z0-9_-]+)$/;
const PUBLIC: QnaSummary = { id: "q1", date: "2026-12-11", title: "건물주 확인 매물만 보고 싶어요", secret: false, mine: false, answered: true };
const LOCKED: QnaSummary = { id: "q2", date: "2026-12-11", title: null, secret: true, mine: false, answered: false };
const MINE: QnaSummary = { id: "q3", date: "2026-12-12", title: "내 비밀 질문", secret: true, mine: true, answered: false };
const board = (items: QnaSummary[], extra: Partial<QnaList> = {}): QnaList =>
  ({ items, ready: true, total: items.length, page: 1, per_page: 20, ...extra });
const DETAIL: QnaQuestion = {
  id: "q1", date: "2026-12-11", title: PUBLIC.title!, body: ["Page 에서 배지가 붙은 층만 보고 싶어요.", "거르는 방법이 있나요?"],
  secret: false, mine: false, answered: true, answer: ["목록 거르기에서 「건물주 확인」을 고르면 됩니다.", "배지가 붙은 층만 남습니다."],
  answer_date: "2026-12-12",
};
const auth = (c: ApiCall) => c.headers.Authorization;
const rows = () => within(screen.getByRole("list", { name: "질문 목록" })).getAllByRole("listitem");

describe("Q&A 게시판 주소 · 로그인 뒤 돌아오기 · 답변 문구(lib/qna)", () => {
  it("#qna 목록 · #qna/new 쓰기 · #qna/<id> 질문 하나 — 그 밖은 Q&A 가 아니다", () => {
    expect(qnaRoute(QNA_HASH)).toEqual({ view: "list" });
    expect(qnaRoute(QNA_NEW_HASH)).toEqual({ view: "new" });
    expect(qnaRoute(qnaQuestionHash("abc123"))).toEqual({ view: "question", id: "abc123" });
    expect(qnaRoute("#qna/<script>")).toEqual({ view: "list" });
    expect(qnaRoute("#qnax")).toBeNull();
    expect(qnaRoute("#notice")).toBeNull();
    expect(qnaRoute("#/qna")).toBeNull();
  });

  it("돌아올 주소는 한 번만 꺼내고, Q&A 주소만 · 15분 안의 것만 받는다", () => {
    rememberQnaReturn(QNA_NEW_HASH);
    expect(takeQnaReturn()).toBe(QNA_NEW_HASH);
    expect(takeQnaReturn()).toBeNull();
    rememberQnaReturn("#/home");
    expect(takeQnaReturn()).toBeNull();
    const now = Date.now();
    const clock = vi.spyOn(Date, "now").mockReturnValue(now);
    rememberQnaReturn(qnaQuestionHash("q9"));
    clock.mockReturnValue(now + 16 * 60 * 1000);
    expect(takeQnaReturn()).toBeNull();
  });

  it("답변의 「중개」는 부정문으로만(서버와 같은 판정)", () => {
    expect(answerWordingProblem("제휴 공인중개사가 중개해 드립니다.")).toBe(QNA_ANSWER_RULE_MESSAGE);
    expect(answerWordingProblem("PlaceOS 는 중개를 하지 않습니다. 계약은 직접 합니다.")).toBeNull();
  });
});

describe("Q&A 게시판 화면(pages/Qna)", () => {
  it("랜딩 「공지사항」 옆 「Q&A」로 연다 — 로그인 없이 읽고, 남의 비밀글은 제목 없이 「비밀글입니다」(누를 수 없음) · 계정 API 를 부르지 않는다", async () => {
    const api = installFetchStub([{ match: LIST, body: board([PUBLIC, LOCKED]) }]);
    render(<App />);
    const top = within(screen.getByRole("navigation", { name: "이용 안내 및 계정" }));
    expect(top.getByRole("link", { name: "Q&A" }).getAttribute("href")).toBe(QNA_HASH);
    go(QNA_HASH);
    expect(await screen.findByRole("heading", { level: 1, name: "Q&A 게시판" })).toBeTruthy();
    await screen.findByRole("list", { name: "질문 목록" });
    const [open, locked] = rows();
    expect(within(open).getByRole("link").getAttribute("href")).toBe(qnaQuestionHash("q1"));
    expect(open.textContent).toContain("답변 완료");
    expect(open.textContent).toContain(PUBLIC.title);
    expect(within(locked).queryByRole("link")).toBeNull();
    expect(locked.textContent).toContain("비밀글입니다");
    expect(locked.textContent).toContain("답변 대기");
    expect(screen.getByRole("link", { name: "질문하기" }).getAttribute("href")).toBe(QNA_NEW_HASH);
    expect(screen.queryByRole("checkbox", { name: "내 질문만" })).toBeNull();
    // 쓴 사람은 어디에도 없다 · 토큰 없이 공개 목록만
    expect(screen.queryByText(/@/)).toBeNull();
    expect(api.matching(LIST).map(auth)).toEqual([undefined]);
    expect(api.matching(/\/admin\//)).toHaveLength(0);
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
  });

  it("로그인했으면 토큰을 실어 「내 질문」이 보이고 「내 질문만」으로 거른다", async () => {
    saveToken("tok");
    const api = installFetchStub([{ match: LIST, body: (_m: RegExpExecArray, c: ApiCall) => board(c.url.includes("mine=true") ? [MINE] : [MINE, PUBLIC]) }]);
    render(<App />);
    go(QNA_HASH);
    await screen.findByRole("list", { name: "질문 목록" });
    expect(rows()[0].textContent).toContain("내 질문");
    expect(rows()[0].textContent).toContain("내 비밀 질문");
    expect(api.matching(LIST).map(auth)).toEqual(["Bearer tok"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "내 질문만" }));
    await waitFor(() => expect(api.matching(LIST).map((c) => c.url)).toContain("/api/v1/qna?mine=true"));
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(getBusinessWorkspace).not.toHaveBeenCalled();
  });

  it("토큰이 401 이면 지우고 익명으로 다시 읽는다", async () => {
    saveToken("expired");
    const api = installFetchStub([{ match: LIST, status: (c: ApiCall) => (auth(c) ? 401 : 200), body: board([PUBLIC]) }]);
    render(<App />);
    go(QNA_HASH);
    await screen.findByRole("list", { name: "질문 목록" });
    expect(loadToken()).toBeNull();
    expect(api.matching(LIST).map(auth)).toEqual(["Bearer expired", undefined]);
  });

  it("쪽이 넘치면 「다음 쪽」으로 다음 20건을 부른다", async () => {
    const api = installFetchStub([{ match: LIST, body: (_m: RegExpExecArray, c: ApiCall) =>
      board([c.url.includes("page=2") ? { ...PUBLIC, id: "p2", title: "둘째 쪽 질문" } : PUBLIC], { total: 25, page: c.url.includes("page=2") ? 2 : 1 }) }]);
    render(<App />);
    go(QNA_HASH);
    await screen.findByRole("list", { name: "질문 목록" });
    expect(screen.getByText("1 / 2")).toBeTruthy();
    expect((screen.getByRole("button", { name: "이전 쪽" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "다음 쪽" }));
    expect(await screen.findByText("둘째 쪽 질문")).toBeTruthy();
    expect(api.matching(LIST).map((c) => c.url)).toEqual(["/api/v1/qna", "/api/v1/qna?page=2"]);
  });

  it("게시판 표가 아직 없으면(마이그레이션 전) 목록 · 질문 쓰기 모두 「준비 중」과 이메일 길을 보인다 — 문의가 끊기지 않는다", async () => {
    saveToken("tok");
    installFetchStub([{ match: LIST, body: board([], { ready: false }) }]);
    render(<App />);
    go(QNA_HASH);
    expect(await screen.findByText(/Q&A 게시판은 준비 중입니다/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "이메일로 문의하기" }).getAttribute("href")).toBe(`mailto:${QNA_FALLBACK_EMAIL}`);
    expect(screen.queryByRole("link", { name: "질문하기" })).toBeNull();
    go(QNA_NEW_HASH);
    expect(await screen.findByText(/Q&A 게시판은 준비 중입니다/)).toBeTruthy();
    expect(screen.queryByRole("form", { name: "질문 쓰기" })).toBeNull();
  });

  it("로그아웃이면 「로그인하고 질문하기」 — 이메일 가입을 마치면 질문 쓰기로 돌아온다(랜딩으로 가지 않는다)", async () => {
    const api = installFetchStub([
      { match: LIST, body: board([]) },
      { match: /\/auth\/signup$/, status: 201, body: { access_token: "new-tok", token_type: "bearer" } },
    ]);
    render(<App />);
    go(QNA_NEW_HASH);
    expect(await screen.findByRole("heading", { level: 1, name: "질문하기" })).toBeTruthy();
    expect(screen.queryByRole("form", { name: "질문 쓰기" })).toBeNull();
    const login = screen.getByRole("link", { name: "로그인하고 질문하기" });
    expect(login.getAttribute("href")).toBe("#login");
    expect(screen.getByRole("link", { name: "처음이라면 가입하기" }).getAttribute("href")).toBe("#signup");
    fireEvent.click(screen.getByRole("link", { name: "처음이라면 가입하기" }));
    go("#signup");
    expect(await screen.findByRole("heading", { name: "회원가입" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("사업 이름 또는 작업 공간 이름"), { target: { value: "테스트 커피" } });
    fireEvent.change(screen.getByLabelText("이메일"), { target: { value: "qna@example.com" } });
    fireEvent.change(screen.getByLabelText("비밀번호"), { target: { value: "hunter2hunter" } });
    fireEvent.change(screen.getByLabelText("비밀번호 확인"), { target: { value: "hunter2hunter" } });
    fireEvent.click(screen.getByRole("button", { name: "회원가입" }));
    expect(await screen.findByRole("form", { name: "질문 쓰기" })).toBeTruthy();
    expect(window.location.hash).toBe(QNA_NEW_HASH);
    expect(loadToken()).toBe("new-tok");
    expect(takeQnaReturn()).toBeNull();                    // 한 번 쓰고 지웠다
    expect(api.matching(/\/auth\/signup$/)).toHaveLength(1);
  });

  it("질문 쓰기 — 다듬은 값을 토큰과 함께 POST /qna 로 보내고, 올린 질문으로 간다", async () => {
    saveToken("tok");
    const made: QnaQuestion = { ...DETAIL, id: "new1", title: "계약 전 확인은 어디서 하나요", body: ["첫 줄", "둘째 줄"], secret: true, mine: true, answered: false, answer: [], answer_date: null };
    // 같은 경로(/qna)의 GET(게시판 표 확인)과 POST(질문 쓰기)를 메서드로 가른다 — 앞선 라우트가 먼저 잡는다
    const api = installFetchStub([
      { match: /\/api\/v1\/qna$/, status: (c: ApiCall) => (c.method === "POST" ? 201 : 200), body: (_m: RegExpExecArray, c: ApiCall) => (c.method === "POST" ? made : board([])) },
      { match: ONE, body: made },
    ]);
    render(<App />);
    go(QNA_NEW_HASH);
    const form = await screen.findByRole("form", { name: "질문 쓰기" });
    const submit = within(form).getByRole("button", { name: "질문 올리기" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);                    // 빈 칸이면 못 올린다
    fireEvent.change(within(form).getByLabelText("제목"), { target: { value: "  계약 전 확인은 어디서 하나요  " } });
    fireEvent.change(within(form).getByLabelText("내용"), { target: { value: "\n첫 줄\n둘째 줄\n" } });
    fireEvent.click(within(form).getByRole("checkbox", { name: /비밀글로 쓰기/ }));
    expect(within(form).getByText(/개인정보는 적지 마세요/)).toBeTruthy();
    fireEvent.click(submit);

    expect(await screen.findByRole("heading", { level: 1, name: "계약 전 확인은 어디서 하나요" })).toBeTruthy();
    expect(window.location.hash).toBe(qnaQuestionHash("new1"));
    expect(screen.getByText(/질문을 올렸습니다/)).toBeTruthy();
    expect(screen.getByText(/아직 답변이 없습니다/)).toBeTruthy();
    const post = api.calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe("/api/v1/qna");
    expect(auth(post)).toBe("Bearer tok");
    expect(post.body).toEqual({ title: "계약 전 확인은 어디서 하나요", body: "첫 줄\n둘째 줄", secret: true });
    expect(api.matching(/\/admin\//)).toHaveLength(0);
  });

  it("하루 한도(429)면 서버의 말을 그대로 보이고 쓴 글을 지우지 않는다", async () => {
    saveToken("tok");
    installFetchStub([{ match: /\/api\/v1\/qna(\?[^/]*)?$/, status: (c: ApiCall) => (c.method === "POST" ? 429 : 200),
      body: (_m: RegExpExecArray, c: ApiCall) => (c.method === "POST" ? { detail: "질문은 하루 5건까지 올릴 수 있습니다 — 내일 다시 올려 주세요" } : board([])) }]);
    render(<App />);
    go(QNA_NEW_HASH);
    const form = await screen.findByRole("form", { name: "질문 쓰기" });
    fireEvent.change(within(form).getByLabelText("제목"), { target: { value: "여섯째 질문" } });
    fireEvent.change(within(form).getByLabelText("내용"), { target: { value: "내용" } });
    fireEvent.click(within(form).getByRole("button", { name: "질문 올리기" }));
    expect((await screen.findByRole("alert")).textContent).toBe("질문은 하루 5건까지 올릴 수 있습니다 — 내일 다시 올려 주세요");
    expect((within(form).getByLabelText("제목") as HTMLInputElement).value).toBe("여섯째 질문");
    expect(window.location.hash).toBe(QNA_NEW_HASH);
  });

  it("질문 하나 — 운영자 답변을 문단으로 보이고, 남의 글에는 지우는 단추가 없다", async () => {
    installFetchStub([{ match: ONE, body: DETAIL }]);
    render(<App />);
    go(qnaQuestionHash("q1"));
    expect(await screen.findByRole("heading", { level: 1, name: DETAIL.title })).toBeTruthy();
    const answer = screen.getByRole("region", { name: "운영자 답변" });
    expect(within(answer).getByRole("heading", { name: "운영자 답변" })).toBeTruthy();
    expect(within(answer).getByText("배지가 붙은 층만 남습니다.")).toBeTruthy();
    expect(within(answer).getByText("2026.12.12")).toBeTruthy();
    expect(screen.getByText("거르는 방법이 있나요?")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "질문 지우기" })).toBeNull();
    expect(screen.getByRole("link", { name: "← 질문 목록" }).getAttribute("href")).toBe(QNA_HASH);
  });

  it("남의 비밀글(403)은 내용을 그리지 않고, 로그아웃이면 로그인하고 이 글로 돌아오는 길을 준다 · 없는 글(404)", async () => {
    installFetchStub([{ match: ONE, status: (c: ApiCall) => (c.url.endsWith("/q2") ? 403 : 404), body: { detail: "비밀글은 쓴 사람만 볼 수 있습니다" } }]);
    render(<App />);
    go(qnaQuestionHash("q2"));
    expect(await screen.findByRole("heading", { level: 1, name: "비밀글입니다" })).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "내가 쓴 글이면 로그인하기" }));
    expect(takeQnaReturn()).toBe(qnaQuestionHash("q2"));
    go(qnaQuestionHash("gone"));
    expect(await screen.findByRole("heading", { level: 1, name: "질문을 찾을 수 없습니다" })).toBeTruthy();
  });

  it("내 질문은 지울 수 있다 — 확인한 뒤 DELETE 하고 목록으로 돌아가 알린다", async () => {
    saveToken("tok");
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const api = installFetchStub([
      { match: ONE, status: (c: ApiCall) => (c.method === "DELETE" ? 204 : 200), body: { ...DETAIL, mine: true, answered: false, answer: [], answer_date: null } },
      { match: LIST, body: board([]) },
    ]);
    render(<App />);
    go(qnaQuestionHash("q1"));
    fireEvent.click(await screen.findByRole("button", { name: "질문 지우기" }));
    expect(confirm).toHaveBeenCalled();
    expect(await screen.findByText("질문을 지웠습니다.")).toBeTruthy();
    expect(window.location.hash).toBe(QNA_HASH);
    const del = api.calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe("/api/v1/qna/q1");
    expect(auth(del)).toBe("Bearer tok");
  });
});

describe("네이버 · 카카오 로그인에서 돌아올 때(pages/SocialCallback)", () => {
  const KEY = "placeos.social-login.v1";
  const begin = () => {
    window.sessionStorage.setItem(KEY, JSON.stringify({ provider: "kakao", state: "s1", verifier: "v".repeat(43), org_name: "" }));
    window.history.replaceState(null, "", "/?social=kakao&code=c1&state=s1");
  };
  afterEach(() => { window.history.replaceState(null, "", "/"); });

  it("Q&A 「로그인하고 질문하기」로 떠났으면 질문 쓰기로 돌아온다", async () => {
    window.history.replaceState(null, "", "/#qna/new");
    rememberQnaReturn(QNA_NEW_HASH);
    begin();
    installFetchStub([{ match: /\/social\/kakao\/callback$/, body: { access_token: "jwt" } }]);
    render(<SocialCallback />);
    await waitFor(() => expect(loadToken()).toBe("jwt"));
    expect(window.location.hash).toBe(QNA_NEW_HASH);
    expect(takeQnaReturn()).toBeNull();
  });

  it("가장 나중에 누른 로그인이 이긴다 — Q&A 를 누른 뒤 흐름에서 다시 누르면 흐름으로, 그 반대면 Q&A 로", async () => {
    rememberQnaReturn(QNA_NEW_HASH);
    window.history.replaceState(null, "", "/#/home");
    rememberResume(null);
    begin();
    installFetchStub([{ match: /\/social\/kakao\/callback$/, body: { access_token: "jwt" } }]);
    const first = render(<SocialCallback />);
    await waitFor(() => expect(loadToken()).toBe("jwt"));
    expect(window.location.hash).toBe("#/home");
    expect(takeQnaReturn()).toBeNull();                    // Q&A 쪽도 꺼내 지웠다
    first.unmount();

    clearToken();
    window.history.replaceState(null, "", "/#/home");
    rememberResume(null);
    rememberQnaReturn(QNA_NEW_HASH);                       // 흐름의 할 일을 지운다
    begin();
    render(<SocialCallback />);
    await waitFor(() => expect(loadToken()).toBe("jwt"));
    expect(window.location.hash).toBe(QNA_NEW_HASH);
  });
});
