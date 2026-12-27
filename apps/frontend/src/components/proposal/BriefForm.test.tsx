/**
 * Proposal 「입점 희망서 작성」(2026-11-29) — 열면 빈칸을 채우고 칸마다 출처(2026-12-26) · 금액과 PlaceOS 가 계산한 값은 저절로 넣지 않는다(L16) ·
 * 필수 칸이 차야 PDF · 미리본 뒤 저장 · 계정 이메일은 켤 때만. PDF 그리기(캔버스)는 jsdom 에 없어 가짜로 바꾼다 — 실제 쪽은 실화면 몫.
 * 아래 건물 · 주소 · 금액은 테스트 전용 합성값이다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import BriefForm, { type BriefContext } from "./BriefForm";
import { makeBriefPdf, saveBriefPdf } from "@/lib/briefPdf";
import type { PlanSummary } from "@/lib/planSummary";
import { pickMoveIn } from "@/test/moveInCalendar";

vi.mock("@/lib/briefPdf", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/briefPdf")>()),
  makeBriefPdf: vi.fn(),
  saveBriefPdf: vi.fn(),
}));

const PLAN: PlanSummary = {
  v: 1, ownership: "independent", menuNames: ["아메리카노"], openDays: 26, hoursPerDay: 10, avgPrice: 5200, costRate: 0.31,
  fixedMonthly: 620, equipment: ["에스프레소 머신"], requiredDaily: 87, industryFoodRate: 35.2, place: "합성빌딩 2F", updatedAt: 1,
};

const context = (over: Partial<BriefContext> = {}): BriefContext => ({
  fill: {
    building: { value: "합성빌딩 · 서울 강남구 합성로 1", src: "page" },
    floor: { value: "2", src: "page" },
    unit: { value: "201", src: "owner" },
    deposit: { value: "3000", src: "flow" },
    rent: { value: "250", src: "flow" },
    industry: { value: "카페", src: "flow" },
    party: { value: "예비 창업자", src: "flow" },
    own: { value: "개인 매장", src: "plan" },
    sells: { value: "아메리카노", src: "plan" },
  },
  accountEmail: null,
  listing: { deposit: 5000, rent: 300, maintenance: 20, exhaustOk: true, waterOk: null, powerKw: 15 },
  plan: PLAN,
  ...over,
});

const input = (name: string) => screen.getByRole("textbox", { name }) as HTMLInputElement;
const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
/** 앞에서 적은 금액은 누를 때만 들어간다 */
const useHeard = () => fireEvent.click(screen.getByRole("button", { name: "빈칸에 넣기" }));
const place = () => screen.getByRole("region", { name: "① 계약하고 싶은 자리" });

