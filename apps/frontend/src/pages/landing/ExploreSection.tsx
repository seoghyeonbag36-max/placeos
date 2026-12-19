import { useMemo, useState } from "react";
import { landingFacts } from "@/lib/landingFacts";
import { Arrow, Eyebrow } from "./ui";
import { SeoulMap } from "./viz";
import { CHOROPLETH, getBreaks } from "./geo";
import { GU_COUNT, SEOUL_GU, guName, guStats, metricByGu, rankOf, type MetricKey } from "./exampleData";
import { formatNumber } from "./format";

const FACTS = landingFacts();

type MetricOption = { key: MetricKey; label: string; unit: string; lowerIsBetter: boolean; format: (value: number) => string; reading: string };

const METRICS: MetricOption[] = [
  { key: "vacancyRate", label: "공실률", unit: "%", lowerIsBetter: true, format: (v) => v.toFixed(1), reading: "낮을수록 빈 점포가 적습니다" },
  { key: "floatingPop", label: "유동인구", unit: "명/일", lowerIsBetter: false, format: (v) => formatNumber(v), reading: "하루 평균 오가는 사람 수" },
  { key: "rentPer33", label: "임대시세", unit: "만원/3.3㎡", lowerIsBetter: false, format: (v) => v.toFixed(1), reading: "3.3㎡당 월 임대료" },
  { key: "survivalRate3y", label: "3년 생존률", unit: "%", lowerIsBetter: false, format: (v) => v.toFixed(1), reading: "개업 후 3년을 넘긴 점포 비율" },
];

const DEFAULT_GU = "11440"; // 마포구

/**
 * 02 상권 탐색 — 시안의 예시 지도 그대로(지표 넷 · 구 고르기 · 순위). 그림 영역 전체가 예시 데이터라 data-example 이다.
 * 고친 것: 소개 둘째 문장(시안: 「동 단위, 공실 매물 단위까지 … PlaceOS 대시보드」)을 앱의 실제 범위로, 버튼은 앱의 지도(#/explore)로,
 * 아래 안내(시안: 「소상공인시장진흥공단 통계를 기준으로 보정한 합성 수치」)는 확인할 수 없는 출처 표현을 뺐다.
 */
