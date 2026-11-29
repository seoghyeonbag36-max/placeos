/**
 * 입점 희망서 PDF(2026-11-29) — 양식 모델 · 파일 이름 · 줄 나눔 · PDF 파일 구조.
 * 캔버스 그리기(drawBriefPages)는 jsdom 에 캔버스가 없어 실화면(Playwright) 몫이다.
 */
import { describe, expect, it } from "vitest";
import {
  BRIEF_FREE_YES, BRIEF_NOTES, BRIEF_REQUIRED, briefMissing, briefPdfModel, briefPdfName, buildPdf, emptyBrief, wrapText,
  type BriefValues,
} from "./briefPdf";

const filled = (): BriefValues => ({
  ...emptyBrief(),
  building: "가로수빌딩 · 서울 강남구 신사동 1", floor: "2", unit: "201", area: "66.1",
  deposit: "3000", rent: "250", term: "2년", year: "2027", month: "3",
  industry: "카페", sells: "커피 · 디저트", own: "개인 매장", free: BRIEF_FREE_YES, freeMonths: "1",
  noise: ["냄새·연기"], util: ["배기(후드·덕트)", "급수·배수"], party: "예비 창업자", path: "건물주와 직접 계약해요",
  etc: "공사 전에 현장을 같이 보고 싶어요",
});

/** 모델의 모든 글을 한 줄로 — 칸 배치와 무관하게 「무엇이 들어갔나」를 본다 */
const allText = (v: BriefValues) => briefPdfModel(v).flatMap((s) => [s.title, s.sub, s.right ?? "", s.free ?? "",
  ...s.rows.flatMap(([label, value]) => [label, ...(Array.isArray(value) ? value.map((c) => (Array.isArray(c) ? c[0] : c)) : [value])])]).join("\n");

describe("입점 희망서 양식", () => {
  it("빈 양식은 필수 칸이 모두 빠져 있고, 채우면 하나도 안 빠진다", () => {
    expect(briefMissing(emptyBrief())).toEqual(BRIEF_REQUIRED);
    expect(briefMissing(filled())).toEqual([]);
    expect(briefMissing({ ...filled(), rent: "  " })).toEqual(["rent"]);
  });

  it("고른 선택지는 ■, 안 고른 것은 □ — 화면과 PDF 가 같은 선택지 문구를 쓴다", () => {
    const text = allText(filled());
    expect(text).toContain("■ 2년");
    expect(text).toContain("□ 1년");
    expect(text).toContain(`■ ${BRIEF_FREE_YES}`);
    expect(text).toContain("■ 냄새·연기");
    expect(text).toContain("□ 음악·소음");
    expect(text).toContain("■ 예비 창업자");
    expect(text).toContain("보증금  3,000 만 원");
    expect(text).toContain("공사 전에 현장을 같이 보고 싶어요");
  });

  it("비운 칸은 손으로 쓸 밑줄로 남고, 한/글 양식의 여섯 묶음 순서를 지킨다", () => {
    const model = briefPdfModel(emptyBrief());
    expect(model.map((s) => s.title)).toEqual(["① 계약하고 싶은 자리", "② 희망 임대 조건", "③ 들어올 가게", "④ 설비·공사", "⑤ 계약하는 사람", "⑥ 기타 사항"]);
    expect(allText(emptyBrief())).toContain("보증금  ________ 만 원");
    expect(model[3].right).toBe("공사  약 ____ 주");
    expect(model[5].free).toBe("");
  });

  it("건물주에게 건네는 문서라 수수료 · 중개 고지는 부정문으로만 싣는다(직거래 연결 규칙)", () => {
    expect(BRIEF_NOTES[3]).toContain("부동산 중개를 하지 않으며 중개보수·성사 수수료를 받지 않습니다");
    expect(allText(filled())).not.toMatch(/권리금|신용|점수/);
  });

  it("파일 이름은 건물 · 층 · 호 · 날짜이고 파일 이름에 못 쓰는 글자는 뺀다", () => {
    const date = new Date(2026, 10, 29);
    expect(briefPdfName(filled(), date)).toBe("입점희망서_가로수빌딩_2층_201호_20261129.pdf");
    expect(briefPdfName({ ...emptyBrief(), building: 'A/B:"빌딩" · 주소' }, date)).toBe("입점희망서_AB빌딩_20261129.pdf");
    expect(briefPdfName(emptyBrief(), date)).toBe("입점희망서_20261129.pdf");
  });
});

describe("줄 나눔", () => {
  const measure = (s: string) => s.length;   // 한 글자 = 1
  it("띄어쓰기 단위로 나누고, 칸보다 긴 낱말은 글자 단위로 자른다", () => {
    expect(wrapText(measure, "가나 다라 마바", 5)).toEqual(["가나 다라", "마바"]);
    expect(wrapText(measure, "가나다라마바사", 3)).toEqual(["가나다", "라마바", "사"]);
    expect(wrapText(measure, "", 5)).toEqual([""]);
  });
});

describe("PDF 파일", () => {
  /** JPEG 머리 · 꼬리만 있는 가짜 그림(쪽 객체의 길이 · 오프셋만 본다) */
  const jpeg = (n: number) => ({ bytes: new Uint8Array([0xff, 0xd8, ...new Array(n).fill(7), 0xff, 0xd9]), width: 1680, height: 2376 });

  it("쪽마다 JPEG 그림 하나를 A4 에 담고, xref 오프셋이 각 객체를 가리킨다", async () => {
    const blob = buildPdf([jpeg(40), jpeg(10)], "입점 희망서", new Date(2026, 10, 29, 9, 5, 7));
    expect(blob.type).toBe("application/pdf");
    // jsdom 의 Blob 에는 arrayBuffer() 가 없다 — FileReader 로 읽는다(브라우저는 둘 다 된다)
    const bytes = await new Promise<Uint8Array>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(new Uint8Array(r.result as ArrayBuffer));
      r.onerror = () => reject(r.error);
      r.readAsArrayBuffer(blob);
    });
    const text = new TextDecoder("latin1").decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Type /Pages /Kids [4 0 R 7 0 R] /Count 2");
    expect(text.match(/\/Filter \/DCTDecode/g)).toHaveLength(2);
    expect(text).toContain("/MediaBox [0 0 595.28 841.89]");
    expect(text).toContain("/CreationDate (D:20261129090507)");
    // 제목은 UTF-16BE 16진수(한글 그대로)
    expect(text).toContain("/Title <FEFFC785C8100020D76CB9DDC11C>");
    const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)![1]);
    expect(text.slice(startxref, startxref + 4)).toBe("xref");
    const table = text.slice(startxref).split("\n").slice(3, 3 + 9);
    table.forEach((line, i) => {
      const off = Number(line.slice(0, 10));
      expect(text.slice(off, off + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`);
    });
    expect(text).toContain("trailer\n<< /Size 10 /Root 1 0 R /Info 3 0 R >>");
  });
});
