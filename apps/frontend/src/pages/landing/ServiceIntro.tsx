import type { CSSProperties } from "react";
import { GOALS } from "@/lib/businessProfile";
import { Arrow, Eyebrow } from "./ui";

/** 세 질문 — 시안의 모양 그대로. Q1 의 「구·동 단위 … 3년 생존률」을 고쳤다: PlaceOS 는 상권 단위로 보고, 생존률은 보여 주지 않는다
 *  (앱의 업종 순위는 「이미 모여 있는 정도」이지 매출·생존이 아니다 — components/IndustryFitCard 의 안내).
 *  2026-12-20: Q2 「얼마가 드는가」(입점 비용 계산) · Q3 「버틸 수 있는가」(손익분기 · 투자 회수)는 화면에서 숨긴 옛 Posting 계산이라
 *  지금 하는 일 — 빈 층 확인(Page) · 입점 희망서(Proposal) — 으로 바꿨다(사용자 지시) */
const QUESTIONS = [
  {
    no: "Q1",
    title: "어디에 열 것인가",
    body: "상권 단위로 유동인구, 공실, 임대 시세, 온라인 언급을 같은 기준에 놓고 비교합니다. 마음에 둔 동네가 숫자로도 맞는지 먼저 확인합니다.",
    href: "#explore",
    cta: "상권 탐색",
  },
  {
    no: "Q2",
    title: "어느 층이 비었는가",
    body: "건물마다 어느 층이 비었는지 보고, 그 층에 내 업종이 들어갈 수 있는지 건축물 용도와 토지이용규제로 먼저 점검합니다. 건물주가 확인해 올린 빈 층은 따로 표시합니다.",
    href: "#vacancy",
    cta: "빈 자리 확인",
  },
  {
    no: "Q3",
    title: "건물주에게 어떻게 전할 것인가",
    body: "고른 자리와 PlaceOS 에 입력한 값으로 입점 희망서를 채워 PDF 로 만들고, 건물주에게 직접 건넵니다. 희망 조건은 창업자가 적고, 최종 조건은 건물주와 함께 정합니다.",
    href: "#proposal",
    cta: "입점 희망서",
  },
];

const KEYWORDS = ["PropTech", "Commercial Real Estate", "Location Intelligence", "Business Analytics", "Data-driven Decision"];

export const ServiceIntro = () => (
  <section id="service" aria-labelledby="service-title" className="lh-section lh-bg-surface">
    <div className="lh-container">
      <Eyebrow index="01">PlaceOS 서비스</Eyebrow>
      <h2 id="service-title" className="lh-sr-only">PlaceOS 서비스 소개</h2>
      <p className="lh-statement lh-reveal lh-service-statement">
        창업 준비는 결국 세 가지 질문으로 모입니다.{" "}
        <span className="lh-muted">어디에 열 것인가, 어느 층이 비었는가, 그리고 건물주에게 어떻게 전할 것인가.</span> PlaceOS는 이 질문을 한 흐름으로 잇는 창업자의 작업 공간입니다.
      </p>

      <div className="lh-grid lh-service-grid">
        <aside className="lh-reveal lh-service-aside">
          {/* 독자 문구는 앱의 시작 카드와 같은 GOALS 가 단일 출처다(Landing.test) — 시안의 문장에 건물주(PPPP 의 두 번째 사용자)를 더했다 */}
          <p className="lh-service-audience">
            {GOALS.map((g) => g.label).join(" · ")}를 준비하는 분과, 빈 자리를 직접 올리는 건물주를 위해 만들었습니다. 부동산을 중개하지 않고 수수료도 받지 않습니다. 판단에 필요한 근거를 정리해 드릴 뿐입니다.
          </p>
          <ul className="lh-keywords" aria-label="핵심 영역">
            {KEYWORDS.map((keyword) => <li key={keyword} className="lh-label">{keyword}</li>)}
          </ul>
        </aside>

        <ol className="lh-questions">
          {QUESTIONS.map((question, index) => (
            <li key={question.no} className="lh-reveal lh-question" style={{ "--lh-reveal-delay": `${index * 80}ms` } as CSSProperties}>
              <span className="lh-label lh-muted lh-question-no">{question.no}</span>
              <div>
                <h3 className="lh-h3">{question.title}</h3>
                <p className="lh-question-body">{question.body}</p>
              </div>
              <a href={question.href} className="lh-focus lh-question-link">
                <span className="lh-link-quiet">{question.cta}</span>
                <Arrow direction="down" />
              </a>
            </li>
          ))}
        </ol>
      </div>
    </div>
  </section>
);