export const ExploreSection = () => {
  const [metricKey, setMetricKey] = useState<MetricKey>("vacancyRate");
  const [selectedCode, setSelectedCode] = useState(DEFAULT_GU);
  const [hoverCode, setHoverCode] = useState<string | null>(null);

  const metric = METRICS.find((m) => m.key === metricKey) ?? METRICS[0];
  const values = useMemo(() => metricByGu(metric.key), [metric.key]);
  const breaks = useMemo(() => getBreaks(Object.values(values)), [values]);
  const focusCode = hoverCode ?? selectedCode;
  const stats = guStats(focusCode);
  const ranking = useMemo(
    () => SEOUL_GU.map((gu) => ({ code: gu.code, name: gu.name, value: values[gu.code] }))
      .sort((a, b) => (metric.lowerIsBetter ? a.value - b.value : b.value - a.value))
      .slice(0, 5),
    [values, metric.lowerIsBetter],
  );
  const maxValue = Math.max(...Object.values(values));
  const minValue = Math.min(...Object.values(values));
  const legendStops = metric.lowerIsBetter ? [...CHOROPLETH].reverse() : [...CHOROPLETH];

  return (
    <section id="explore" aria-labelledby="explore-title" className="lh-section">
      <div className="lh-container">
        <div className="lh-grid lh-head">
          <div className="lh-head-title is-wide">
            <Eyebrow index="02">상권 탐색</Eyebrow>
            <h2 id="explore-title" className="lh-h2 lh-reveal">
              서울 {GU_COUNT}개 구를{" "}
              <br />
              같은 기준으로 비교합니다
            </h2>
          </div>
          <p className="lh-lead lh-reveal lh-head-lead">
            지도에서 구를 고르면 핵심 지표와 {GU_COUNT}개 구 가운데 위치가 함께 나옵니다. 앱의 지도에서는 {FACTS.region} {FACTS.hubs}개 상권의 공실을 건물·층 단위까지 내려가 봅니다.
          </p>
        </div>

        <div data-example>
          <div className="lh-layers" role="group" aria-label="지도에 표시할 지표">
            <span className="lh-label lh-muted lh-layers-label">Layer</span>
            {METRICS.map((option) => (
              <button key={option.key} type="button" aria-pressed={option.key === metric.key} onClick={() => setMetricKey(option.key)} className="lh-focus lh-layer">
                {option.label}
              </button>
            ))}
          </div>

          <div className="lh-grid lh-explore-grid">
            <div className="lh-explore-map">
              <SeoulMap
                values={values}
                selectedCode={selectedCode}
                interactive
                showLabels
                lowerIsBetter={metric.lowerIsBetter}
                onSelect={setSelectedCode}
                onHover={setHoverCode}
                title={`서울 구별 ${metric.label} 지도(예시 데이터). 구를 선택하면 오른쪽에 상세 지표가 표시됩니다.`}
                width={760}
              />
              <div className="lh-legend-row">
                <div className="lh-legend" aria-hidden="true">
                  <span className="lh-num">{metric.format(metric.lowerIsBetter ? maxValue : minValue)}</span>
                  <span className="lh-legend-stops">
                    {legendStops.map((color) => <span key={color} style={{ background: color }} />)}
                  </span>
                  <span className="lh-num">{metric.format(metric.lowerIsBetter ? minValue : maxValue)}</span>
                  <span>{metric.unit} · 5분위</span>
                </div>
                <p className="lh-legend-reading">{metric.reading}</p>
              </div>
              <p className="lh-sr-only">5분위 경계값: {breaks.map((b) => metric.format(b)).join(", ")}</p>
            </div>

            <aside className="lh-explore-aside">
              <div className="lh-explore-focus">
                <div>
                  <p className="lh-label lh-muted">{hoverCode ? "Preview" : "Selected"}</p>
                  {/* 알림 영역은 구 이름 한 줄 — 칸 전체에 두면 구 선택 상자까지 그 안에 들어가 바꿀 때마다 지표 넷을 다 읽는다 */}
                  <p className="lh-explore-gu" aria-live="polite">{guName(focusCode)}</p>
                </div>
                <label className="lh-explore-select">
                  <span className="lh-label lh-muted lh-tiny">구 선택</span>
                  <select value={selectedCode} onChange={(event) => setSelectedCode(event.target.value)} className="lh-focus">
                    {SEOUL_GU.map((gu) => <option key={gu.code} value={gu.code}>{gu.name}</option>)}
                  </select>
                </label>
              </div>

              <dl className="lh-explore-stats">
                {METRICS.map((option) => {
                  const rank = rankOf(option.key, focusCode, option.lowerIsBetter);
                  const position = (rank - 1) / (GU_COUNT - 1);
                  const active = option.key === metric.key;
                  return (
                    <div key={option.key} className={`lh-explore-stat${active ? " is-active" : ""}`}>
                      <dt>{option.label}</dt>
                      <dd className="lh-num lh-explore-stat-value">
                        {option.format(stats[option.key])}
                        <span>{option.unit}</span>
                      </dd>
                      <dd className="lh-explore-rank">
                        <span className="lh-explore-track" aria-hidden="true">
                          <span className="lh-explore-dot" style={{ left: `${position * 100}%` }} />
                        </span>
                        <span className="lh-num lh-explore-rank-text">
                          {GU_COUNT}개 구 중 <b>{rank}위</b>
                        </span>
                      </dd>
                    </div>
                  );
                })}
              </dl>

              <div className="lh-top5">
                <p className="lh-label lh-muted">{metric.label} 상위 5개 구</p>
                <ol>
                  {ranking.map((item, index) => {
                    const share = metric.lowerIsBetter ? Math.min(1, minValue / item.value) : item.value / maxValue;
                    return (
                      <li key={item.code}>
                        <span className="lh-num lh-muted">{index + 1}</span>
                        <button type="button" className="lh-focus lh-link-quiet lh-top5-name" onClick={() => setSelectedCode(item.code)}>{item.name}</button>
                        <span className="lh-top5-bar" aria-hidden="true"><span style={{ width: `${Math.max(8, share * 100)}%` }} /></span>
                        <span className="lh-num lh-top5-value">{metric.format(item.value)}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>

              <a href="#/explore" className="lh-btn lh-btn-primary lh-explore-cta">상권 지도에서 자세히 보기 <Arrow /></a>
              <p className="lh-explore-note">예시 데이터입니다. 화면을 설명하려고 만든 합성 수치라 실제 값과 다릅니다.</p>
            </aside>
          </div>
        </div>
      </div>
    </section>
  );
};
