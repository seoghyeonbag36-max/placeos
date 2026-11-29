/**
 * Proposal 「입점 희망서 작성」(2026-11-29) — 빈칸만 채우고 칸마다 출처 · PlaceOS 가 계산한 값은 넣지 않는다(L16) ·
 * 필수 칸이 차야 PDF · 미리본 뒤 저장 · 계정 이메일은 켤 때만. PDF 그리기(캔버스)는 jsdom 에 없어 가짜로 바꾼다 — 실제 쪽은 실화면 몫.
 * 아래 건물 · 주소 · 금액은 테스트 전용 합성값이다.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import BriefForm, { type BriefContext } from "./BriefForm";
import { makeBriefPdf, saveBriefPdf } from "@/lib/briefPdf";
import type { PlanSummary } from "@/lib/planSummary";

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
const fill = () => fireEvent.click(screen.getByRole("button", { name: "입점 희망서 작성 — PlaceOS 에 입력한 정보로 채우기" }));

beforeEach(() => {
  // jsdom 에는 Blob 주소가 없다
  Object.defineProperty(URL, "createObjectURL", { configurable: true, writable: true, value: vi.fn(() => `blob:mock-${Math.random()}`) });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, writable: true, value: vi.fn() });
});
afterEach(() => cleanup());

describe("입점 희망서 작성", () => {
  it("빈칸만 채우고 칸마다 출처를 붙인다 — 이미 적은 칸은 그대로 둔다", () => {
    render(<BriefForm context={context()} />);
    fireEvent.change(input("월세(만 원)"), { target: { value: "200" } });
    fill();
    expect(input("건물·주소").value).toBe("합성빌딩 · 서울 강남구 합성로 1");
    expect(input("층").value).toBe("2");
    expect(input("호실").value).toBe("201");
    expect(input("보증금(만 원)").value).toBe("3000");
    expect(input("월세(만 원)").value).toBe("200");
    expect(input("주로 파는 것").value).toBe("아메리카노");
    expect(radio("예비 창업자").checked).toBe(true);
    expect(radio("개인 매장").checked).toBe(true);
    const summary = screen.getByText(/칸을 PlaceOS 에 입력한 정보로 채웠어요/);
    expect(summary.textContent).toContain("8칸");
    expect(summary.textContent).toContain("흐름 답변 3");
    expect(summary.textContent).toContain("이미 적은 1칸은 그대로 뒀어요");
    const place = screen.getByRole("region", { name: "① 계약하고 싶은 자리" });
    expect(within(place).getAllByText("Page · 고른 자리").length).toBeGreaterThan(0);
    expect(within(place).getByText("Page · 건물주가 적은 값")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "② 희망 임대 조건" })).getByText("흐름 답변")).toBeTruthy();
  });

  it("PlaceOS 가 계산한 값 · 건물주가 매물에 적은 금액은 칸에 넣지 않고 참고로만 보인다(L16)", () => {
    render(<BriefForm context={context()} />);
    fill();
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

  it("「채운 값 되돌리기」는 고치지 않은 칸만 지우고, 고친 칸은 「직접 고침」으로 남는다", () => {
    render(<BriefForm context={context()} />);
    fill();
    fireEvent.change(input("건물·주소"), { target: { value: "합성빌딩 본관" } });
    const place = screen.getByRole("region", { name: "① 계약하고 싶은 자리" });
    expect(within(place).getByText("직접 고침")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "채운 값 되돌리기" }));
    expect(input("건물·주소").value).toBe("합성빌딩 본관");
    expect(input("층").value).toBe("");
    expect(input("보증금(만 원)").value).toBe("");
    expect(radio("예비 창업자").checked).toBe(false);
    expect((screen.getByRole("textbox", { name: "객단가" }) as HTMLInputElement).value).toBe("");
  });

  it("계정 이메일은 「계정 이메일 넣기」를 켤 때만 연락처에 넣고, 끄면 뺀다", () => {
    render(<BriefForm context={context({ accountEmail: "founder@example.test" })} />);
    fill();
    expect(input("연락처").value).toBe("");
    fireEvent.click(screen.getByRole("checkbox", { name: "계정 이메일 넣기" }));
    expect(input("연락처").value).toBe("founder@example.test");
    expect(within(screen.getByRole("region", { name: "⑤ 계약하는 사람" })).getByText("계정")).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox", { name: "계정 이메일 넣기" }));
    expect(input("연락처").value).toBe("");
  });

  it("PlaceOS 에 입력한 정보가 없으면 그렇게 말하고 아무 칸도 채우지 않는다", () => {
    render(<BriefForm context={{ fill: {}, accountEmail: null, listing: null, plan: null }} />);
    fill();
    expect(screen.getByText(/아직 PlaceOS 에 입력한 정보가 없어요/)).toBeTruthy();
    expect((screen.getAllByRole("textbox") as HTMLInputElement[]).every((i) => i.value === "")).toBe(true);
    expect(screen.getByRole("region", { name: "자동으로 넣지 않는 값" }).textContent).toContain("Plan 에서 메뉴 · 고정비를 적으면");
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
    expect(screen.getByText(/PDF 로 만들려면 필수/).textContent).toContain("10칸");
    fill();
    expect(screen.getByText(/PDF 로 만들려면 필수/).textContent).toContain("4칸");   // 계약 기간 · 입주 연 · 월 · 계약 방법
    fireEvent.click(radio("2년"));
    fireEvent.change(input("입주 희망 연도"), { target: { value: "2027" } });
    fireEvent.change(input("입주 희망 월"), { target: { value: "3" } });
    fireEvent.click(radio("건물주와 직접 계약해요"));
    expect(make.disabled).toBe(false);
    fireEvent.click(make);
    const dialog = await screen.findByRole("dialog", { name: "입점 희망서 PDF 미리보기" });
    const sent = vi.mocked(makeBriefPdf).mock.calls[0][0];
    expect(sent).toMatchObject({ building: "합성빌딩 · 서울 강남구 합성로 1", term: "2년", year: "2027", month: "3", path: "건물주와 직접 계약해요" });
    // 나만 보는 칸 · 참고 값 · 출처는 PDF 로 넘기는 값에 없다
    expect(JSON.stringify(sent)).not.toMatch(/5200|87|35\.2|흐름 답변|Page ·/);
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
    fill();
    fireEvent.click(radio("1년"));
    fireEvent.change(input("입주 희망 연도"), { target: { value: "2027" } });
    fireEvent.change(input("입주 희망 월"), { target: { value: "1" } });
    fireEvent.click(radio("공인중개사를 통해 계약해요"));
    fireEvent.click(screen.getByRole("button", { name: "입점 희망서 PDF 파일 작성" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "컴퓨터에 저장 (PDF)" }));
    await waitFor(() => expect(saveBriefPdf).toHaveBeenCalledTimes(1));
    expect(onSaved).not.toHaveBeenCalled();
    expect(within(dialog).queryByRole("status")).toBeNull();
  });
});
