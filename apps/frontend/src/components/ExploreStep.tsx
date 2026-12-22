import { useEffect, useRef } from "react";
import type { ExploreTrack } from "@/flow/route";
import { PLAN_ON_SCREEN, stepCountWord, visibleTracks } from "@/lib/screenFlags";
import "./ExploreStep.css";

// 2026-11-22 사용자 정의 — Platform: 창업자·건물주 모두에게 상권의 온라인(SNS·IT) 데이터 · Page: 건물주가 올린 공실·배치도 사진을 창업자가 탐색
// 2026-11-29 사용자 「방금 만든 html 파일대로 PlaceOS 홈페이지에 배포」 — 네 단계: Page 와 계산 사이에 **Proposal**(입점 희망서 · 새로)을 두고,
// 그전 Proposal(입점 계산 · 트랙 키 posting)은 이름만 **Plan** 이 됐다 → docs/decision-proposal-plan-split-2026-11-29.md
// 같은 날 뒤 사용자 지시로 Plan 은 **계약 이후** 서비스가 됐다(인테리어 · 메뉴 → 시뮬레이션 → 결정 → 건물주 공유) → docs/decision-plan-after-contract-2026-11-29.md
const STEPS = [
  { track: "platform", label: "Platform", name: "상권", title: "어떤 상권에서 시작할까요?", description: "상권의 온라인 데이터(블로그·카페글·뉴스 언급, 검색 트렌드)와 어울리는 업종을 살펴보세요. 창업자도 건물주도 같은 자료를 봅니다." },
  { track: "page", label: "Page", name: "빈 자리", title: "어느 자리를 검토할까요?", description: "지도에서 건물과 층을 확인하세요. 건물주가 배치도 사진을 올린 층은 개략 배치도 대신 실제 배치도가 보입니다." },
  { track: "proposal", label: "Proposal", name: "입점 희망", title: "어떤 조건으로 건물주에게 전할까요?", description: "고른 자리의 건물주에게 건넬 입점 희망서를 PlaceOS 에 입력한 정보로 채워 PDF 로 저장하고, 매칭 · 계약이 어디까지 왔는지 봅니다." },
  { track: "posting", label: "Plan", name: "계획", title: "계약한 이 자리, 어떻게 열까요?", description: "계약을 맺은 뒤의 계획이에요. 상권 맞춤 인테리어와 메뉴를 정하고, 그걸 바탕으로 한 시뮬레이션으로 비용을 비교해 정한 뒤, 건물주가 미리 알도록 안내서로 건네세요." },
] as const;

const CONNECTIONS: Record<ExploreTrack, { label: string; input: string; output: string }> = {
  platform: { label: "Platform ▶ Page", input: "상권의 온라인 데이터와 업종을 살펴봅니다.", output: "선택한 상권·건물을 Page에서 이어서 확인합니다." },
  page: { label: "Page ▶ Proposal", input: "상권 안의 건물·층과 건물주가 올린 빈 자리를 확인합니다.", output: PLAN_ON_SCREEN
    ? "고른 건물 · 층은 Proposal 입점 희망서의 「계약하고 싶은 자리」로 이어져요. ‘이 자리로 입점 희망서 쓰기’로 넘어가고, 계약을 맺은 뒤의 인테리어 · 메뉴 · 비용은 Plan 에서 정합니다."
    : "고른 건물 · 층은 Proposal 입점 희망서의 「계약하고 싶은 자리」로 이어져요. ‘이 자리로 입점 희망서 쓰기’로 넘어갑니다." },
  // 2026-12-01 — Plan 을 화면에서 숨긴 동안(lib/screenFlags) Proposal 이 마지막 단계다: 「▶ Plan」과 「… Plan 에서 정합니다」를 뺀다
  proposal: PLAN_ON_SCREEN
    ? { label: "Proposal ▶ Plan", input: "PlaceOS 에 입력한 정보로 입점 희망서의 빈칸을 채우고, PDF 로 만들어 미리 본 뒤 저장합니다.", output: "건물주에게는 직접 건네요 — PlaceOS 는 대신 보내지 않고 수수료도 없습니다. 계약을 맺은 뒤의 인테리어 · 메뉴 · 비용은 Plan 에서 정합니다." }
    : { label: "Proposal", input: "PlaceOS 에 입력한 정보로 입점 희망서의 빈칸을 채우고, PDF 로 만들어 미리 본 뒤 저장합니다.", output: "건물주에게는 직접 건네요 — PlaceOS 는 대신 보내지 않고 수수료도 없습니다." },
  posting: { label: "Plan", input: "계약한 자리의 인테리어와 메뉴를 정하고, 계약 때 상의한 조건(권리금 등)을 넣어 비용 · 회수기간을 시뮬레이션합니다.", output: "계산을 저장해 비교하고 정한 뒤, 인테리어 · 시설 이동 · 공사 내용을 건물주가 미리 알도록 안내서로 만들어 직접 건넵니다." },
};

