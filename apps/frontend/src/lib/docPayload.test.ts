/** 건물주에게 전하는 문서의 화면용 줄 — 채운 칸만 · 나만 보는 값이 없다 · 서버 한도 안 (2026-11-30). 값은 합성이다. */
import { describe, expect, it } from "vitest";
import { emptyBrief, type BriefValues } from "@/lib/briefPdf";
import { briefDocPayload, noticeDocPayload } from "@/lib/docPayload";
import { emptyInteriorState, emptyNotice } from "@/lib/planNotice";

const filled = (): BriefValues => ({ ...emptyBrief(), building: "합성빌딩 · 합성로 1", floor: "2", unit: "201", area: "66", deposit: "3000", rent: "250", term: "2년",
  year: "2027", month: "3", industry: "카페", sells: "아메리카노", own: "개인 매장", party: "예비 창업자", name: "합성 창업자", contact: "synthetic@example.com",
  path: "건물주와 직접 계약해요", util: ["배기(후드·덕트)"], etc: "공사 전에 현장을 같이 보고 싶어요" });

describe("입점 희망서 문서", () => {
  it("채운 칸만 글로 나가고 빈 쪽은 없다", () => {
    const p = briefDocPayload(filled());
    expect(p.title).toBe("입점 희망서");
    const flat = Object.fromEntries(p.sections.flatMap((s) => s.rows.map((r) => [r.label, r.value])));
    expect(flat["건물·주소"]).toBe("합성빌딩 · 합성로 1");
    expect(flat["층·호실"]).toBe("2층 201호");
    expect(flat["보증금"]).toBe("3000만원");
    expect(flat["입주 희망"]).toBe("2027년 3월부터");
    expect(flat["필요 설비"]).toBe("배기(후드·덕트)");
    expect(flat["계약 방법"]).toBe("건물주와 직접 계약해요");
    // 인쇄 양식의 ■ □ 표시 · 밑줄 빈칸이 화면 글에 섞이지 않는다
    expect(JSON.stringify(p)).not.toMatch(/[■□]|_{3,}/);
    expect(p.sections.every((s) => s.rows.length > 0)).toBe(true);
    expect(briefDocPayload(emptyBrief()).sections).toEqual([]);
  });

  it("나만 보는 값은 양식 칸에 없으므로 문서에도 없다", () => {
    const text = JSON.stringify(briefDocPayload(filled()));
    expect(text).not.toMatch(/객단가|원가율|고정비|순익|회수기간|본전|초기 투자/);
  });

  it("서버 한도(값 700자 · 칸 이름 40자 · 쪽 제목 60자 · 쪽당 24칸 · 쪽 8장)를 넘지 않는다", () => {
    const p = briefDocPayload({ ...filled(), etc: "가".repeat(5000), permit: "나".repeat(5000) });
    expect(p.sections.length).toBeLessThanOrEqual(8);
    for (const s of p.sections) {
      expect(s.title.length).toBeLessThanOrEqual(60);
      expect(s.rows.length).toBeLessThanOrEqual(24);
      for (const r of s.rows) { expect(r.label.length).toBeLessThanOrEqual(40); expect(r.value.length).toBeLessThanOrEqual(700); }
    }
  });
});

describe("인테리어·시설 사전 안내서 문서", () => {
  it("건물주가 알 것만 — 자리 · 인테리어 · 시설 · 장비 · 일정 · 원상복구, 매출 · 비용 · 계산 값은 없다", () => {
    const v = { ...emptyNotice(), building: "합성빌딩", floor: "2", util: ["배기(후드·덕트)"], moves: "칸막이 철거", weeks: "4", restore: "계약이 끝나면 원래대로 돌려놓을게요", signer: "합성 창업자" };
    const interior = { ...emptyInteriorState(), industry: "카페", strategy: "가성비", keywords: ["아늑한"], layout: ["좌석 18석"] };
    const p = noticeDocPayload(v, interior, { menuNames: ["아메리카노"], equipment: ["에스프레소 머신"], ownership: "independent" });
    const flat = Object.fromEntries(p.sections.flatMap((s) => s.rows.map((r) => [r.label, r.value])));
    expect(p.title).toBe("인테리어·시설 사전 안내서");
    expect(flat["옮기거나 바꾸는 시설"]).toBe("칸막이 철거");
    expect(flat["공사 기간"]).toBe("약 4주");
    expect(flat["들여놓는 장비"]).toBe("에스프레소 머신");
    expect(flat["공간 구성"]).toBe("#아늑한");
    expect(JSON.stringify(p)).not.toMatch(/객단가|원가율|고정비|순익|회수기간|본전|초기 투자|[■□]/);
  });
});
