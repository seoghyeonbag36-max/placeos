import { landingFacts } from "@/lib/landingFacts";
import { Eyebrow } from "./ui";

const FACTS = landingFacts();

/** 「못 하는 것」 — 빼지 않는다(시범 운영 단계에서 가장 믿을 만한 문장이 여기 있다 · Landing.test). 문구는 그전 랜딩 그대로 */
const LIMITS: string[] = [
  `${FACTS.region}만 제공하며, 시범 운영 중이라 화면과 수치가 바뀔 수 있습니다.`,
  "공실 예측은 검증 중입니다. 앞날을 맞힌다는 약속은 하지 않습니다.",
  "임대 시세는 실제 매물 호가와 다를 수 있습니다. 부동산 중개와 계약 대행은 하지 않습니다. 건물주와 창업자가 직접 이야기하고 계약합니다.",
];

export const LimitsSection = () => (
  <section id="limits" aria-labelledby="limits-title" className="lh-section lh-bg-tint">
    <div className="lh-container lh-grid lh-limits">
      <div className="lh-limits-head">
        <Eyebrow index="09">한계</Eyebrow>
        <h2 id="limits-title" className="lh-h2 lh-reveal">아직 못 하는 것</h2>
        <p className="lh-lead lh-reveal lh-limits-sub">시범 운영 단계라 먼저 밝혀 둡니다</p>
      </div>
      <ul className="lh-limits-list">
        {LIMITS.map((line) => <li key={line}>{line}</li>)}
      </ul>
    </div>
  </section>
);
