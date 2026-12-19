/** 랜딩 「#how」의 질문 — PpppSection(목록) · Hero(「Workflow」 칸) · SiteFooter(「세 가지 질문」 링크)가 같이 쓴다 */
import type { ComponentType } from "react";
import { IconDoc, IconKey, IconPin, IconSpark } from "@/components/TrackIcons";
import { visibleTracks } from "@/lib/screenFlags";

type Track = "platform" | "page" | "proposal" | "posting";

/** 네 질문 — 지도 탐색 레일과 같은 순서(Platform → Page → Proposal → Plan). 순서를 바꾸지 말 것.
 *  2026-11-22 사용자 정의로 문구를 옮겼다 — 창업자와 건물주가 같은 단계를 각자의 자리에서 쓴다(docs/decision-pppp-owner-founder-2026-11-22.md).
 *  2026-11-29 사용자 지시로 넷이 됐다 — 입점 희망서(Proposal · 새로)를 Page 와 계산 사이에 두고, 그전 Proposal(계산 · 키 posting)은 이름만 Plan
 *  (docs/decision-proposal-plan-split-2026-11-29.md). 2026-12-01 부터 Plan 은 화면에서 숨긴다(lib/screenFlags) — 넷째 항목은 여기 그대로 둔다.
 *  본문에 적는 것은 화면에 **있는** 것뿐이다 — 인스타그램은 수집하지 않고 검색 링크만 있어 적지 않는다(PlatformConsole).
 *  2026-12-19 시안 반영: 문구는 그대로 두고 모양만 시안의 목록으로 옮겼다. */
export const STEPS: { track: Track; name: string; question: string; body: string; icon: ComponentType }[] = [
  {
    track: "platform", name: "Platform", icon: IconSpark,
    question: "이 상권은 어떤 곳이지?",
    body: "상권의 성격과 온라인 언급(블로그·카페글·뉴스), 검색 트렌드를 한곳에 보여 주고, 어울리는 업종을 순위로 봅니다. 창업자는 내 업종이 맞는지, 건물주는 내 건물이 있는 상권이 어떻게 읽히는지 같은 자료로 확인합니다.",
  },
  {
    track: "page", name: "Page", icon: IconPin,
    question: "어느 건물 몇 층이 비었지?",
    body: "건물주가 자기 건물의 빈 층 정보와 층별 배치도 사진을 올리면, 공공데이터로 그린 개략 배치도가 건물주가 올린 실제 배치도로 바뀝니다. 창업자는 공실 히트맵과 건물·층별 목록에서 비어 있는 자리를 찾아봅니다.",
  },
  {
    track: "proposal", name: "Proposal", icon: IconDoc,
    question: "이 자리, 어떤 조건으로 건물주에게 전하지?",
    body: "고른 자리와 PlaceOS 에 입력한 정보로 입점 희망서(자리·희망 임대 조건·업종·설비)의 빈칸을 채우고, PDF 로 만들어 미리 본 뒤 저장해 건물주에게 직접 건넵니다. 건물주와 창업자는 문의·방문 예약·조건 제안을 주고받고, 계약은 두 사람이 직접 합니다. PlaceOS 는 중개하지 않고 수수료를 받지 않습니다.",
  },
  {
    track: "posting", name: "Plan", icon: IconKey,
    question: "계약한 이 자리, 어떻게 꾸미고 얼마가 들까?",
    body: "건물주와 계약을 맺은 뒤의 서비스입니다. 상권에 맞는 인테리어와 메뉴를 정하고, 그걸 바탕으로 비용과 회수 기간을 시뮬레이션해 결정합니다. 정한 인테리어·시설 이동은 건물주가 미리 알 수 있게 안내서로 만들어 직접 건넵니다. 내 계산 값은 건물주에게 가는 문서에 넣지 않습니다.",
  },
];

/** 화면에 있는 단계 이름(Plan 숨김 동안 Platform · Page · Proposal) — 첫 화면의 「Workflow」 칸이 쓴다 */
export const VISIBLE_TRACK_NAMES: string[] = visibleTracks(STEPS).map((s) => s.name);
