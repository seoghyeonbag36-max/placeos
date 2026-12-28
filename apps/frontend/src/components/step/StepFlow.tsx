import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { TrackKey } from "@/design/tokens/colors";
import { hashWithStep, stepOf, trackOfHash } from "@/flow/route";
import { countStep } from "@/lib/stepCount";
import "./StepFlow.css";

/**
 * StepFlow — **한 페이지에 한 질문**씩 넘기는 트랙 화면 틀(2026-11-30 · 화면설계서 6판 6-1 · 사용자 승인). 네 트랙이 다 쓴다.
 *
 * 틀(2026-12-24 「예시 그대로」 — docs/decision-panel-tabs-stage-2026-12-24.md):
 *   질문 띠 — 트랙의 옅은 색 면. 도크의 지금 탭과 한 면으로 이어진다: (앞 줄 `lead`) · ← 뒤로 · 진행 막대(눌러서 앞 단계로) · 「3 / 9」 · 질문 · 한 줄 설명
 *   본문 — 여기만 스크롤한다: 입력 · 답 · (옆 요약 `aside`) · (맨 끝 `after`)
 *   아래 고정 「다음」 버튼 — 둘째 단계부터는 그 왼쪽에 「이전」(2026-12-27 사용자 지시 · 「다음」이 없는 단계에도 둔다)
 * 그전에는 지도 위 패널(sheet)에서 띠와 버튼이 스크롤 안에 붙어 다녀, 접기 단추를 덮거나 본문 가운데 떠 있곤 했다.
 *
 * - **본문은 단계(`id`)가 아니라 `body` 가 하나씩 그린다** — 한 컴포넌트(인테리어 · 메뉴 · 안내서)가 여러 단계에 걸치면 같은 `body` 를 주고,
 *   그 컴포넌트가 지금 단계를 받아 일부만 보인다. 그래야 단계를 오가도 입력 · 3D 배치가 언마운트로 사라지지 않는다(방문한 본문은 숨길 뿐 지우지 않는다).
 * - 단계는 주소에 남는다(`&step=3`) — 단계마다 기록을 남겨 브라우저 · 휴대폰 **뒤로가기가 앞 단계로** 간다.
 *   `step` 이 없으면 부모가 준 `activeId` 를 따른다(저장한 초안 · 인계).
 * - 필수 칸이 비면(`ready === false`) 「다음」은 비활성이고 이유 한 줄(`reason`)을 곁에 둔다 — 눌러도 아무 일 없는 버튼을 두지 않는다.
 */
export interface StepDef {
  id: string;
  /** 이 단계가 보일 본문의 키 — `bodies[body]` */
  body: string;
  /** 질문(해요체 한 줄) */
  title: string;
  hint?: ReactNode;
  /** 하단 버튼 글 — 기본 「다음」. 마지막 단계에는 보통 행동을 적는다 */
  cta?: string;
  /** false 면 「다음」 비활성 */
  ready?: boolean;
  /** 비활성인 이유(버튼 위 한 줄) */
  reason?: string;
  /** 선택 단계 — 「건너뛰기」를 둔다 */
  optional?: boolean;
  /** true 면 하단 버튼을 그리지 않는다(본문이 스스로 다음으로 넘기는 단계 — 마지막 결과 화면) */
  hideCta?: boolean;
  /** 넓게 쓰는 단계(3D 편집 · 미리보기) — 가운데 한 단 폭을 넓힌다 */
  wide?: boolean;
  /** 하단 버튼 왼쪽의 보조 버튼(앞 화면으로 돌아가기 같은) */
  secondary?: { label: string; onClick: () => void };
}