/** 건물주·창업자가 각자의 자리에서 이어 가는 길 — 레일·진입로는 그대로 두고 **더한다**(PPPP 화면 보존 규칙). */
const OWNER_LINKS: Partial<Record<ExploreTrack, { href: string; label: string }>> = {
  page: { href: "#/owner", label: "건물주이신가요? 빈 층 정보와 배치도 사진 올리기 →" },
  proposal: { href: "#/brief", label: "PlaceOS 에 입점 희망서 올리기 — 희망 상권에 확인 매물을 올린 건물주만 봅니다 →" },
};

/** 고른 상권(2026-12-22) — 창업자가 맞춤 상권에서 고른 후보를 세 화면에서 오간다. 레일 · 단계 · 상권 고르기는 그대로 두고 더한다 */
export function CandidateBar({ picks, current, onPick, note, focusCurrent }: {
  picks: { id: string; name: string }[]; current: string; onPick: (id: string) => void; note?: string;
  /** 이 줄이 새로 그려질 때 지금 상권 단추로 초점을 둔다 — 방금 이 줄에서 눌러 바꾼 상권일 때 */
  focusCurrent?: boolean;
}) {
  const pressed = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!focusCurrent) return;
    // 휴대폰 시트는 칸이 찬 것을 센 다음에야 보인다(MapHost) — 보일 때까지 몇 프레임 더 해 본다. 그 사이 다른 곳이 초점을 받았으면 그대로 둔다
    let frame = 0, left = 10;
    const focus = () => {
      if (document.activeElement !== document.body) return;
      pressed.current?.focus({ preventScroll: true });
      if (left--) frame = requestAnimationFrame(focus);
    };
    focus();
    return () => cancelAnimationFrame(frame);
  }, [focusCurrent]);
  return <div className="candidate-bar" role="group" aria-label="고른 상권">
    <span>고른 상권</span>
    {picks.map((p) => <button key={p.id} ref={p.id === current ? pressed : undefined} type="button" aria-pressed={p.id === current} onClick={() => onPick(p.id)}>{p.name}</button>)}
    {note && <small>{note}</small>}
  </div>;
}

export function ExploreStepHeader({ track, onNavigate }: { track: ExploreTrack; onNavigate?: (track: ExploreTrack) => void }) {
  // 화면에 보이는 단계만 센다(2026-12-01 Plan 숨김 — lib/screenFlags). 숨긴 트랙의 머리가 그려지면(설정을 켠 테스트 등) 전부로 센다
  const shown = visibleTracks(STEPS);
  const steps = shown.some((step) => step.track === track) ? shown : [...STEPS];
  const index = steps.findIndex((step) => step.track === track);
  const current = steps[index];
  const connection = CONNECTIONS[track];
  return <header className="explore-step-header">
    <p className="explore-step-count">{index + 1} / {steps.length} · {current.label.toUpperCase()}</p>
    <ol aria-label={`${stepCountWord(steps.length)} 단계 진행 순서`}>{steps.map((step, i) => <li key={step.track}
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
