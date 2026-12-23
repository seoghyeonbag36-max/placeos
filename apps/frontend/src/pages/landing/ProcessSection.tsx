import type { CSSProperties } from "react";
import { showsDistrictTypes } from "@/lib/siteScope";
import { Eyebrow } from "./ui";

/** 네 단계 — 시안 그대로. 고친 곳: 둘째 · 셋째의 「동 단위 · 후보 동 · 업종별 생존률 · 공실 매물」(PlaceOS 는 상권 단위로 보고 생존률을 보여 주지 않는다,
 *  빈 자리는 추정 빈 층과 건물주 확인 매물이다) · 셋째의 「그 자리에 어떤 점포가 있었는지」(앱의 이력은 지번 단위 인허가라 층·호실을 모른다 —
 *  components/twin/HistoryTimeline) · 넷째 끝의 건물주와 이야기하는 길(입점 희망서 = Proposal).
 *  2026-12-20: 넷째 「비용과 사업성으로 결정합니다」(초기 비용 · 손익분기점 · 회수 기간)는 화면에서 숨긴 옛 Posting 계산이라
 *  지금 Proposal 이 하는 일(입점 희망서 PDF 를 직접 건넨다)로 바꿨다(사용자 지시).
 *  2026-12-23: 첫째 「업종과 예산을 정합니다」를 창업자 경로가 실제로 처음 묻는 것(업종 · 손님 · 영업 시간 · 파는 것)으로 바꿨다(사용자 지시) —
 *  예산은 앞에서 묻지 않는다. 서울 밖 전용 주소(고양·파주 · 광주)는 업종 다음이 바로 상권이라 손님 · 시간 · 파는 것을 적지 않는다(lib/siteScope) */
const STEPS = [
  showsDistrictTypes() ? {
    title: "업종과 손님을 정합니다",
    body: "열고 싶은 업종을 고르고, 원하는 손님과 영업 시간, 파는 것을 답합니다. 이 답이 상권을 비교하는 기준이 됩니다.",
    output: "업종 · 손님 · 영업 시간 · 파는 것",
  } : {
    title: "업종을 정합니다",
    body: "열고 싶은 업종을 고릅니다. 이 업종이 상권을 비교하는 기준이 됩니다.",
    output: "업종",
  },
  {
    title: "상권을 비교해 후보를 고릅니다",
    body: "지도에서 상권을 고르고 유동인구, 공실, 임대 시세, 어울리는 업종 순위를 나란히 놓고 후보를 줄입니다.",
    output: "후보 상권 2~3곳",
  },
  {
    title: "빈 자리와 층을 확인합니다",
    body: "후보 상권의 빈 자리를 지도에서 보고, 건물의 어느 층이 비었는지, 그 지번에서 어떤 업종이 문을 열고 닫았는지 인허가 이력으로 봅니다.",
    output: "검토할 매물 목록",
  },
  {
    title: "입점 희망서로 건물주에게 전합니다",
    body: "고른 자리와 PlaceOS 에 입력한 값으로 입점 희망서의 빈칸을 채워 PDF 로 만들고, 건물주에게 직접 건넵니다. 문의 · 방문 · 조건 제안은 두 사람이 직접 주고받습니다.",
    output: "입점 희망서 PDF",
  },
];

/** 05 이용 방법 — 이 목록이 그전 「이렇게 이용합니다」(펼친 이용 순서 · 2026-11-19 사용자 결정)를 맡는다. 접지 않는다(Help.test) */
export const ProcessSection = () => (
  <section id="process" aria-labelledby="process-title" className="lh-section lh-bg-surface lh-border-t">
    <div className="lh-container lh-grid lh-process">
      <div className="lh-process-head">
        <div className="lh-process-sticky">
          <Eyebrow index="05">이용 방법</Eyebrow>
          <h2 id="process-title" className="lh-h2 lh-reveal">
            네 단계면{" "}
            <br />
            입점 검토가{" "}
            <br />
            끝납니다
          </h2>
          <p className="lh-lead lh-reveal lh-process-lead">가입 없이 상권 지도를 바로 열 수 있습니다. 시범 운영 기간에는 결제가 필요 없습니다.</p>
        </div>
      </div>

      <ol className="lh-steps" aria-labelledby="process-title">
        {STEPS.map((step, index) => (
          <li key={step.title} className="lh-reveal lh-step" style={{ "--lh-reveal-delay": `${index * 70}ms` } as CSSProperties}>
            <span aria-hidden="true" data-deco className={`lh-label lh-step-no${index === STEPS.length - 1 ? " is-last" : ""}`}>0{index + 1}</span>
            <div className="lh-step-body">
              <h3 className="lh-h3">
                <span className="lh-sr-only">{index + 1}단계: </span>
                {step.title}
              </h3>
              <p>{step.body}</p>
              <p className="lh-step-output">
                <span className="lh-label lh-muted">Output</span>
                <span>{step.output}</span>
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  </section>
);