beforeEach(() => {
  // 달력은 지난 날을 잠근다 — 날짜만 고정한다(타이머는 진짜)
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 27));
  // jsdom 에는 Blob 주소가 없다
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: vi.fn(() => `blob:mock-${Math.random()}`) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("입점 희망서 작성", () => {
  it("열면 자리와 앞에서 답한 것이 채워져 있고 칸마다 출처가 붙는다 — 금액은 누를 때만, 그것도 빈칸에만 넣는다", () => {
    render(<BriefForm context={context()} />);
    expect(input("건물·주소").value).toBe("합성빌딩 · 서울 강남구 합성로 1");
    expect(input("층").value).toBe("2");
    expect(input("호실").value).toBe("201");
    expect(input("주로 파는 것").value).toBe("아메리카노");
    expect(radio("예비 창업자").checked).toBe(true);
    expect(radio("개인 매장").checked).toBe(true);
    expect(screen.getByText("Page에서 고른 자리를 넣어 뒀어요. 다르면 고쳐 주세요.")).toBeTruthy();
    expect(screen.getByText("업종, 주로 파는 것, 운영 형태, 계약 주체도 앞에서 답한 대로 넣어 뒀어요. 넘기면서 확인해 주세요.")).toBeTruthy();
    expect(within(place()).getAllByText("Page에서 고른 자리").length).toBeGreaterThan(0);
    expect(within(place()).getByText("Page · 건물주가 적은 값")).toBeTruthy();
    const money = screen.getByRole("region", { name: "② 희망 임대 조건" });
    expect([input("보증금(만 원)").value, input("월세(만 원)").value]).toEqual(["", ""]);
    expect(within(money).getByText(/앞에서 적은 금액이 있어요/).textContent).toBe("앞에서 적은 금액이 있어요: 보증금 3,000만원, 월세 250만원. 저절로 넣지 않아요.");
    fireEvent.change(input("월세(만 원)"), { target: { value: "200" } });
    expect(within(money).getByText(/앞에서 적은 금액이 있어요/).textContent).not.toContain("월세");
    useHeard();
    expect([input("보증금(만 원)").value, input("월세(만 원)").value]).toEqual(["3000", "200"]);
    expect(within(money).getByText("앞에서 답한 것")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "빈칸에 넣기" })).toBeNull();
  });

  it("추정 월세는 참고로만 보인다 — 칸에 넣지 않는다", () => {
    const { rerender } = render(<BriefForm context={context({ rentEst: 218, listing: null })} part="place" />);
    expect(screen.getByText(/이 층 월세 추정\(218만원\)은 참고로만 보여 드려요/).textContent).toContain("바라는 금액은 3단계에서 직접 적어요");
    rerender(<BriefForm context={context({ rentEst: 218, listing: null })} part="price" />);
    expect(screen.getByText(/이 층 월세 추정:/).textContent).toContain("218만원");
    useHeard();
    expect(input("월세(만 원)").value).toBe("250");
  });

  it("「비우기」는 자리 네 칸을 한 번에 비우고 「다시 채우기」로 되돌린다 — 다른 칸은 그대로다", () => {
    render(<BriefForm context={context()} />);
    const four = () => ["건물·주소", "층", "호실", "전용 면적"].map((name) => input(name).value);
    fireEvent.change(input("층"), { target: { value: "3" } });
    expect(within(place()).getByText("직접 고침")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "비우기" }));
    expect(four()).toEqual(["", "", "", ""]);
    expect(within(place()).queryByText("직접 고침")).toBeNull();
    expect(screen.getByText("칸을 비웠어요. 직접 적거나 다시 채울 수 있어요.")).toBeTruthy();
    expect(input("업종").value).toBe("카페");
    // 다른 건물을 적다가 되돌리면 네 칸이 함께 돌아온다 — 두 건물이 섞이지 않게
    fireEvent.change(input("건물·주소"), { target: { value: "다른빌딩" } });
    fireEvent.click(screen.getByRole("button", { name: "다시 채우기" }));
    expect(four()).toEqual(["합성빌딩 · 서울 강남구 합성로 1", "2", "201", ""]);
  });

  it("늦게 온 자료는 손대지 않은 칸만 바꾼다 — 비운 자리는 다시 채우지 않는다", () => {
    const at = (building: string, area?: string): BriefContext => context({ fill: { building: { value: building, src: "page" }, floor: { value: "2", src: "page" },
      ...(area ? { area: { value: area, src: "page" } } : {}) } });
    const { rerender } = render(<BriefForm context={at("합성빌딩")} />);
    fireEvent.change(input("층"), { target: { value: "3" } });
    rerender(<BriefForm context={at("합성빌딩 · 합성로 1", "66.1")} />);
    expect([input("건물·주소").value, input("층").value, input("전용 면적").value]).toEqual(["합성빌딩 · 합성로 1", "3", "66.1"]);
    expect(within(place()).getByText(/건축물대장에 적힌 그 층 면적/)).toBeTruthy();
    rerender(<BriefForm context={at("다른빌딩")} />);                  // 다른 자리를 골랐다 — 앞 자리의 면적이 남지 않는다
    expect([input("건물·주소").value, input("층").value, input("전용 면적").value]).toEqual(["다른빌딩", "3", ""]);
    fireEvent.click(screen.getByRole("button", { name: "비우기" }));
    rerender(<BriefForm context={at("다른빌딩 · 합성로 2", "50")} />);
    expect([input("건물·주소").value, input("층").value, input("전용 면적").value]).toEqual(["", "", ""]);
  });

  it("PlaceOS 가 계산한 값 · 건물주가 매물에 적은 금액은 칸에 넣지 않고 참고로만 보인다(L16)", () => {
    render(<BriefForm context={context()} />);
    useHeard();
    const values = (screen.getAllByRole("textbox") as HTMLInputElement[]).map((i) => i.value);
    expect(values).not.toContain("87");       // 하루 필요 판매량
    expect(values).not.toContain("35.2");     // 업종 평균 식재료비 비율
    expect(values).not.toContain("5000");     // 매물 보증금
    expect(values).not.toContain("300");      // 매물 월세
    const l16 = screen.getByRole("region", { name: "자동으로 넣지 않는 값" });
    expect(l16.textContent).toContain("87개");
    expect(l16.textContent).toContain("합성빌딩 2F 조건");   // 어느 자리로 계산한 값인지 같이 적는다(Proposal 의 자리와 다를 수 있다)
    expect(l16.textContent).toContain("35.2%");
    expect(screen.getByText(/이 매물\(건물주가 적은 값\)/).textContent).toContain("보증금 5,000만");
    // 나만 보는 칸은 Plan 값으로 채우되 PDF 에 넣지 않는다고 말한다
    const mine = screen.getByRole("region", { name: "나만 보는 칸" });
    expect(mine.textContent).toContain("PDF 에 넣지 않아요");
    expect((within(mine).getByRole("textbox", { name: "객단가" }) as HTMLInputElement).value).toBe("5200");
    expect((within(mine).getByRole("textbox", { name: "변동비율(원가율)" }) as HTMLInputElement).value).toBe("31");
    expect((within(mine).getByRole("textbox", { name: "월 영업일" }) as HTMLInputElement).value).toBe("26");
  });

  it("계정 이메일은 「계정 이메일 넣기」를 켤 때만 연락처에 넣고, 끄면 뺀다", () => {
    render(<BriefForm context={context({ accountEmail: "founder@example.test" })} />);
    expect(input("연락처").value).toBe("");
    fireEvent.click(screen.getByRole("checkbox", { name: "계정 이메일 넣기" }));
    expect(input("연락처").value).toBe("founder@example.test");
    expect(within(screen.getByRole("region", { name: "⑤ 계약하는 사람" })).getByText("계정")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "계정 이메일 넣기" }));
    expect(input("연락처").value).toBe("");
  });

  it("고른 자리도 답한 것도 없으면 그렇게 말하고 아무 칸도 채우지 않는다", () => {
    render(<BriefForm context={{ fill: {}, accountEmail: null, listing: null, plan: null }} />);
    expect(screen.getByText(/고른 자리가 없어요. 건물과 층을 직접 적어 주세요/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /비우기|채우기|빈칸에 넣기/ })).toBeNull();
    expect((screen.getAllByRole("textbox") as HTMLInputElement[]).every((i) => i.value === "")).toBe(true);
    // 2026-12-01 — Plan 은 화면에서 숨겼다(lib/screenFlags): 숨긴 화면으로 보내는 안내를 내지 않는다
    expect(document.body.textContent).not.toMatch(/\bPlan\b/);
    expect(screen.getByRole("region", { name: "자동으로 넣지 않는 값" }).textContent).not.toContain("메뉴 · 고정비를 적으면");
    expect(screen.queryByRole("checkbox", { name: "계정 이메일 넣기" })).toBeNull();
  });

  it("필수 칸이 다 차야 PDF 를 만들고, 미리본 뒤 컴퓨터에 저장한다 — PDF 에는 건물주가 볼 칸만 넘긴다", async () => {
    const pdf = { blob: new Blob(["%PDF-1.4"], { type: "application/pdf" }), name: "입점희망서_합성빌딩_2층_201호_20261129.pdf",
      pages: [new Blob(["x"], { type: "image/jpeg" })] };
    vi.mocked(makeBriefPdf).mockResolvedValue(pdf);
    vi.mocked(saveBriefPdf).mockResolvedValue("downloaded");
    const onSaved = vi.fn();
    render(<BriefForm context={context()} onSaved={onSaved} />);
    const make = screen.getByRole("button", { name: "입점 희망서 PDF 파일 작성" }) as HTMLButtonElement;
    expect(make.disabled).toBe(true);
    expect(screen.getByText(/PDF 로 만들려면 필수/).textContent).toContain("6칸");   // 금액 둘이 더 비어 있다
    useHeard();
    expect(screen.getByText(/PDF 로 만들려면 필수/).textContent).toContain("4칸");   // 계약 기간 · 입주 연 · 월 · 계약 방법
    fireEvent.click(radio("2년"));
    pickMoveIn(2027, 3);
    fireEvent.click(radio("건물주와 직접 계약해요"));
    expect(make.disabled).toBe(false);
    fireEvent.click(make);
    const dialog = await screen.findByRole("dialog", { name: "입점 희망서 PDF 미리보기" });
    const sent = vi.mocked(makeBriefPdf).mock.calls[0][0];
    expect(sent).toMatchObject({ building: "합성빌딩 · 서울 강남구 합성로 1", term: "2년", year: "2027", month: "3", path: "건물주와 직접 계약해요" });
    // 나만 보는 칸 · 참고 값 · 출처는 PDF 로 넘기는 값에 없다
    expect(JSON.stringify(sent)).not.toMatch(/5200|87|35\.2|앞에서 답한 것|Page/);
    expect(within(dialog).getByText(/입점희망서_합성빌딩_2층_201호_20261129\.pdf · 1쪽/)).toBeTruthy();
    expect(within(dialog).getAllByRole("img")).toHaveLength(1);
    expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "닫기 · 고치기" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "컴퓨터에 저장 (PDF)" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(pdf.name));
    expect(saveBriefPdf).toHaveBeenCalledWith(expect.objectContaining({ name: pdf.name }));
    expect(within(dialog).getByRole("status").textContent).toContain("내려받기 폴더에 저장했어요");
    // 네이티브 <dialog>(열림) — 지도 탐색 패널(TrackMapFrame)은 `dialog[open]` 이 있으면 Esc 로 접지 않는다(같은 Esc 에 패널까지 닫히던 실화면 버그)
    expect(dialog.tagName).toBe("DIALOG");
    expect(document.querySelector("dialog[open]")).toBe(dialog);
    // Esc 는 브라우저가 cancel 로 보낸다 — 미리보기만 닫고 「PDF 파일 작성」 버튼으로 초점을 돌려준다
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(make);
  });

  it("저장 창을 닫으면(취소) 저장했다고 말하지 않는다", async () => {
    vi.mocked(makeBriefPdf).mockResolvedValue({ blob: new Blob(["%PDF"]), name: "a.pdf", pages: [new Blob(["x"])] });
    vi.mocked(saveBriefPdf).mockResolvedValue("cancelled");
    const onSaved = vi.fn();
    render(<BriefForm context={context()} onSaved={onSaved} />);
    useHeard();
    fireEvent.click(radio("1년"));
    pickMoveIn(2027, 1);
    fireEvent.click(radio("공인중개사를 통해 계약해요"));
    fireEvent.click(screen.getByRole("button", { name: "입점 희망서 PDF 파일 작성" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "컴퓨터에 저장 (PDF)" }));
    await waitFor(() => expect(saveBriefPdf).toHaveBeenCalledTimes(1));
    expect(onSaved).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole("status")).toBeNull();
  });
});

