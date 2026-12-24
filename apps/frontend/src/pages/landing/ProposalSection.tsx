import type { CSSProperties } from "react";
import { Arrow, Eyebrow } from "./ui";

/**
 * Proposal 「입점 희망서 작성」이 차례로 묻는 것 — 제목은 앱 단계 화면(pages/ProposalConsole)의 질문 그대로다(2026-12-20 확인).
 * 건너뛸 수 있는 단계(운영 · 설비 · 공사)는 한 줄로 묶어 「모르면 건너뜁니다」라고 적는다.
 */
const STEPS = [
  { title: "이 자리로 희망서를 쓸까요?", body: "Page 에서 고른 건물과 층으로 시작합니다. 고른 자리가 없으면 직접 적습니다." },
  { title: "어떤 가게를 열어요?", body: "업종과 주로 파는 것, 개인 매장인지 가맹점인지 적습니다." },
  { title: "원하시는 월세, 관리비 등 비용을 작성해주세요.", body: "희망 보증금과 월세, 관리비를 적습니다. 최종 조건은 건물주와 함께 정합니다." },
  { title: "언제부터 쓰고 싶으세요?", body: "계약 기간과 입주 희망일, 무상 임대가 필요한지 적습니다." },
  { title: "가게는 어떻게 운영되고, 건물에 손댈 일이 있나요?", body: "영업 시간, 냄새 · 소음, 필요한 설비와 공사를 표시합니다. 모르면 건너뜁니다." },
  { title: "누가 계약하세요?", body: "계약 주체와 연락처, 계약 방법을 고릅니다." },
  { title: "이대로 만들까요?", body: "PDF 로 미리 본 뒤 저장해 메일이나 인쇄로 건물주에게 직접 건넵니다." },
];

/**
 * 예시 희망서의 칸 — 칸 이름 · 선택지는 앱 양식 그대로다(lib/briefPdf). 출처 칩도 앱처럼 **자동으로 채운 칸에만** 단다
 * (components/proposal/BriefForm — 직접 고른 칸에는 칩이 없고 「직접」은 범례에만 있다 · 업종 이름은 business_fit 의 「카페·디저트」).
 */
type BriefRow = { label: string; value: string; source?: { name: string; tone: "page" | "owner" | "flow" } };
const BRIEF: Array<{ title: string; rows: BriefRow[] }> = [
  { title: "① 계약하고 싶은 자리", rows: [
    { label: "건물·주소", value: "성동구 성수동2가 예시빌딩", source: { name: "Page · 고른 자리", tone: "page" } },
    { label: "층·호실·면적", value: "4층 · 401호 · 전용 52㎡", source: { name: "Page · 건물주가 적은 값", tone: "owner" } },
  ] },
  { title: "② 희망 임대 조건", rows: [
    { label: "보증금·월세", value: "보증금 3,000만 원 · 월세 180만 원", source: { name: "흐름 답변", tone: "flow" } },
    { label: "계약 기간", value: "2년" },
  ] },
  { title: "③ 들어올 가게", rows: [
    { label: "업종", value: "카페·디저트", source: { name: "흐름 답변", tone: "flow" } },
    { label: "운영 형태", value: "개인 매장" },
  ] },
  { title: "⑤ 계약하는 사람", rows: [
    { label: "계약 주체", value: "예비 창업자", source: { name: "흐름 답변", tone: "flow" } },
    { label: "계약 방법", value: "건물주와 직접 계약해요" },
  ] },
];

/**
 * 03 입점 희망서(시안의 04 자리) — 2026-12-20 사용자 지시 「Posting 관련 내용을 모두 지우고, 현재 PlaceOS에서 제공하는 정보와 데이터로 모두 수정해」로
 * 시안의 「사업성 검증」(화면에서 숨긴 옛 Posting 의 손익분기 계산) 자리에 넣었다. 지금 Proposal 이 하는 일을 말한다.
 * 직거래 연결 규칙: PlaceOS 는 대신 보내지 않고 조건을 정하거나 권하지 않는다 · 「중개」는 부정문으로만 · 수수료 없음.
 * PlaceOS 가 계산 · 추정한 값은 희망서 칸에 넣지 않는다(L16) — 예시 희망서에도 그런 값을 그리지 않는다.
 */
export const ProposalSection = () => (
  <section id="proposal" aria-labelledby="proposal-title" className="lh-section lh-on-dark lh-proposal">
    <div className="lh-container">
      <div className="lh-grid lh-head">
        <div className="lh-head-title is-wide">
          <Eyebrow index="03" tone="light">입점 희망서</Eyebrow>
          <h2 id="proposal-title" className="lh-h2 lh-reveal">
            고른 자리를{" "}
            <br />
            건물주에게 직접 전합니다
          </h2>
        </div>
        <p className="lh-lead lh-reveal lh-head-lead lh-proposal-lead">
          PlaceOS 에 입력한 값으로 입점 희망서의 빈칸만 채우고, 칸마다 어디서 온 값인지 표시합니다. PlaceOS 가 계산하거나 추정한 값은 칸에 넣지 않습니다.
        </p>
      </div>

      <div className="lh-grid lh-proposal-grid">
        <div className="lh-proposal-side">
          <ol className="lh-proposal-steps">
            {STEPS.map((step, index) => (
              <li key={step.title} className="lh-reveal" style={{ "--lh-reveal-delay": `${index * 50}ms` } as CSSProperties}>
                <span className="lh-proposal-step-no lh-num" data-deco aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <ul className="lh-proposal-rules">
            <li>건물주가 PlaceOS 에 직접 올린 자리라면, 로그인한 뒤 앱 안에서 바로 전할 수도 있습니다. 문의 · 방문 · 조건 제안은 「매칭 · 계약 현황」에서 이어 봅니다.</li>
            <li>PlaceOS 는 희망서를 대신 보내지 않고, 임대 조건을 정하거나 권하지 않습니다. 부동산 중개를 하지 않으며 수수료를 받지 않습니다.</li>
          </ul>
          <a href="#/explore?track=proposal" className="lh-btn lh-btn-accent lh-proposal-cta">입점 희망서 작성하기 <Arrow /></a>
        </div>

        <figure className="lh-reveal lh-brief" data-example>
          <div className="lh-brief-paper">
            <div className="lh-brief-head">
              <p className="lh-brief-title">입점 희망서</p>
              <span className="lh-label lh-tiny lh-muted">예시</span>
            </div>
            <p className="lh-brief-legend">
              <span>출처</span>
              <span className="lh-brief-chip is-flow">흐름 답변</span>
              <span className="lh-brief-chip is-page">Page · 고른 자리</span>
              <span className="lh-brief-chip is-owner">Page · 건물주가 적은 값</span>
              <span className="lh-brief-chip is-self">직접</span>
            </p>
            {BRIEF.map((section) => (
              <div key={section.title} className="lh-brief-sec">
                <p className="lh-brief-sec-title">{section.title}</p>
                <dl>
                  {section.rows.map((row) => (
                    <div key={row.label} className="lh-brief-row">
                      <dt>{row.label}</dt>
                      <dd className="lh-brief-value">{row.value}</dd>
                      {row.source && <dd className={`lh-brief-chip is-${row.source.tone}`}>{row.source.name}</dd>}
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            <p className="lh-brief-foot">빈칸만 채우고, 이미 적은 칸은 건드리지 않습니다. 건물주에게 보이는 내용만 PDF 에 들어갑니다.</p>
          </div>
          <figcaption className="lh-brief-caption">화면 예시 · 칸의 값은 예시입니다</figcaption>
        </figure>
      </div>
    </div>
  </section>
);