export default function StepFlow({ track, label, steps, bodies, activeId, onChange, onDone, aside, lead, after, variant = "page" }: {
  /** 「sheet」 = 무대 옆 좁은 패널(Platform · Page — 2026-11-30 6-2): 글자와 여백이 한 단 작다. 틀은 「page」와 같다 */
  variant?: "page" | "sheet";
  /** 질문 띠 맨 위 한 줄 — 어느 상권인지 · 몇 동인지(Page) */
  lead?: ReactNode;
  /** 본문 맨 끝 — 세 단계가 어떻게 이어지는지 같은 조용한 설명. 첫 단계에만 펼쳐 두고 그다음부터는 접는다(2026-12-26) */
  after?: ReactNode;
  track: TrackKey;
  /** 화면 이름(영역 이름) — 「입점 희망서」 · 「입점 계산」 */
  label: string;
  steps: StepDef[];
  bodies: Record<string, ReactNode>;
  activeId: string;
  onChange: (id: string) => void;
  /** 마지막 단계에서 「다음」(= cta)을 눌렀을 때 — 없으면 마지막 단계에는 하단 버튼이 없다 */
  onDone?: () => void;
  /** 데스크톱 1100px 이상에서 가운데 단 오른쪽에 붙는 요약 카드 */
  aside?: ReactNode;
}) {
  const index = Math.max(0, steps.findIndex((s) => s.id === activeId));
  const current = steps[index];
  const total = steps.length;
  const heading = useRef<HTMLHeadingElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const reasonId = useId();
  // 방문한 본문은 숨길 뿐 지우지 않는다 — 렌더 중에 더한다(ConsolePages 와 같은 방식)
  const [visited, setVisited] = useState(() => new Set([current.body]));
  if (!visited.has(current.body)) setVisited((previous) => new Set([...previous, current.body]));

  // 주소 ↔ 단계. 처음에는 주소의 step 이 부모 값보다 앞선다(주소를 연 사람이 고른 것) · 단계가 바뀌면 기록을 남긴다
  const firstRun = useRef(true);
  const fromUrl = useCallback(() => {
    const n = stepOf(window.location.hash);
    const target = n != null ? steps[n - 1] : undefined;
    if (target && target.id !== activeId) onChange(target.id);
    return target;
  }, [steps, activeId, onChange]);
  useEffect(() => {
    if (!firstRun.current) return;
    firstRun.current = false;
    const target = fromUrl();
    // 주소에 step 이 없는데 첫 단계가 아니면(저장한 초안으로 열림) 주소를 맞춰 둔다 — 기록은 늘리지 않는다
    if (!target && index > 0) window.history.replaceState(window.history.state, "", hashWithStep(window.location.hash, index + 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 단계가 바뀔 때마다 주소에 적는다(첫 단계는 step 을 뗀다 — 깨끗한 주소)
  const lastWritten = useRef(index);
  useEffect(() => {
    if (lastWritten.current === index) return;
    lastWritten.current = index;
    // 주소가 이미 다른 트랙의 것이면(화면이 막 바뀌는 중) 그 주소를 건드리지 않는다
    if (trackOfHash(window.location.hash) !== track) return;
    const next = hashWithStep(window.location.hash, index === 0 ? null : index + 1);
    if (next !== window.location.hash) window.history.pushState(window.history.state, "", next);
  }, [index, track]);
  // 뒤로가기 · 앞으로가기 — 주소의 step 을 따라간다.
  // ⚠ 리스너는 **한 번만** 달고 최신 값은 ref 로 읽는다. 값이 바뀔 때마다 다시 달면(effect 의존성) 진짜 popstate 가 불리는 도중에
  //   App 의 hashchange 처리가 만든 재렌더가 이 리스너를 떼고 새로 달아, 새 리스너는 이미 시작된 그 이벤트를 못 받는다
  //   (네이티브 이벤트는 리스너 사이마다 마이크로태스크가 돈다 — 스크립트로 쏜 이벤트로는 재현되지 않는다 · 2026-11-30 실화면).
  const latest = useRef({ steps, activeId, onChange });
  useEffect(() => { latest.current = { steps, activeId, onChange }; });
  useEffect(() => {
    const on = () => {
      const { steps: all, activeId: now, onChange: change } = latest.current;
      // 뒤로가기가 **다른 트랙**의 주소로 가는 중이면(곧 이 화면이 내려간다) 따라가지 않는다 — 따라가면 그 주소에 엉뚱한 step 기록을 남긴다
      if (trackOfHash(window.location.hash) !== track) return;
      const n = stepOf(window.location.hash);
      const target = all[n == null ? 0 : n - 1];
      if (target && target.id !== now) { lastWritten.current = all.indexOf(target); change(target.id); }
    };
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, [track]);

  const moved = useRef(false);
  // 열린 단계를 센다 — 하루 합계만(lib/stepCount). 주소의 step 으로 곧 옮겨 갈 첫 그림은 연 것이 아니다
  useEffect(() => {
    const n = moved.current ? null : stepOf(window.location.hash);
    if (n == null || !steps[n - 1] || steps[n - 1].id === current.id) countStep(`${track}-${current.id}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, current.id]);
  // 단계가 바뀌면 제목으로 초점 · 맨 위로(첫 렌더는 건너뛴다 — 화면을 열자마자 초점을 뺏지 않는다)
  useEffect(() => {
    if (!moved.current) { moved.current = true; return; }
    scroller.current?.scrollTo?.({ top: 0 });
    heading.current?.focus({ preventScroll: true });
  }, [current.id]);

  const go = (to: number) => onChange(steps[Math.max(0, Math.min(total - 1, to))].id);
  const isLast = index === total - 1;
  const ready = current.ready !== false;
  const showCta = !current.hideCta && (!isLast || !!onDone || !!current.cta);
  const next = () => { if (!ready) return; if (isLast) onDone?.(); else go(index + 1); };
  const bodyKeys = useMemo(() => [...new Set(steps.map((s) => s.body))], [steps]);

  return <section className={"stepflow" + (variant === "sheet" ? " is-sheet" : "") + (current.wide ? " is-wide" : "") + (aside ? " has-aside" : "")} data-track={track} aria-label={label}>
    <div className="stepflow-band">
      {lead && <div className="stepflow-lead">{lead}</div>}
      <div className="stepflow-bar">
        <button type="button" className="stepflow-back" aria-label="이전 단계" disabled={index === 0} onClick={() => go(index - 1)}>‹</button>
        <ol className="stepflow-prog" aria-label={`${label} 진행`}>{steps.map((s, i) => <li key={s.id} className={i <= index ? "is-done" : ""}
          aria-current={i === index ? "step" : undefined}>
          {i < index
            ? <button type="button" aria-label={`${i + 1}단계 ${s.title}로 돌아가기`} onClick={() => go(i)} />
            : <span aria-hidden />}
        </li>)}</ol>
        <span className="stepflow-count" aria-label={`${total}단계 중 ${index + 1}단계`}>{index + 1} / {total}</span>
      </div>
      <h2 className="stepflow-title" ref={heading} tabIndex={-1}>{current.title}</h2>
      {current.hint && <p className="stepflow-hint">{current.hint}</p>}
    </div>
    <div className="stepflow-scroll" ref={scroller}>
      <div className="stepflow-grid">
        <div className="stepflow-col">
          {bodyKeys.map((key) => (visited.has(key) || key === current.body)
            ? <div key={key} className="stepflow-body" hidden={key !== current.body}>{bodies[key]}</div> : null)}
        </div>
        {aside && <aside className="stepflow-aside" aria-label="지금까지 정한 것">{aside}</aside>}
      </div>
      {after && (index === 0 ? <div className="stepflow-after">{after}</div>
        : <details className="stepflow-after"><summary>단계가 이어지는 방식</summary>{after}</details>)}
    </div>
    {(index > 0 || showCta || current.secondary || current.optional) && <div className="stepflow-cta">
      {!ready && current.reason && <p id={reasonId} className="stepflow-reason" role="status">{current.reason}</p>}
      {index > 0 && <button type="button" className="stepflow-skip stepflow-prev" onClick={() => go(index - 1)}>이전</button>}
      {current.secondary &&<button type="button" className="stepflow-skip" onClick={current.secondary.onClick}>{current.secondary.label}</button>}
      {current.optional && !isLast && <button type="button" className="stepflow-skip" onClick={() => go(index + 1)}>건너뛰기</button>}
      {showCta && <button type="button" className="stepflow-next" disabled={!ready} aria-describedby={!ready && current.reason ? reasonId : undefined}
        onClick={next}>{current.cta ?? "다음"}</button>}
    </div>}
  </section>;
}
