/**
 * Plan 「건물주 공유」 — 계약한 자리에 하려는 인테리어 · 시설 이동 · 공사를 건물주가 **미리 알도록** 건네는 사전 안내서(2026-11-29 사용자 지시).
 *
 * 입점 희망서(lib/briefPdf)와 같은 양식 틀·PDF 길을 쓴다. 같은 규칙도 그대로다:
 *   - 브라우저 안에서 PDF 를 만들고, 건물주에게는 창업자가 직접 건넨다 — PlaceOS 가 대신 보내지 않는다(11-29 Proposal 결정).
 *   - 건물주가 볼 칸만 넣는다 — 나만 보는 값(초기 투자 · 월 순익 · 회수기간 · 객단가 · 원가율 · 고정비)과 PlaceOS 의 계산·추정 값은 넣지 않는다(L16).
 *   - 합의가 아니라 **알림**이다 — 공사 범위 · 복구 · 비용 부담은 건물주와 창업자가 직접 정해 계약서 특약에 남긴다. 아래 「건물주 확인」 서명은 읽었다는 표시다.
 */
import { BRIEF_RESTORE, BRIEF_UTIL, BRIEF_WORK, type BriefSection } from "@/lib/briefPdf";

/** 상권 맞춤 인테리어(components/InteriorPlanner)가 위로 올려 주는 값 */
export interface InteriorPlanState {
  industry: string;
  /** 고급화 · 가성비 · 기능중심 */
  strategy: string;
  keywords: string[];
  /** 3D 배치 결과 요약 줄(규칙 배치 — 실측 도면 아님) */
  layout: string[];
  direction: string;
  scope: string;
  reuse: string;
  constraints: string;
}

export const emptyInteriorState = (): InteriorPlanState => ({
  industry: "", strategy: "", keywords: [], layout: [], direction: "", scope: "", reuse: "", constraints: "",
});

/** 화면의 칸 — 모두 문자열(빈 문자열 = 비움) · 고르는 칸은 배열 */
export interface NoticeValues {
  building: string; floor: string; unit: string;
  util: string[]; work: string[]; moves: string;
  weeks: string; start: string; restore: string;
  etc: string; signer: string;
}
export const emptyNotice = (): NoticeValues => ({
  building: "", floor: "", unit: "", util: [], work: [], moves: "", weeks: "", start: "", restore: "", etc: "", signer: "",
});

export const NOTICE_MOVES_MAX = 500;
export const NOTICE_ETC_MAX = 300;

/** 문서 안에서 건물주에게 보이는 글(문구는 화면 · PDF 가 같이 쓴다) */
export const NOTICE_TITLE = "인테리어·시설 사전 안내서";
export const NOTICE_SUBTITLE = "계약한 자리에서 하려는 공사·시설 변경을 건물주가 미리 알도록 건네는 문서예요   ·   PlaceOS 양식";
export const NOTICE_NOTES = [
  "이 안내서는 계약한 자리에서 하려는 인테리어·시설 이동을 건물주가 미리 알도록 하는 문서이며, 공사에 대한 승인·동의를 대신하지 않아요. 공사 범위·원상복구·비용 부담은 건물주와 창업자가 직접 정해 계약서 특약에 적어 두세요.",
  "인테리어 배치는 3D 디지털 트윈에 키워드 규칙으로 놓아 본 개략안이에요. 실측 도면·설계·시공안이 아니고 좌석 수·통로 폭은 예시 값이니, 도면 치수와 피난·소방·설비 기준은 시공 전에 전문가·관할 기관에 확인하세요.",
  "배기·급수·가스·전력 증설처럼 건물 공용 설비를 쓰는 공사는 건물 관리 규약과 이웃 입점사 영향을 먼저 확인하고, 공사 일정이 바뀌면 건물주에게 다시 알려 주세요.",
  "PlaceOS는 부동산 중개를 하지 않으며 중개보수·성사 수수료를 받지 않습니다. 이 문서도 PlaceOS가 대신 보내지 않아요 — 창업자가 건물주에게 직접 건네고, 계약서 검토가 필요하면 변호사·법무사 등 전문가와 상의하세요.",
] as const;

const blank = (s: string, n = 8) => (s.trim() ? s.trim() : "_".repeat(n));
const mark = (on: boolean, label: string) => `${on ? "■" : "□"} ${label}`;