// 한 페이지씩 보일 때(2026-11-30 · components/step/StepFlow) — `part` 가 단계에 맞는 부분만 보인다. 안 주면 위 테스트들처럼 양식 한 장 전체다.
describe("한 페이지씩 — part", () => {
  const queryInput = (name: string) => screen.queryByRole("textbox", { name });

  it("단계에 맞는 칸만 보인다 — 다른 단계의 칸은 그리지 않고 묶음 머리도 숨긴다", () => {
    const { rerender } = render(<BriefForm context={context()} part="price" />);
    expect(input("보증금(만 원)")).toBeTruthy();
    expect(input("월세(만 원)")).toBeTruthy();
    expect(input("관리비(만 원)")).toBeTruthy();
    expect(queryInput("업종")).toBeNull();
    expect(queryInput("건물·주소")).toBeNull();
    expect(screen.queryByRole("radio", { name: "2년" })).toBeNull();          // 계약 기간은 다음 단계
    expect(screen.queryByRole("button", { name: "비우기" })).toBeNull();                   // 자리를 비우는 단추는 첫 단계에만
    expect(document.querySelector(".bf.is-step")).not.toBeNull();
    rerender(<BriefForm context={context()} part="term" />);
    expect(screen.getByRole("radio", { name: "2년" })).toBeTruthy();
    expect(queryInput("보증금(만 원)")).toBeNull();
    rerender(<BriefForm context={context()} part="shop" />);
    expect(input("업종")).toBeTruthy();
    expect(queryInput("영업 시작 시")).toBeNull();                              // 영업 시간은 「운영」 단계
    rerender(<BriefForm context={context()} part="run" />);
    expect(input("영업 시작 시")).toBeTruthy();
    expect(queryInput("업종")).toBeNull();
    rerender(<BriefForm context={context()} part="work" />);
    expect(input("공사 기간(주)")).toBeTruthy();      // 머리 대신 한 행으로
    expect(document.querySelectorAll('[aria-label="공사 기간(주)"]').length).toBe(1);
  });

  it("단계를 오가도 적은 값 · 채운 출처가 남는다 — 상태는 양식 하나가 쥔다", () => {
    const { rerender } = render(<BriefForm context={context()} part="place" />);
    expect(input("건물·주소").value).toBe("합성빌딩 · 서울 강남구 합성로 1");
    rerender(<BriefForm context={context()} part="price" />);
    useHeard();
    expect(input("보증금(만 원)").value).toBe("3000");
    fireEvent.change(input("월세(만 원)"), { target: { value: "200" } });
    rerender(<BriefForm context={context()} part="place" />);
    expect(input("건물·주소").value).toBe("합성빌딩 · 서울 강남구 합성로 1");
    rerender(<BriefForm context={context()} part="price" />);
    expect(input("월세(만 원)").value).toBe("200");
    expect(screen.getByText("직접 고침")).toBeTruthy();
  });

  it("칸 값이 바뀔 때마다 onValues 로 부모에 알린다", () => {
    const onValues = vi.fn();
    render(<BriefForm context={context()} part="place" onValues={onValues} />);
    expect(onValues.mock.lastCall?.[0]).toMatchObject({ building: "합성빌딩 · 서울 강남구 합성로 1", floor: "2", deposit: "" });
    fireEvent.change(input("건물·주소"), { target: { value: "합성빌딩" } });
    expect(onValues.mock.lastCall?.[0]).toMatchObject({ building: "합성빌딩" });
  });

  it("「이대로 만들까요?」는 필수 10칸을 요약하고 빈 칸은 그 단계로 가는 길을 준다 · 확인 글 · 나만 보는 칸 · PDF 버튼이 여기에 있다", () => {
    const onGoPart = vi.fn();
    render(<BriefForm context={context({ fill: {} })} part="review" onGoPart={onGoPart} />);
    expect(screen.getByRole("list", { name: "필수 칸 요약" }).querySelectorAll("li").length).toBe(10);
    expect(document.querySelectorAll(".bf-review li.is-missing").length).toBe(10);
    expect((screen.getByRole("button", { name: "입점 희망서 PDF 파일 작성" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("list", { name: "확인해 주세요" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "나만 보는 칸" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "자동으로 넣지 않는 값" })).toBeTruthy();
    const goes = screen.getAllByRole("button", { name: /비어 있어요 · 적으러 가기/ });
    fireEvent.click(goes[0]);
    expect(onGoPart).toHaveBeenCalledWith("place");
    // 그 외 단계에는 확인 글 · PDF 버튼이 없다
    cleanup();
    render(<BriefForm context={context()} part="price" />);
    expect(screen.queryByRole("button", { name: "입점 희망서 PDF 파일 작성" })).toBeNull();
    expect(screen.queryByRole("list", { name: "확인해 주세요" })).toBeNull();
  });

  it("PDF 를 만들면 onPdfMade 로 미리보기 단계에 넘기고, 미리보기는 대화상자가 아니라 쪽 그림을 그 자리에 보인다", async () => {
    vi.mocked(makeBriefPdf).mockResolvedValue({ blob: new Blob(["%PDF"]), name: "희망서.pdf", pages: [new Blob(["x"]), new Blob(["y"])] });
    vi.mocked(saveBriefPdf).mockResolvedValue("picked");
    const onPdfMade = vi.fn();
    const onSaved = vi.fn();
    const ui = (part: "price" | "term" | "party" | "review" | "preview") =>
      <BriefForm context={context()} part={part} onPdfMade={onPdfMade} onSaved={onSaved} />;
    const { rerender } = render(ui("price"));
    useHeard();
    rerender(ui("term"));
    fireEvent.click(radio("1년"));
    pickMoveIn(2027, 1);
    rerender(ui("party"));
    fireEvent.click(radio("공인중개사를 통해 계약해요"));
    rerender(ui("review"));
    expect(document.querySelectorAll(".bf-review li.is-missing").length).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: "입점 희망서 PDF 파일 작성" }));
    await waitFor(() => expect(onPdfMade).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("dialog")).toBeNull();            // 대화상자를 열지 않는다
    rerender(ui("preview"));
    expect(screen.getAllByRole("img").map((i) => i.getAttribute("alt"))).toEqual(["입점 희망서 1쪽", "입점 희망서 2쪽"]);
    expect(screen.getByText(/희망서.pdf · 2쪽/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "컴퓨터에 저장 (PDF)" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith("희망서.pdf"));
    expect(screen.getAllByText(/컴퓨터에 저장했어요 — 희망서.pdf/).length).toBeGreaterThan(0);
  });

  it("PDF 를 만들기 전의 미리보기 단계는 돌아가는 길을 준다", () => {
    const onGoPart = vi.fn();
    render(<BriefForm context={context()} part="preview" onGoPart={onGoPart} />);
    expect(screen.getByText(/아직 PDF 를 만들지 않았어요/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "← 이대로 만들까요?로" }));
    expect(onGoPart).toHaveBeenCalledWith("review");
  });
});

