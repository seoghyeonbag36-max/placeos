import { useMemo, type CSSProperties } from "react";
import { landingFacts } from "@/lib/landingFacts";
import { SITE_SCOPE_KEY, scopeHref } from "@/lib/siteScope";
import { Arrow } from "./ui";
import { FloorBars, SeoulMap } from "./viz";
import { GU_COUNT, guStats, metricByGu } from "./exampleData";
import { APPLIED_SOURCE_COUNT } from "./sources";

const FACTS = landingFacts();
const FEATURED_GU = "11200"; // 성동구
const delay = (ms: number) => ({ "--lh-reveal-delay": `${ms}ms` }) as CSSProperties;

/**
 * 첫 화면 — 시안의 첫 화면 그대로(눈썹 · 제목 · 소개 · 두 버튼 · 예시 지도 · 숫자 네 칸).
 * 고친 것: 숫자 네 칸은 PlaceOS 자신을 말하는 숫자라 사실로 바꿨다(시안: 25개 구 · 420개 행정동 · 10개 지표 · 3단계 검토) —
 * 서빙 상권 수(lib/landingFacts) · 층 단위 · 적용한 데이터 출처 수(05 절 표에서 센다) · 화면에 있는 단계 수(lib/screenFlags).
 * 더한 것: 「이미 계정이 있어요」(로그인한 사람은 「이어서 하기」) · 건물주 안내 — 그전 랜딩의 첫 화면에 있던 두 길.
 * 2026-12-20: 소개의 「입점 비용을 따지고, 사업성을 검증하는」과 둘째 버튼 「입점 비용 계산하기」(#cost)는 화면에서 숨긴 옛 Posting 계산이라
 * 지금 하는 일(빈 층 찾기 · 입점 희망서)로 바꿨다 — 둘째 버튼은 03 빈 자리 확인(#vacancy)으로 간다(사용자 지시).
 */
