/**
 * 흐름 부품 — 화면설계서 5판 §6. 새 흐름(질문·결과·허브 화면)은 이 파일의 부품만 쓴다.
 * 지도 탐색(종전 4트랙)은 종전 부품(design/components)을 그대로 쓴다.
 *
 * 출처 표기는 설계서 §3-3 에 있다(TDS Top·ListRow·FixedBottomCTA·Toast·BottomSheet·Result · Montage Card·Action area).
 */
import { useEffect, useId, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { back, go } from "./route";

/* ── 아이콘 — 장식이다(버튼에 aria-label 이 있다) ─────────────────────────── */
export const IconBack = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const IconHeart = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
);
export const IconChevron = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
);

/* ── 화면 뼈대 — §4-1 다섯 칸 ─────────────────────────────────────────────── */

export interface FlowScreenProps {
  /** 「뒤로」가 갈 앞 화면(흐름 안 기록이 없을 때). null 이면 뒤로 버튼이 없다(흐름의 첫 화면) */
  back?: string | null;
  /** 상단 바 오른쪽 하나 — 닫기 · ♡ · 지도 */
  right?: ReactNode;
  /** ② 맥락 캡션 — 지금 단계와 앞에서 고른 것 */
  caption?: ReactNode;
  /** 제목 위 띠(기본 예시 알림 등) */
  banner?: ReactNode;
  /** ③ 질문 또는 결론 하나 */
  title: ReactNode;
  /** 제목의 개수가 필터로 바뀌는 화면(R3)은 읽어 준다 */
  titleLive?: boolean;
  /** ④ 왜 묻는지 / 어떻게 읽는지 한 줄 */
  sub?: ReactNode;
  /** ⑥ 하단 고정 버튼 */
  cta?: ReactNode;
  /** 목록·비교 화면(최대 960) — 질문 화면은 560 한 열 */
  wide?: boolean;
  /** 지도와 목록을 나란히 놓는 화면(최대 1320 · 2026-11-08 상권 고르기 지도) — 좁은 화면에서는 지도 위 · 목록 아래 */
  mapWide?: boolean;
  /** 넓은 화면에서 본문 오른쪽에 붙박이로 두는 칸(맞춤 상권의 지도 · 비교표 · 2026-12-27) — 하단 버튼은 왼쪽 칸 아래에만 선다 */
  aside?: ReactNode;
  /** 허브 화면의 탭 */
  tab?: "home" | "explore" | "me";
  /** 허브 화면은 상단 바 대신 제목 바 */
  hub?: boolean;
  children?: ReactNode;
}

export function FlowScreen({ back: backTo, right, caption, banner, title, titleLive, sub, cta, wide, mapWide, aside, tab, hub, children }: FlowScreenProps) {
  const h1 = useRef<HTMLHeadingElement>(null);
  // 화면이 바뀌면 새 질문에 포커스 — 스크린리더가 새 질문부터 읽는다(§9). 화면 맨 위로도 올린다.
  useEffect(() => {
    document.documentElement.scrollTop = 0;
    h1.current?.focus({ preventScroll: true });
  }, []);
  // 비동기 목록이 다시 그려진 뒤 복원한다. 로딩 중 높이가 부족하면 다음 렌더에서 잇는다.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    const top = window.history.state?.flowScroll;
    if (typeof top !== "number" || top <= 0) { restored.current = true; return; }
    if (document.documentElement.scrollHeight - window.innerHeight < top) return;
    document.documentElement.scrollTop = top;
    restored.current = true;
  });
  return (
    <div className={"fl-screen" + (wide ? " is-wide" : "") + (mapWide ? " is-mapwide" : "") + (aside ? " is-split" : "") + (cta ? " has-cta" : "") + (tab ? " has-tab" : "")}>
      {hub ? (
        <header className="fl-bar fl-hubbar">
          <span className="fl-wordmark" aria-hidden="true"><span className="fl-mark">P</span>PlaceOS</span>
          <span className="fl-grow" />
          {tab && <TabBar current={tab} desktop />}
        </header>
      ) : (
        <header className="fl-bar">
          {backTo != null && (
            <button type="button" className="fl-iconbtn" aria-label="뒤로" onClick={() => back(backTo)}><IconBack /></button>
          )}
          <span className="fl-grow" />
          {right}
        </header>
      )}
      <main className="fl-main">
        {banner}
        {caption && <p className="fl-caption">{caption}</p>}
        <h1 ref={h1} tabIndex={-1} className="fl-title" aria-live={titleLive ? "polite" : undefined}>{title}</h1>
        {sub && <p className="fl-sub">{sub}</p>}
        <div className="fl-body">{children}</div>
        {aside && <div className="fl-side">{aside}</div>}
      </main>
      {cta}
      {tab && <TabBar current={tab} />}
    </div>
  );
}

