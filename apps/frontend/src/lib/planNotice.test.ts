/**
 * Plan 「건물주 공유」 사전 안내서(2026-11-29) — 양식 모델 · 파일 이름 · 건물주에게 보이지 않아야 할 값.
 * 캔버스 그리기는 jsdom 에 없어 실화면 몫이다. 아래 건물 · 메뉴 · 장비 이름은 테스트 전용 합성값이다.
 */
import { describe, expect, it } from "vitest";
import {
  NOTICE_NOTES, emptyInteriorState, emptyNotice, noticeHasContent, noticePdfModel, noticePdfName,
  type InteriorPlanState, type NoticeMenu, type NoticeValues,
} from "./planNotice";

const interior = (over: Partial<InteriorPlanState> = {}): InteriorPlanState => ({
  ...emptyInteriorState(), industry: "카페", strategy: "가성비", keywords: ["우드톤", "창가자리"],
  layout: ["좌석 18석", "통로 1.0m"], direction: "기본", scope: "부분 공사 · 바닥과 천장 유지", reuse: "유지 희망 · 현장 확인 필요",
  constraints: "출입구 위치는 그대로", ...over,
});
const menu: NoticeMenu = { menuNames: ["아메리카노", "라떼"], equipment: ["에스프레소 머신", "제빙기"], ownership: "independent" };
const values = (over: Partial<NoticeValues> = {}): NoticeValues => ({
  ...emptyNotice(), building: "합성빌딩 · 서울 강남구 합성로 1", floor: "2", unit: "201",
  util: ["배기(후드·덕트)"], work: ["내부 마감만"], moves: "칸막이 철거", weeks: "4", start: "2027년 1월 첫째 주",
  restore: "계약이 끝나면 원래대로 돌려놓을게요", etc: "공사 전에 현장을 같이 보고 싶어요", signer: "합성 창업자", ...over,
});
const allText = (v: NoticeValues, i: InteriorPlanState, m = menu) => noticePdfModel(v, i, m).flatMap((s) => [s.title, s.sub, s.right ?? "", s.free ?? "",
  ...s.rows.flatMap(([label, value]) => [label, ...(Array.isArray(value) ? value.map((c) => (Array.isArray(c) ? c[0] : c)) : [value])])]).join("\n");

describe("건물주 사전 안내서 양식", () => {
  it("여섯 묶음 순서를 지키고, 정한 인테리어 · 시설 · 장비가 들어간다", () => {
    const model = noticePdfModel(values(), interior(), menu);
    expect(model.map((s) => s.title)).toEqual(["① 계약한 자리", "② 인테리어 계획", "③ 시설 이동·변경", "④ 들여놓는 것", "⑤ 일정·원상복구", "⑥ 기타 사항"]);
    const text = allText(values(), interior());
    expect(text).toContain("#우드톤 #창가자리");
    expect(text).toContain("좌석 18석 / 통로 1.0m");
    expect(text).toContain("가격대 방향  가성비");
    expect(text).toContain("■ 배기(후드·덕트)");
    expect(text).toContain("□ 급수·배수");
    expect(text).toContain("■ 내부 마감만");
    expect(text).toContain("칸막이 철거");
    expect(text).toContain("에스프레소 머신 · 제빙기");
    expect(text).toContain("■ 계약이 끝나면 원래대로 돌려놓을게요");
    expect(model[2].right).toBe("공사  약 4 주");
    expect(model[5].free).toBe("공사 전에 현장을 같이 보고 싶어요");
  });

  it("정하지 않은 칸은 손으로 쓸 밑줄이나 「아직 정하지 않았어요」로 남기고 지어내 채우지 않는다", () => {
    const text = allText(emptyNotice(), emptyInteriorState(), { menuNames: [], equipment: [], ownership: null });
    expect(text).toContain("아직 정하지 않았어요");
    expect(text).toContain("3D 배치를 아직 만들지 않았어요");
    expect(text).toContain("건물·주소");
    expect(text).toContain("________");
    expect(noticePdfModel(emptyNotice(), emptyInteriorState(), { menuNames: [], equipment: [], ownership: null })[2].right).toBe("공사  약 ____ 주");
  });

  it("건물주에게 가는 문서에 나만 보는 값(투자 · 순익 · 회수기간 · 객단가 · 원가율 · 고정비 · 권리금)이 없다 — 이름만 받는다", () => {
    const text = allText(values(), interior());
    for (const hidden of ["초기 투자", "월 순익", "회수기간", "객단가", "원가율", "고정비", "권리금", "본전"]) expect(text, hidden).not.toContain(hidden);
    // 안내 글도 마찬가지로 금액을 싣지 않는다(권리금 · 임대료는 계약서에서 당사자끼리)
    expect(NOTICE_NOTES.join("\n")).not.toContain("권리금");
  });

  it("안내서는 PlaceOS 가 대신 보내지 않고 수수료를 받지 않는다고 적고, 공사 승인을 대신하지 않는다고 적는다", () => {
    const notes = NOTICE_NOTES.join("\n");
    expect(notes).toContain("PlaceOS는 부동산 중개를 하지 않으며 중개보수·성사 수수료를 받지 않습니다");
    expect(notes).toContain("PlaceOS가 대신 보내지 않아요");
    expect(notes).toContain("승인·동의를 대신하지 않아요");
  });

  it("파일 이름은 건물 · 층 · 작성일을 담고 파일 이름에 못 쓰는 글자는 뺀다", () => {
    const name = noticePdfName(values({ building: "합성/빌딩: 별관 · 주소", floor: "2" }), new Date(2026, 10, 29));
    expect(name).toBe("인테리어시설_사전안내서_합성빌딩별관_2층_20261129.pdf");
    expect(noticePdfName(emptyNotice(), new Date(2026, 10, 29))).toBe("인테리어시설_사전안내서_20261129.pdf");
  });

  it("건물주가 알아야 할 것(키워드 · 배치 · 설비 · 공사 · 옮길 시설)이 하나도 없으면 빈 안내서로 본다", () => {
    expect(noticeHasContent(emptyNotice(), emptyInteriorState())).toBe(false);
    expect(noticeHasContent(emptyNotice(), interior({ keywords: ["우드톤"] }))).toBe(true);
    expect(noticeHasContent(emptyNotice(), interior({ keywords: [], layout: ["좌석 18석"] }))).toBe(true);
    expect(noticeHasContent(values({ util: [], work: [], moves: "  " }), emptyInteriorState())).toBe(false);
    expect(noticeHasContent(values({ util: ["가스"], work: [], moves: "" }), emptyInteriorState())).toBe(true);
  });
});
