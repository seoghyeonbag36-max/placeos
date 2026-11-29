import type { ExploreTrack } from "@/flow/route";
import "./ExploreStep.css";

// 2026-11-22 사용자 정의 — Platform: 창업자·건물주 모두에게 상권의 온라인(SNS·IT) 데이터 · Page: 건물주가 올린 공실·배치도 사진을 창업자가 탐색
// 2026-11-29 사용자 「방금 만든 html 파일대로 PlaceOS 홈페이지에 배포」 — 네 단계: Page 와 계산 사이에 **Proposal**(입점 희망서 · 새로)을 두고,
// 그전 Proposal(입점 계산 · 트랙 키 posting)은 이름만 **Plan** 이 됐다 → docs/decision-proposal-plan-split-2026-11-29.md
const STEPS = [
  { track: "platform", label: "Platform", name: "상권", title: "어떤 상권에서 시작할까요?", description: "상권의 온라인 데이터(블로그·카페글·뉴스 언급, 검색 트렌드)와 어울리는 업종을 살펴보세요. 창업자도 건물주도 같은 자료를 봅니다." },
  { track: "page", label: "Page", name: "빈 자리", title: "어느 자리를 검토할까요?", description: "지도에서 건물과 층을 확인하세요. 건물주가 배치도 사진을 올린 층은 개략 배치도 대신 실제 배치도가 보입니다." },
  { track: "proposal", label: "Proposal", name: "입점 희망", title: "어떤 조건으로 건물주에게 전할까요?", description: "고른 자리의 건물주에게 건넬 입점 희망서를 PlaceOS 에 입력한 정보로 채워 PDF 로 저장하고, 매칭 · 계약이 어디까지 왔는지 봅니다." },
  { track: "posting", label: "Plan", name: "계획", title: "이 자리, 계산해 보면 어떤가요?", description: "고른 자리의 비용과 회수기간, 메뉴 · 고정비, 위험을 따져 보세요. 계산한 값은 입점 희망서에 저절로 들어가지 않습니다." },
] as const;

const CONNECTIONS: Record<ExploreTrack, { label: string; input: string; output: string }> = {
  platform: { label: "Platform ▶ Page", input: "상권의 온라인 데이터와 업종을 살펴봅니다.", output: "선택한 상권·건물을 Page에서 이어서 확인합니다." },
  page: { label: "Page ▶ Proposal", input: "상권 안의 건물·층과 건물주가 올린 빈 자리를 확인합니다.", output: "고른 건물 · 층은 Proposal 입점 희망서의 「계약하고 싶은 자리」로 이어지고, ‘이 자리 비용 확인’을 누르면 Plan 에서 비용을 계산합니다." },
  proposal: { label: "Proposal ▶ Plan", input: "PlaceOS 에 입력한 정보로 입점 희망서의 빈칸을 채우고, PDF 로 만들어 미리 본 뒤 저장합니다.", output: "건물주에게는 직접 건네요 — PlaceOS 는 대신 보내지 않고 수수료도 없습니다. 이 자리의 비용은 Plan 에서 계산합니다." },
  posting: { label: "Plan", input: "선택한 자리의 계약 조건과 비용 · 회수기간 · 메뉴를 따져 봅니다.", output: "계산을 저장해 다른 자리나 계약 조건과 비교하고, 결정했으면 Proposal 에서 입점 희망서를 씁니다." },
};

/** 건물주·창업자가 각자의 자리에서 이어 가는 길 — 레일·진입로는 그대로 두고 **더한다**(PPPP 화면 보존 규칙). */
const OWNER_LINKS: Partial<Record<ExploreTrack, { href: string; label: string }>> = {
  page: { href: "#/owner", label: "건물주이신가요? 빈 층 정보와 배치도 사진 올리기 →" },
  proposal: { href: "#/brief", label: "PlaceOS 에 입점 희망서 올리기 — 희망 상권에 확인 매물을 올린 건물주만 봅니다 →" },
};

export function ExploreStepHeader({ track, onNavigate }: { track: ExploreTrack; onNavigate?: (track: ExploreTrack) => void }) {
  const index = STEPS.findIndex((step) => step.track === track);
  const current = STEPS[index];
  const connection = CONNECTIONS[track];
  return <header className="explore-step-header">
    <p className="explore-step-count">{index + 1} / {STEPS.length} · {current.label.toUpperCase()}</p>
    <ol aria-label="네 단계 진행 순서">{STEPS.map((step, i) => <li key={step.track}
      aria-current={step.track === track ? "step" : undefined}>
      {onNavigate ? <button type="button" onClick={() => onNavigate(step.track)}
        aria-label={`${step.label} · ${step.name}`} aria-current={step.track === track ? "step" : undefined}>
        <span>{i + 1}</span><span className="explore-step-name">{step.label}<small>{step.name}</small></span>
      </button> : <><span>{i + 1}</span>{step.name}</>}
    </li>)}</ol>
    <h1>{current.title}</h1><p className="explore-step-description">{current.description}</p>
    <div className="explore-step-connection" role="note" aria-label="기능 연결">
      <strong>{connection.label}</strong>
      <p>{connection.input} {connection.output}</p>
      {OWNER_LINKS[track] && <p className="explore-step-owner"><a href={OWNER_LINKS[track]!.href}>{OWNER_LINKS[track]!.label}</a></p>}
    </div>
  </header>;
}

export function ExploreStepFooter({ onPrevious, onNext, nextLabel, disabled = false }: {
  onPrevious?: () => void;
  onNext?: () => void;
  nextLabel?: string;
  disabled?: boolean;
}) {
  return <div className="explore-step-footer">
    {onPrevious && <button type="button" onClick={onPrevious}>이전 단계</button>}
    {onNext && <button type="button" className="explore-step-next" disabled={disabled} onClick={onNext}>{nextLabel} →</button>}
  </div>;
}
