import type { CSSProperties } from "react";
import { GOALS } from "@/lib/businessProfile";
import { Arrow, Eyebrow } from "./ui";

/** 세 질문 — 시안 그대로. Q1 의 「구·동 단위 … 3년 생존률」만 고쳤다: PlaceOS 는 상권 단위로 보고, 생존률은 보여 주지 않는다
 *  (앱의 업종 순위는 「이미 모여 있는 정도」이지 매출·생존이 아니다 — components/IndustryFitCard 의 안내) */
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
    title: "얼마가 드는가",
    body: "보증금·권리금·인테리어·예비비를 나눠 계산하고, 그중 돌려받는 돈과 사라지는 돈을 구분합니다. 총액보다 그 구성이 계약 판단을 바꿉니다.",
    href: "#cost",
    cta: "입점 비용 계산",
  },
  {
    no: "Q3",
    title: "버틸 수 있는가",
    body: "객단가와 하루 손님 수로 월 매출을 세우고, 손익분기점과 투자 회수 시점을 확인합니다. 낙관적인 가정이 어디서 무너지는지 미리 봅니다.",
    href: "#feasibility",
    cta: "사업성 검증",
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
        <span className="lh-muted">어디에 열 것인가, 얼마가 드는가, 그리고 버틸 수 있는가.</span> PlaceOS는 이 질문을 한 흐름으로 잇는 창업자의 작업 공간입니다.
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