/** 상단 바 오른쪽 「닫기」 — 흐름에서 나가는 길(홈으로) */
export const CloseButton = () => (
  <button type="button" className="fl-textbtn" onClick={() => go("/home")}>닫기</button>
);

/** ♡ 후보 저장 — 눌린 상태를 읽어 준다(Montage Card 의 Toggle icon) */
export function SaveHeart({ saved, onClick, label = "후보로 저장" }: { saved: boolean; onClick: () => void; label?: string }) {
  return (
    <button type="button" className={"fl-iconbtn fl-heart" + (saved ? " is-on" : "")} aria-pressed={saved} aria-label={label} onClick={onClick}>
      <IconHeart filled={saved} />
    </button>
  );
}

/* ── 선택지 — 누르면 바로 다음 화면(§4-1 ⑤) ──────────────────────────────── */

export interface Choice<T extends string> {
  value: T;
  title: ReactNode;
  desc?: ReactNode;
  /** 오른쪽 값 — 그 선택지의 결과 개수 등 */
  aside?: ReactNode;
  disabled?: boolean;
}

/** 라디오 묶음. 화살표로 옮기고 Enter·Space·클릭으로 고른다. 고르면 `onChoose` — 화면이 다음으로 보낸다 */
export function ChoiceList<T extends string>({ label, options, value, onChoose, tiles }: {
  label: string; options: Choice<T>[]; value: T | null | undefined; onChoose: (v: T) => void;
  /** 업종처럼 짧은 선택지가 많으면 타일(3열) · 한 낱말짜리면 낮은 타일("short") · 다른 질문 아래 붙는 작은 질문이면 칩("chip") */
  tiles?: boolean | "short" | "chip";
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const selected = options.findIndex((o) => o.value === value);
  const focusable = selected >= 0 && !options[selected].disabled ? selected : enabled[0];
  const move = (from: number, step: number) => {
    const pos = enabled.indexOf(from);
    const next = enabled[(pos + step + enabled.length) % enabled.length];
    refs.current[next]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    const step = tiles ? { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
      : { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (step) { e.preventDefault(); move(i, step); }
  };
  return (
    <div role="radiogroup" aria-label={label} className={tiles === "chip" ? "fl-chips is-wrap" : tiles ? "fl-tiles" + (tiles === "short" ? " is-short" : "") : "fl-choices"}>
      {options.map((o, i) => (
        <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio"
          aria-checked={o.value === value} disabled={o.disabled} tabIndex={i === focusable ? 0 : -1}
          className={(tiles === "chip" ? "fl-chip" : tiles ? "fl-tile" : "fl-choice") + (o.value === value ? " is-on" : "")}
          onClick={() => onChoose(o.value)} onKeyDown={(e) => onKey(e, i)}>
          <span className="fl-choice-main">
            <span className="fl-choice-title">{o.title}</span>
            {o.desc && <span className="fl-choice-desc">{o.desc}</span>}
          </span>
          {o.aside != null && <span className="fl-choice-aside">{o.aside}</span>}
        </button>
      ))}
    </div>
  );
}

/** 여러 개 고르는 낮은 타일 — 누르면 담고 뺀다(다음 화면으로 가지 않는다). 누른 순서가 아니라 선택지 순서로 담는다 */
export function CheckTiles<T extends string>({ label, options, value, onChange }: {
  label: string; options: { value: T; title: string; desc?: string; disabled?: boolean }[]; value: T[]; onChange: (next: T[]) => void;
}) {
  return (
    <div role="group" aria-label={label} className="fl-tiles is-short">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button key={o.value} type="button" role="checkbox" aria-checked={on} disabled={o.disabled} className={"fl-tile" + (on ? " is-on" : "")}
            onClick={() => onChange(options.map((x) => x.value).filter((v) => (v === o.value ? !on : value.includes(v))))}>
            <span className="fl-choice-main">
              <span className="fl-choice-title">{o.title}</span>
              {o.desc && <span className="fl-choice-desc">{o.desc}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ── 목록 행 — 순위·상권(TDS ListRow) ──────────────────────────────────────── */

export function RowList({ label, children }: { label: string; children: ReactNode }) {
  return <ul className="fl-rows" aria-label={label}>{children}</ul>;
}

export function Row({ rank, title, meta, right, onClick, pinned, current, action }: {
  rank?: ReactNode; title: ReactNode; meta?: ReactNode; right?: ReactNode;
  onClick?: () => void; pinned?: boolean; current?: boolean;
  /** 행 버튼 **바깥**의 별도 버튼(지우기 등) — 버튼 안에 버튼을 넣지 않는다 */
  action?: ReactNode;
}) {
  const inner = <>
    {rank !== undefined && <span className="fl-row-rank" aria-hidden={typeof rank !== "string" && typeof rank !== "number"}>{rank}</span>}
    <span className="fl-row-main"><span className="fl-row-title">{title}</span>{meta && <span className="fl-row-meta">{meta}</span>}</span>
    {right && <span className="fl-row-right">{right}</span>}
    {onClick && <span className="fl-row-chev"><IconChevron /></span>}
  </>;
  return (
    <li className={"fl-row" + (pinned ? " is-pinned" : "")} aria-current={current ? "true" : undefined}>
      {onClick ? <button type="button" className="fl-row-btn" onClick={onClick}>{inner}</button> : <div className="fl-row-btn">{inner}</div>}
      {action && <span className="fl-row-action">{action}</span>}
    </li>
  );
}

/* ── 하단 고정 버튼 — TDS FixedBottomCTA · Montage Action area ─────────────── */

export interface CtaAction { label: string; onClick: () => void; disabled?: boolean; busy?: boolean }

/** 화면 아래 여백(`.fl-screen.has-cta`)은 이 영역의 실제 높이(`--fl-cta-h`)를 따른다 — 위 한 줄(note)이 글자 확대 · 좁은 폭에서
 *  두 줄로 접히면 영역이 커지는데, 고정값으로 비워 두면 본문 마지막 줄이 그 밑에 깔린다(2026-11-01 검증 · R2 「네 단계」 한 줄).
 *  note 는 주 버튼의 설명으로 묶는다(aria-describedby) — 버튼 사이를 건너뛰며 듣는 화면 낭독기도 그 한 줄을 듣는다. */
export function BottomCTA({ primary, secondary, note, stack }: {
  primary: CtaAction; secondary?: CtaAction; note?: ReactNode;
  /** 주 버튼을 앞에 — 좁은 화면에서는 위아래로 쌓는다(두 이름이 모두 길 때 · 2026-12-27) */
  stack?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const noteId = useId();
  useLayoutEffect(() => {
    const el = box.current;
    const screen = el?.closest<HTMLElement>(".fl-screen");
    if (!el || !screen) return;
    const measure = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      // 잴 수 없으면(높이 0 — jsdom 등) 값을 걸지 않아 CSS 의 기본값을 쓴다
      if (h > 0) screen.style.setProperty("--fl-cta-h", `${h}px`);
      else screen.style.removeProperty("--fl-cta-h");
    };
    measure();
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      screen.style.removeProperty("--fl-cta-h");
    };
  }, []);
  const weak = secondary && (
    <button type="button" className="fl-btn fl-btn-weak" disabled={secondary.disabled} onClick={secondary.onClick}>{secondary.label}</button>
  );
  return (
    <div className="fl-cta" ref={box}>
      {note && <p id={noteId} className="fl-cta-note">{note}</p>}
      <div className={"fl-cta-row" + (secondary ? (stack ? " is-double is-stack" : " is-double") : "")}>
        {!stack && weak}
        <button type="button" className="fl-btn fl-btn-strong" disabled={primary.disabled || primary.busy}
          aria-busy={primary.busy || undefined} aria-describedby={note ? noteId : undefined}
          onClick={primary.onClick}>{primary.label}</button>
        {stack && weak}
      </div>
    </div>
  );
}

/** 본문 안 보조 행동 — 텍스트 버튼(「다른 상권 직접 고르기」 등) */
export function TextButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return <button type="button" className="fl-link" onClick={onClick}>{children}</button>;
}

/* ── 금액 칸 — TDS TextField big + 접미사(단위가 입력 중에도 보인다) ─────────── */

export function MoneyField({ label, value, onChange, suffix = "만원", autoFocus, hint, onEnter }: {
  label: string; value: string; onChange: (text: string) => void; suffix?: string;
  autoFocus?: boolean; hint?: ReactNode; onEnter?: () => void;
}) {
  const id = useId();
  return (
    <div className="fl-money">
      <label htmlFor={id} className="fl-money-label">{label}<span className="sr-only"> (단위 {suffix})</span></label>
      <div className="fl-money-box">
        <input id={id} inputMode="numeric" autoComplete="off" autoFocus={autoFocus} value={value}
          onChange={(e) => {
            const digits = e.target.value.replace(/[^\d]/g, "").slice(0, 9);
            onChange(digits ? Number(digits).toLocaleString("ko-KR") : "");
          }}
          onKeyDown={(e) => { if (e.key === "Enter" && onEnter) { e.preventDefault(); onEnter(); } }} />
        <span className="fl-money-suffix" aria-hidden="true">{suffix}</span>
      </div>
      {hint && <p className="fl-money-hint">{hint}</p>}
    </div>
  );
}

/* ── 시트 — 로그인 · 「왜 이 순서인가요?」(TDS BottomSheet) ─────────────────── */

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const node = ref.current;
    if (!open || !node) return;
    const previous = document.activeElement as HTMLElement | null;
    // jsdom 에는 showModal 이 없다 — 그때는 open 속성으로 물러난다(테스트·옛 브라우저)
    if (typeof node.showModal === "function") node.showModal(); else node.setAttribute("open", "");
    return () => {
      if (typeof node.close === "function" && node.open) node.close(); else node.removeAttribute("open");
      previous?.focus?.();
    };
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className="fl-sheet" aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="fl-sheet-body">
        <span className="fl-sheet-grip" aria-hidden="true" />
        <h2 id={titleId} className="fl-sheet-title">{title}</h2>
        {children}
        <button type="button" className="fl-link fl-sheet-close" onClick={onClose}>닫기</button>
      </div>
    </dialog>
  );
}

/* ── 상태 — 골격 · 결과(빈 결과·실패) ─────────────────────────────────────── */

export function SkeletonRows({ n = 5, label = "불러오는 중" }: { n?: number; label?: string }) {
  return (
    <div className="fl-skel" role="status" aria-label={label}>
      {Array.from({ length: n }, (_, i) => <span key={i} className="skeleton fl-skel-row" />)}
    </div>
  );
}

export function ResultView({ title, body, action, secondary }: {
  title: string; body?: ReactNode; action?: CtaAction; secondary?: CtaAction;
}) {
  return (
    <section className="fl-result" aria-label={title}>
      <h2 className="fl-result-title">{title}</h2>
      {body && <p className="fl-result-body">{body}</p>}
      {action && <button type="button" className="fl-btn fl-btn-strong fl-result-btn" onClick={action.onClick}>{action.label}</button>}
      {secondary && <button type="button" className="fl-link" onClick={secondary.onClick}>{secondary.label}</button>}
    </section>
  );
}

/** 실패 — 원문 오류는 자세히 안에만(진단용, §4-5) */
export function LoadError({ what, error, onRetry, other }: { what: string; error: unknown; onRetry: () => void; other?: CtaAction }) {
  return (
    <div className="fl-result">
      <h2 className="fl-result-title">{what}을 불러오지 못했어요</h2>
      <p className="fl-result-body">잠시 뒤 다시 시도해 주세요.</p>
      <button type="button" className="fl-btn fl-btn-strong fl-result-btn" onClick={onRetry}>다시 시도</button>
      {other && <button type="button" className="fl-link" onClick={other.onClick}>{other.label}</button>}
      <details className="fl-details"><summary>자세히</summary><p className="mono">{error instanceof Error ? error.message : String(error)}</p></details>
    </div>
  );
}

/* ── 배지 · 자세히 · 경고 한 줄 ────────────────────────────────────────────── */

export type BadgeTone = "real" | "est" | "obs" | "primary";
export const Badge = ({ tone, children }: { tone: BadgeTone; children: ReactNode }) => (
  <span className={`fl-badge is-${tone}`}>{children}</span>
);

/** 「자세히」 — 공개 단계는 한 단까지(§8 · NN/g 2단 상한) */
export const Details = ({ summary = "자세히", children }: { summary?: string; children: ReactNode }) => (
  <details className="fl-details"><summary>{summary}</summary><div className="fl-details-body">{children}</div></details>
);

/** 결론 아래 늘 보이는 한 줄(§8 1단) */
export const WarnLine = ({ children }: { children: ReactNode }) => <p className="fl-warn">{children}</p>;

/* ── 허브 탭 — 홈 · 지도 · 내 정보(§4-3) ─────────────────────────────────── */

/* ⛔ 「지도」는 늘 PPPP 지도 탐색(#/explore — Platform·Page·Posting·Program 네 화면)으로 간다(2026-10-21 PPPP 화면
   보존 규칙 · CLAUDE.md). 10-18 PR #141 이 이 탭을 흐름 자체 지도(#/spaces/map)로 돌려 네 화면으로 가는 길이 UI 에서
   사라졌다. 상권을 골랐든 아니든 다른 곳으로 돌리지 말 것 — 가드는 src/ppppScreens.test.tsx 다. */
const TABS = [
  { key: "home", label: "홈", path: "/home" },
  { key: "explore", label: "지도", path: "/explore" },
  { key: "me", label: "내 정보", path: "/me" },
] as const;

export function TabBar({ current, desktop }: { current: "home" | "explore" | "me"; desktop?: boolean }) {
  return (
    <nav className={desktop ? "fl-tabs-top" : "fl-tabbar"} aria-label="주요 화면">
      {TABS.map((t) => (
        <a key={t.key} href={`#${t.path}`} className={"fl-tab" + (t.key === current ? " is-on" : "")}
          aria-current={t.key === current ? "page" : undefined}>{t.label}</a>
      ))}
    </nav>
  );
}

/* ── 토스트 — 저장했어요 · 보기(TDS Toast: 버튼 있으면 5초) ──────────────── */

export interface ToastMsg { id: number; text: string; action?: { label: string; onClick: () => void } }

export function Toast({ msg, onDone }: { msg: ToastMsg | null; onDone: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = window.setTimeout(onDone, msg.action ? 5000 : 3000);
    return () => window.clearTimeout(t);
  }, [msg, onDone]);
  return (
    <div className="fl-toast-slot" role="status" aria-live="polite">
      {msg && (
        <div className="fl-toast" key={msg.id}>
          <span>{msg.text}</span>
          {msg.action && <button type="button" className="fl-toast-btn" onClick={() => { msg.action?.onClick(); onDone(); }}>{msg.action.label}</button>}
        </div>
      )}
    </div>
  );
}
