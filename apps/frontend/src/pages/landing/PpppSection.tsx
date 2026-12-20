import { PLAN_ON_SCREEN, stepCountWord, visibleTracks } from "@/lib/screenFlags";
import { Eyebrow } from "./ui";
import { STEPS } from "./ppppSteps";

/**
 * ⛔ PPPP 질문(Plan 숨김 동안 셋)은 접지 않는다(2026-10-21 PPPP 화면 보존 규칙 · src/ppppScreens.test.tsx · scripts/pppp_screens_check.py P5).
 * 나타나기 효과(lh-reveal)도 달지 않는다 — 스크롤 전에도 늘 보인다. #how 안에는 이 목록 말고 다른 목록을 두지 않는다(가드가 listitem 을 센다).
 */
export const PpppSection = () => {
  const tracks = visibleTracks(STEPS);
  return (
    <section id="how" aria-labelledby="how-title" className="lh-section">
      <div className="lh-container">
        <div className="lh-grid lh-head">
          <div className="lh-head-title is-wide">
            <Eyebrow index="06">{tracks.map((s) => s.name).join(" · ")}</Eyebrow>
            <h2 id="how-title" className="lh-h2">
              {stepCountWord(tracks.length)} 가지 질문이{" "}
              <br />
              한&nbsp;줄로 이어집니다
            </h2>
          </div>
          <p className="lh-lead lh-head-lead">
            상권을 읽고, 빈 자리를 찾고, {PLAN_ON_SCREEN ? "입점 희망서로 건물주에게 전하고, 그 자리를 계산해 보는" : "입점 희망서로 건물주에게 전하는"} 순서입니다. 창업자와 건물주가 같은 단계를 각자의 자리에서 씁니다.
          </p>
        </div>

        <ol className="lh-how-list">
          {tracks.map((s, i) => (
            <li key={s.track} className="lh-how-item" data-track={s.track}>
              <span className="lh-how-icon" aria-hidden="true"><s.icon /></span>
              <div className="lh-how-main">
                <p className="lp-step-name lh-label lh-how-name">{i + 1}. {s.name}</p>
                <h3 className="lh-h3">{s.question}</h3>
              </div>
              <p className="lh-how-body">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
};
