/**
 * 건물주에게 전하는 문서(Proposal · Plan)의 **화면용 줄** — 양식 값 → `{ 제목, 쪽[{ 제목, 칸[{ 이름, 값 }] }] }` (2026-11-30 · 화면설계서 7판).
 *
 * PDF 모델(lib/briefPdf · planNotice)은 인쇄 양식이라 ■ □ 표시와 빈칸 밑줄이 섞여 있다. 화면에는 **채운 칸만** 글로 보낸다 —
 * 서버(services/direct_documents)는 이 줄의 모양과 크기만 본다. 양식이 이미 지킨 규칙을 그대로 따른다:
 *   · 건물주가 볼 칸만 — 나만 보는 값(투자 · 순익 · 회수기간 · 객단가 · 원가율 · 고정비)과 PlaceOS 계산·추정 값은 넣지 않는다(L16).
 *   · 연락처 · 이름은 창업자가 이 문서에 적은 것만 — 계정 이메일을 몰래 붙이지 않는다.
 */
import { BRIEF_FREE_YES, type BriefValues } from "@/lib/briefPdf";
import type { InteriorPlanState, NoticeMenu, NoticeValues } from "@/lib/planNotice";

export interface DocRow { label: string; value: string }
export interface DocSection { title: string; sub: string; rows: DocRow[] }
export interface DocPayload { title: string; sections: DocSection[] }

const t = (s: string) => s.trim();
const man = (s: string) => (t(s) ? `${t(s)}만원` : "");
const list = (a: string[]) => a.filter(Boolean).join(" · ");

/** 칸이 하나도 없는 쪽은 뺀다(서버가 빈 쪽을 받지 않는다) */
function build(title: string, sections: { title: string; sub: string; rows: [string, string][] }[]): DocPayload {
  return {
    title,
    sections: sections
      .map((s) => ({ title: s.title, sub: s.sub, rows: s.rows.filter(([, value]) => t(value)).map(([label, value]) => ({ label, value: t(value).slice(0, 700) })) }))
      .filter((s) => s.rows.length > 0),
  };
}

export function briefDocPayload(v: BriefValues): DocPayload {
  const move = [t(v.year) && `${t(v.year)}년`, t(v.month) && `${t(v.month)}월`, t(v.day) && `${t(v.day)}일`].filter(Boolean).join(" ");
  const hours = t(v.open) || t(v.close) ? `${t(v.open) || "—"}시 ~ ${t(v.close) || "—"}시` : "";
  return build("입점 희망서", [
    { title: "① 계약하고 싶은 자리", sub: "건물주가 어느 공실인지 바로 알 수 있게 적었어요", rows: [
      ["건물·주소", v.building],
      ["층·호실", [t(v.floor) && `${t(v.floor)}층`, t(v.unit) && `${t(v.unit)}호`].filter(Boolean).join(" ")],
      ["전용 면적", t(v.area) ? `${t(v.area)}㎡` : ""],
    ] },
    { title: "② 희망 임대 조건", sub: "창업자가 바라는 조건이에요 — 최종 조건은 건물주와 함께 정해요", rows: [
      ["보증금", man(v.deposit)], ["월세", man(v.rent) && `${man(v.rent)}${t(v.vat) ? ` (부가세 ${t(v.vat)})` : ""}`], ["관리비", man(v.maint)],
      ["계약 기간", v.term], ["입주 희망", move && `${move}부터`],
      ["영업 시작 희망", t(v.bizMonth) ? `${t(v.bizMonth)}월${t(v.bizDay) ? ` ${t(v.bizDay)}일` : ""}` : ""],
      ["무상 임대", v.free === BRIEF_FREE_YES ? `필요해요${t(v.freeMonths) ? ` (${t(v.freeMonths)}개월 협의)` : ""}` : v.free],
    ] },
    { title: "③ 들어올 가게", sub: "건물 용도와 이웃 입점사에 맞는지 보는 정보예요", rows: [
      ["업종", v.industry], ["주로 파는 것", v.sells], ["운영 형태", list([v.own, v.brand])],
      ["영업 시간", list([hours, v.late ? "밤 10시 넘어서도 영업" : "", t(v.off) && `쉬는 날 ${t(v.off)}`])],
      ["냄새·소음", list(v.noise)], ["신고·허가", v.permit],
    ] },
    { title: "④ 설비·공사", sub: "건물에 손대는 범위예요", rows: [
      ["필요 설비", list(v.util)], ["공사·간판", list(v.work)], ["공사 기간", t(v.weeks) ? `약 ${t(v.weeks)}주` : ""], ["원상복구", v.restore],
    ] },
    { title: "⑤ 계약하는 사람", sub: "창업자가 이 문서에 적은 정보예요", rows: [
      ["계약 주체", list([v.party, v.company])], ["이름", v.name], ["연락처", v.contact], ["계약 방법", v.path],
    ] },
    { title: "⑥ 기타 사항", sub: "", rows: [["하고 싶은 말", v.etc]] },
  ]);
}

export function noticeDocPayload(v: NoticeValues, interior: InteriorPlanState, menu: NoticeMenu): DocPayload {
  return build("인테리어·시설 사전 안내서", [
    { title: "① 계약한 자리", sub: "어느 공실에서 하는 공사인지", rows: [
      ["건물·주소", v.building], ["층·호실", [t(v.floor) && `${t(v.floor)}층`, t(v.unit) && `${t(v.unit)}호`].filter(Boolean).join(" ")],
    ] },
    { title: "② 인테리어 계획", sub: "상권·업종에 맞춰 PlaceOS 에서 그려 본 개략안이에요 — 실측 도면이 아니에요", rows: [
      ["업종·방향", list([interior.industry, interior.strategy && `가격대 ${interior.strategy}`, interior.direction && `디자인 ${interior.direction}`])],
      ["공간 구성", interior.keywords.map((k) => `#${k}`).join(" ")], ["배치 요약", interior.layout.join(" / ")],
      ["공사 범위", list([interior.scope, interior.reuse && `기존 내부 화장실 ${interior.reuse}`])], ["보존할 구조·제약", interior.constraints],
    ] },
    { title: "③ 시설 이동·변경", sub: "건물에 손대는 범위예요", rows: [
      ["필요 설비", list(v.util)], ["공사·간판", list(v.work)], ["옮기거나 바꾸는 시설", v.moves], ["공사 기간", t(v.weeks) ? `약 ${t(v.weeks)}주` : ""],
    ] },
    { title: "④ 들여놓는 것", sub: "매출 · 비용은 넣지 않아요", rows: [
      ["주로 파는 것", menu.menuNames.slice(0, 4).join(" · ")], ["운영 형태", menu.ownership ? (menu.ownership === "franchise" ? "가맹점" : "개인 매장") : ""],
      ["들여놓는 장비", menu.equipment.slice(0, 8).join(" · ")],
    ] },
    { title: "⑤ 일정·원상복구", sub: "건물주와 계약서 특약으로 정해요", rows: [["공사 시작 희망", v.start], ["원상복구", v.restore]] },
    { title: "⑥ 기타 사항", sub: "", rows: [["더 알리고 싶은 것", v.etc], ["작성자", v.signer]] },
  ]);
}