export const Hero = ({ signedIn, resumeHref, trackNames }: { signedIn: boolean; resumeHref: string; trackNames: string[] }) => {
  const vacancy = useMemo(() => metricByGu("vacancyRate"), []);
  const featured = guStats(FEATURED_GU);
  const facts = [
    { label: "Coverage", value: String(FACTS.hubs), unit: "개 상권", note: `${FACTS.region} 상권을 같은 방식으로 셉니다` },
    { label: "Floors", value: "층", unit: "단위 공실", note: "건물마다 어느 층이 비었는지까지" },
    { label: "Sources", value: String(APPLIED_SOURCE_COUNT), unit: "개 데이터 출처", note: "공공데이터와 검색 데이터" },
    { label: "Workflow", value: String(trackNames.length), unit: "단계 검토", note: trackNames.join(" → ") },
  ];

  return (
    <section aria-labelledby="hero-title" className="lh-hero">
      <div className="lh-container">
        <div className="lh-grid lh-hero-grid">
          <div className="lh-hero-copy">
            {SITE_SCOPE_KEY !== "seoul" && (
              <p className="lh-scope-note">{FACTS.region} 전용 화면 · <a href={scopeHref("seoul")}>서울 상권 보기</a></p>
            )}
            <p className="lh-label lh-reveal lh-hero-eyebrow">
              <span className="lh-hero-dot" aria-hidden="true" />
              Location Intelligence for Founders
            </p>
            {/* 줄바꿈 앞의 띄어쓰기는 읽기 도구가 「자리는숫자로」처럼 붙여 읽지 않게 한다 */}
            <h1 id="hero-title" className="lh-display lh-reveal lh-hero-title" style={delay(60)}>
              좋은 자리는{" "}
              <br />
              <span className="lh-hero-mark">
                <span className="lh-hero-mark-word">숫자로</span>
                <span aria-hidden="true" className="lh-hero-mark-bar" />
              </span>{" "}
              먼저{" "}
              <br />
              보입니다
            </h1>
            <p className="lh-lead lh-reveal lh-hero-lead" style={delay(120)}>
              PlaceOS는 창업자가 상권을 읽고, 어느 건물 몇 층이 비었는지 찾고, 입점 희망서로 건물주에게 전하는 과정을 하나의 작업 공간에서 이어 줍니다. 계약서에 서명하기 전에 확인할 것을 먼저 보여 드립니다.
            </p>
            <div className="lh-reveal lh-hero-ctas" style={delay(180)}>
              <a href="#/explore" className="lh-btn lh-btn-primary">상권 탐색 시작 <Arrow /></a>
              <a href="#vacancy" className="lh-btn lh-btn-outline">빈 자리 확인하기 <Arrow direction="down" /></a>
            </div>
            <p className="lh-reveal lh-hero-more" style={delay(220)}>
              {signedIn ? <a href={resumeHref}>이어서 하기</a> : <a href="#login">이미 계정이 있어요</a>}
              <span className="lh-hero-more-sep" aria-hidden="true" />
              <span>건물주이신가요? <a href="#owners">빈 자리 올리는 방법 보기</a></span>
            </p>
          </div>

          <figure className="lh-reveal lh-hero-figure" style={delay(140)} data-example>
            <div className="lh-hero-map-card">
              <div className="lh-hero-map-head">
                <span className="lh-label">Seoul · Vacancy Index</span>
                {/* data-keep-clear: 떠 있는 「의견 보내기」가 이 표시를 덮는 동안 비켜 준다(VisitorFeedback) — 그림 전체에 달면 휴대폰 첫 화면 내내 버튼이 숨는다 */}
                <span className="lh-label lh-muted" data-keep-clear>예시 데이터</span>
              </div>
              <div className="lh-hero-map-body">
                <span className="lh-label lh-hero-coord is-tl" aria-hidden="true">37.70°N</span>
                <span className="lh-label lh-hero-coord is-bl" aria-hidden="true">37.43°N</span>
                <span className="lh-label lh-hero-coord is-br" aria-hidden="true">127.18°E</span>
                <SeoulMap values={vacancy} selectedCode={FEATURED_GU} showLabels title={`서울 ${GU_COUNT}개 구 공실률 지도, 성동구 강조 (예시 데이터)`} width={620} />
              </div>
            </div>

            <div className="lh-hero-card">
              <div className="lh-hero-card-head">
                <p className="lh-hero-card-title">성동구 · 성수동2가</p>
                <span className="lh-label lh-muted lh-tiny">Bldg. 214</span>
              </div>
              <dl className="lh-hero-card-stats">
                {[
                  { label: "공실률", value: `${featured.vacancyRate.toFixed(1)}%` },
                  { label: "임대시세", value: `${featured.rentPer33.toFixed(1)}만` },
                ].map((stat) => (
                  <div key={stat.label}>
                    <dt>{stat.label}</dt>
                    <dd className="lh-num">{stat.value}</dd>
                  </div>
                ))}
              </dl>
              <div className="lh-hero-card-floors">
                <FloorBars
                  floors={[
                    { label: "5F", state: "open", tenant: "사무실" },
                    { label: "4F", state: "vacant", tenant: "빈 층 · 38평" },
                    { label: "3F", state: "estimated", tenant: "빈 층 추정" },
                    { label: "2F", state: "open", tenant: "필라테스" },
                    { label: "1F", state: "open", tenant: "카페" },
                  ]}
                />
              </div>
            </div>
          </figure>
        </div>

        <dl className="lh-facts">
          {facts.map((fact, index) => (
            <div key={fact.label} className={`lh-reveal lh-fact is-${index}`} style={delay(index * 60)}>
              <dt className="lh-label lh-muted">{fact.label}</dt>
              <dd>
                <span className="lh-num lh-fact-value">{fact.value}</span>
                <span className="lh-fact-unit">{fact.unit}</span>
                <span className="lh-fact-note">{fact.note}</span>
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
};