/** Plan 메뉴 설정에서 건물주가 알아야 하는 것만(이름) — 객단가 · 원가율 · 고정비는 나만 보는 값이라 받지 않는다 */
export interface NoticeMenu { menuNames: string[]; equipment: string[]; ownership: "independent" | "franchise" | null }

/** 화면의 칸 → PDF 에 그릴 줄(입점 희망서와 같은 칸 나눔) */
export function noticePdfModel(v: NoticeValues, interior: InteriorPlanState, menu: NoticeMenu): BriefSection[] {
  const many = (cur: string[], label: string) => mark(cur.includes(label), label);
  const keywords = interior.keywords.length ? interior.keywords.map((k) => `#${k}`).join(" ") : "아직 정하지 않았어요";
  return [
    { title: "① 계약한 자리", sub: "어느 공실에서 하는 공사인지 바로 알 수 있게 적어요", rows: [
      ["건물·주소", blank(v.building, 44)],
      ["층·호실", [`${blank(v.floor, 5)} 층`, `${blank(v.unit, 5)} 호`]],
    ] },
    { title: "② 인테리어 계획", sub: "상권·업종에 맞춰 PlaceOS 에서 그려 본 개략안이에요", rows: [
      ["업종·방향", `업종  ${blank(interior.industry, 12)}          가격대 방향  ${blank(interior.strategy, 6)}          디자인 방향  ${blank(interior.direction, 4)}`],
      ["공간 구성", keywords],
      ["배치 요약", interior.layout.length ? interior.layout.join(" / ") : "3D 배치를 아직 만들지 않았어요"],
      ["공사 범위", `${blank(interior.scope, 4)}          기존 내부 화장실  ${blank(interior.reuse, 4)}`],
      ["보존할 구조·제약", interior.constraints.trim() || "__________________________        예: 출입구·기둥·채광·주방 위치"],
    ] },
    { title: "③ 시설 이동·변경", sub: "건물에 손대는 범위예요 — 하는 것만 표시해요", right: `공사  약 ${blank(v.weeks, 4)} 주`, rows: [
      ["필요 설비", BRIEF_UTIL.map((t) => many(v.util, t))],
      ["공사·간판", BRIEF_WORK.map((t) => many(v.work, t))],
      ["이동·변경 시설", v.moves.trim() || "__________________________        예: 칸막이 철거 · 화장실 위치 이동 · 주방 바닥 방수"],
    ] },
    { title: "④ 들여놓는 것", sub: "가게 운영에 쓰는 설비·장비예요 — 매출·비용은 적지 않아요", rows: [
      ["주로 파는 것", menu.menuNames.length ? menu.menuNames.slice(0, 4).join(" · ") : "__________________________"],
      ["운영 형태", menu.ownership ? (menu.ownership === "franchise" ? "가맹점" : "개인 매장") : "__________"],
      ["들여놓는 장비", menu.equipment.length ? menu.equipment.slice(0, 8).join(" · ") : "__________________________"],
    ] },
    { title: "⑤ 일정·원상복구", sub: "건물주와 계약서 특약으로 정해요", rows: [
      ["공사 시작 희망", blank(v.start, 24)],
      ["원상복구", BRIEF_RESTORE.map((t) => mark(v.restore === t, t)).join("      ")],
    ] },
    { title: "⑥ 기타 사항", sub: "", free: v.etc.trim(), rows: [] },
  ];
}

const stamp = (d: Date) => `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;

/** 저장할 파일 이름 — 「인테리어시설_사전안내서_{건물}_{층}층_{YYYYMMDD}.pdf」 */
export function noticePdfName(v: NoticeValues, date = new Date()): string {
  const bld = v.building.split("·")[0].replace(/\s+/g, "").replace(/[\\/:*?"<>|]/g, "").slice(0, 40);
  const where = [bld, v.floor.trim() && `${v.floor.trim()}층`].filter(Boolean).join("_");
  return `인테리어시설_사전안내서_${where ? `${where}_` : ""}${stamp(date)}.pdf`;
}

/** 건물 · 층 말고 건물주가 알아야 하는 것이 하나라도 있나 — 빈 안내서를 만들지 않게 */
export function noticeHasContent(v: NoticeValues, interior: InteriorPlanState): boolean {
  return interior.keywords.length > 0 || interior.layout.length > 0 || v.util.length > 0 || v.work.length > 0 || !!v.moves.trim();
}

export { BRIEF_UTIL as NOTICE_UTIL, BRIEF_WORK as NOTICE_WORK, BRIEF_RESTORE as NOTICE_RESTORE };
