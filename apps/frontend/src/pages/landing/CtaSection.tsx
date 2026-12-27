import { landingFacts } from "@/lib/landingFacts";
import { Arrow } from "./ui";

const FACTS = landingFacts();

/** 받침이 있으면 「을」, 없으면 「를」 — 서울을 · 광주광역시를 · 고양·파주를 */
const objectParticle = (word: string): string => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 !== 0 ? "을" : "를";
};

/** 마지막 절 — 시안 그대로(지역 이름만 범위를 따른다). 오른쪽 층 그림은 장식이라 읽기 도구에서 숨기고 data-deco 로 표시한다.
 *  둘째 버튼은 시안의 「비용부터 계산하기」(#cost · 화면에서 숨긴 옛 Posting 계산)를 2026-12-20 에 「빈 자리부터 보기」(#vacancy)로 바꿨다 */
export const CtaSection = () => (
  <section aria-labelledby="cta-title" className="lh-cta">
    <svg aria-hidden="true" data-deco className="lh-cta-floors" viewBox="0 0 360 440">
      {Array.from({ length: 8 }, (_, i) => {
        const floor = 8 - i;
        const active = floor === 4;
        return (
          <g key={floor}>
            <rect x={0} y={i * 54} width={360} height={46} fill="#1D3B31" fillOpacity={active ? 1 : 0.07} />
            <text x={16} y={i * 54 + 28} fill={active ? "#C9F36A" : "#1D3B31"} fillOpacity={active ? 1 : 0.45} className="lh-cta-floor-text">{floor}F</text>
            {active && <text x={344} y={i * 54 + 28} textAnchor="end" fill="#C9F36A" className="lh-cta-floor-text">38평 · 입점 검토</text>}
          </g>
        );
      })}
    </svg>
    <div className="lh-container lh-cta-inner">
      <p className="lh-label lh-cta-eyebrow">Start with your location</p>
      <h2 id="cta-title" className="lh-cta-title">
        내 업종으로 {FACTS.region}{objectParticle(FACTS.region)}{" "}
        <br />
        다시 읽어 보세요
      </h2>
      <div className="lh-cta-buttons">
        <a href="#/explore" className="lh-btn lh-btn-ink">상권 탐색 시작 <Arrow /></a>
        <a href="#vacancy" className="lh-btn lh-btn-ghost-ink">빈 자리부터 보기</a>
      </div>
      <p className="lh-cta-fine">시범 운영 중 · 가입 없이 사용 · 결제 없음</p>
    </div>
  </section>
);
