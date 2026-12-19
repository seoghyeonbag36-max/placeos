import { useMemo, type CSSProperties } from "react";
import { Arrow, Eyebrow, LogoMark } from "./ui";
import { FloorBars, Sparkline } from "./viz";
import { formatNumber } from "./format";
import { getMarketStats, getMetricQoQTrend, getMetricTrend } from "./exampleData";
import { DATA_SOURCES, SOURCE_STATUS_LABEL } from "./sources";

const GU = "11440"; // 마포구
const DONG = "11440125"; // 서교동(시드로만 쓴다)
const INDUSTRY = "I56"; // 카페·음료

const SURVIVAL_BY_INDUSTRY = [
  { code: "Q86", name: "의료·약국" },
  { code: "G4711", name: "편의점" },
  { code: "S96", name: "미용·뷰티" },
  { code: "I56", name: "카페·음료" },
  { code: "F45", name: "음식점" },
];

/** 원칙 셋 — 시안 그대로. 셋째만 고쳤다: 시안은 「다음 한 달까지만 예측」이었지만 PlaceOS 의 공실 예측은 분기 단위이고
 *  화면에서 네 분기 앞까지 고를 수 있다(PlatformConsole 의 +1~+4분기) · 검증 중이라 참고로만 보여 준다(「아직 못 하는 것」과 같은 말) */
const PRINCIPLES = [
  { title: "출처를 붙입니다", body: "화면의 수치마다 어디서 왔는지 표시합니다. 출처가 없는 숫자는 보여 주지 않습니다." },
  { title: "실측과 추정을 나눕니다", body: "관측값은 실선, 추정은 점선과 빗금으로 그립니다. 같은 색으로 섞지 않습니다." },
  { title: "예측은 짧게만", body: "공실 예측은 분기 단위로 길어야 네 분기 앞까지만 보여 주고, 검증을 마치기 전에는 참고로만 둡니다. 길게 그린 예측선은 근거보다 확신을 줍니다." },
];

const TREND_ICON = { up: "▲", down: "▼", neutral: "—" } as const;
const TREND_WORD = { up: "상승", down: "하락", neutral: "유지" } as const;

/**
 * 05 데이터 · 대시보드 — 시안의 화면 예시 · 원칙 · 출처 표 그대로.
 * 고친 것: 소개(시안: 「본 화면을 옮겨 온 것」 → 예시 데이터로 그린 화면 예시) · 원칙 셋째(위) · 추이선의 「1개월 예측」 → 다음 분기 ·
 * 출처 표(시안: 대부분 「예시 · 연동 준비」 → PlaceOS 가 실제로 쓰는 출처 · lib 은 ./sources) · 버튼은 앱의 지도(#/explore).
 */