// 입주 희망일 · 영업 시작 희망은 달력에서 고른다(2026-12-27 · MoveInCalendar) — 고정한 오늘은 2026-12-27
describe("입주 희망일 달력", () => {
  const day = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
  const period = () => document.querySelector(".bf-cal-period")!.textContent;
  const last = (onValues: ReturnType<typeof vi.fn>) => onValues.mock.lastCall![0];

  it("날을 누르면 연 · 월 · 일이 적히고, 고른 계약 기간만큼 끝나는 날까지 칠한다", () => {
    const onValues = vi.fn();
    render(<BriefForm context={context()} part="term" onValues={onValues} />);
    pickMoveIn(2027, 3, 15);
    expect(last(onValues)).toMatchObject({ year: "2027", month: "3", day: "15" });
    expect(period()).toBe("계약 기간을 고르면 끝나는 날까지 달력에 표시돼요.");
    fireEvent.click(radio("2년"));
    expect(period()).toBe("계약 기간 2027.3.15 ~ 2029.3.14 (2년)");
    expect(day("2027년 3월 15일").getAttribute("aria-pressed")).toBe("true");
    expect(day("2027년 3월 16일").className).toContain("is-range");
    expect(day("2027년 3월 14일").className).not.toContain("is-range");
    fireEvent.change(screen.getByRole("combobox", { name: "달력 연도" }), { target: { value: "2029" } });
    expect(day("2029년 3월 14일").title).toBe("계약이 끝나는 날");
    expect(day("2029년 3월 15일").className).not.toContain("is-range");
    fireEvent.click(radio("5년 이상"));
    expect(period()).toBe("계약 기간 2027.3.15 ~ 2032.3.14 이상 (5년 이상)");
  });

  it("2월 29일에 시작하면 끝나는 날은 그 달의 말일이다(민법 제160조)", () => {
    render(<BriefForm context={context()} part="term" />);
    pickMoveIn(2028, 2, 29);
    fireEvent.click(radio("1년"));
    expect(period()).toBe("계약 기간 2028.2.29 ~ 2029.2.28 (1년)");
  });

  it("지난 날은 잠그고, 며칠인지 모르면 달만 정할 수 있다", () => {
    const onValues = vi.fn();
    render(<BriefForm context={context()} part="term" onValues={onValues} />);
    expect(day("2026년 12월 26일").disabled).toBe(true);
    expect(day("2026년 12월 27일").disabled).toBe(false);
    expect(day("이전 달").disabled).toBe(true);
    fireEvent.click(radio("3년"));
    pickMoveIn(2027, 5);
    expect(last(onValues)).toMatchObject({ year: "2027", month: "5", day: "" });
    expect(period()).toBe("2027년 5월부터 3년 — 끝나는 날은 입주일까지 고르면 보여요.");
  });

  it("영업 시작 희망은 입주일부터 1년 안에서 고르고, 지울 수 있다", () => {
    const onValues = vi.fn();
    render(<BriefForm context={context()} part="term" onValues={onValues} />);
    pickMoveIn(2027, 3, 15);
    fireEvent.click(screen.getByRole("button", { name: /^영업 시작 희망/ }));
    expect(day("2027년 3월 14일").disabled).toBe(true);
    fireEvent.click(day("다음 달"));
    fireEvent.click(day("2027년 4월 1일"));
    expect(last(onValues)).toMatchObject({ year: "2027", month: "3", day: "15", bizMonth: "4", bizDay: "1" });
    expect(day("2027년 4월 1일").getAttribute("aria-pressed")).toBe("true");
    fireEvent.change(screen.getByRole("combobox", { name: "달력 연도" }), { target: { value: "2028" } });
    expect(day("2028년 4월 1일").disabled).toBe(true);
    expect(day("2028년 4월 1일").className).not.toContain("is-biz");
    fireEvent.click(day("영업 시작 희망 지우기"));
    expect(last(onValues)).toMatchObject({ bizMonth: "", bizDay: "" });
  });
});