export const DataSection = () => {
  const stats = useMemo(() => getMarketStats(GU, DONG, INDUSTRY), []);
  const trend = useMemo(() => getMetricTrend(GU, DONG, INDUSTRY, "revenueIdx"), []);
  const predictedFrom = trend.findIndex((point) => point.predicted);
  const survival = useMemo(() => SURVIVAL_BY_INDUSTRY.map((item) => ({ ...item, value: getMarketStats(GU, DONG, item.code).survivalRate3y })), []);
  const maxSurvival = Math.max(...survival.map((s) => s.value));
  const kpis = [
    { key: "floatingPop" as const, label: "유동인구", value: formatNumber(stats.floatingPop), unit: "명" },
    { key: "vacancyRate" as const, label: "공실률", value: stats.vacancyRate.toFixed(1), unit: "%" },
    { key: "revenueIdx" as const, label: "매출지수", value: stats.revenueIdx.toFixed(0), unit: "pt" },
    { key: "closeRate" as const, label: "폐업률", value: stats.closeRate.toFixed(1), unit: "%" },
  ];

  return (
    <section id="data" aria-labelledby="data-title" className="lh-section">
      <div className="lh-container">
        <div className="lh-grid lh-head">
          <div className="lh-head-title is-wide">
            <Eyebrow index="05">데이터 · 대시보드</Eyebrow>
            <h2 id="data-title" className="lh-h2 lh-reveal">
              숫자마다{" "}
              <br />
              출처를 붙입니다
            </h2>
          </div>
          <p className="lh-lead lh-reveal lh-head-lead">
            PlaceOS의 지도는 상권에서 건물로, 건물에서 층으로 좁혀 갑니다. 아래는 마포구 서교동의 카페·음료 업종을 예로 든 화면 예시이며, 수치는 예시 데이터입니다.
          </p>
        </div>

        <div className="lh-grid lh-data-grid">
          <figure className="lh-reveal lh-mock" data-example>
            <div className="lh-mock-frame">
              <div className="lh-mock-bar">
                <LogoMark size={20} />
                <p className="lh-mock-crumbs">
                  서울 상권분석 <span aria-hidden="true">/</span> 마포구 <span aria-hidden="true">/</span> <b>서교동</b>
                </p>
                <span className="lh-mock-chip">카페·음료</span>
                <span className="lh-label lh-muted lh-tiny">예시 데이터</span>
              </div>

              <dl className="lh-mock-kpis">
                {kpis.map((kpi, index) => {
                  const direction = getMetricQoQTrend(GU, DONG, INDUSTRY, kpi.key);
                  return (
                    <div key={kpi.key} className={`is-${index}`}>
                      <dt>{kpi.label}</dt>
                      <dd>
                        <span className="lh-num lh-mock-kpi-value">{kpi.value}</span>
                        <span className="lh-mock-kpi-unit">{kpi.unit}</span>
                        <span className="lh-num lh-mock-kpi-trend" aria-label={`전분기 대비 ${TREND_WORD[direction]}`}>{TREND_ICON[direction]}</span>
                      </dd>
                    </div>
                  );
                })}
              </dl>

              <div className="lh-mock-panels">
                <div className="lh-mock-trend">
                  <div className="lh-mock-panel-head">
                    <p>매출지수 · 분기</p>
                    <p className="lh-label lh-muted lh-tiny">점선 = 다음 분기 예측</p>
                  </div>
                  <div className="lh-mock-spark">
                    <Sparkline
                      values={trend.map((p) => p.value)}
                      predictedFrom={predictedFrom === -1 ? undefined : predictedFrom}
                      width={420}
                      height={150}
                      label="마포구 서교동 카페·음료 매출지수 12분기 추이와 다음 분기 예측(예시 데이터)"
                    />
                  </div>
                  <div className="lh-label lh-muted lh-tiny lh-mock-axis">
                    <span>{trend[0]?.quarter}</span>
                    <span>{trend[Math.max(0, predictedFrom - 1)]?.quarter}</span>
                  </div>
                </div>
                <div className="lh-mock-side">
                  <p className="lh-mock-panel-title">업종별 3년 생존률</p>
                  <ul className="lh-mock-survival">
                    {survival.map((item) => (
                      <li key={item.code} className={item.code === INDUSTRY ? "is-focus" : undefined}>
                        <span>{item.name}</span>
                        <span className="lh-mock-survival-bar"><span style={{ width: `${(item.value / maxSurvival) * 100}%` }} /></span>
                        <span className="lh-num">{item.value.toFixed(0)}%</span>
                      </li>
                    ))}
                  </ul>
                  <div className="lh-mock-floors">
                    <p>공실 매물 · 층별 상태</p>
                    <FloorBars
                      floors={[
                        { label: "3F", state: "open", tenant: "스튜디오" },
                        { label: "2F", state: "vacant", tenant: "빈 층 · 24평" },
                        { label: "1F", state: "open", tenant: "음식점" },
                      ]}
                    />
                  </div>
                </div>
              </div>
            </div>
          </figure>

          <ol className="lh-principles">
            {PRINCIPLES.map((principle, index) => (
              <li key={principle.title} className="lh-reveal" style={{ "--lh-reveal-delay": `${index * 80}ms` } as CSSProperties}>
                <p className="lh-label lh-muted" data-deco aria-hidden="true">0{index + 1}</p>
                <h3>{principle.title}</h3>
                <p className="lh-principle-body">{principle.body}</p>
              </li>
            ))}
            <li className="lh-principles-cta">
              <a href="#/explore" className="lh-btn lh-btn-outline">상권 지도 열기 <Arrow /></a>
            </li>
          </ol>
        </div>

        <div className="lh-sources">
          <h3 className="lh-label">Data Sources</h3>
          <div className="lh-sources-scroll">
            <table>
              <caption className="lh-sr-only">지표별 데이터 출처와 적용 상태</caption>
              <thead>
                <tr>
                  <th scope="col" className="lh-label">지표</th>
                  <th scope="col" className="lh-label">기준 출처</th>
                  <th scope="col" className="lh-label lh-sm-cell">단위</th>
                  <th scope="col" className="lh-label lh-sm-cell is-right">현재 상태</th>
                </tr>
              </thead>
              <tbody>
                {DATA_SOURCES.map((row) => (
                  <tr key={row.metric}>
                    <th scope="row">{row.metric}</th>
                    <td>
                      {row.source}
                      <span className="lh-sources-mobile">{row.unit} 단위 · {SOURCE_STATUS_LABEL[row.status]}</span>
                    </td>
                    <td className="lh-sm-cell">{row.unit}</td>
                    <td className="lh-sm-cell is-right">
                      <span className={`lh-status is-${row.status}`}>{SOURCE_STATUS_LABEL[row.status]}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="lh-sources-note">
            이 페이지의 지도와 대시보드 수치는 화면을 설명하려고 만든 예시 데이터입니다. 앱의 지도와 상권 화면은 위 표의 출처를 씁니다.
          </p>
        </div>
      </div>
    </section>
  );
};
