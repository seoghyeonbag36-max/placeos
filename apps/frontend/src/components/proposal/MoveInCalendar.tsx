import { useState } from "react";
import type { BriefValues } from "@/lib/briefPdf";

/**
 * 입주 희망일 · 영업 시작 희망을 달력에서 고른다(2026-12-27 · 사용자 「계약기간은 달력 형태로 선택」).
 *
 * 계약 기간(1년 ~ 5년 이상)을 골라 두면 시작일부터 끝나는 날까지를 달력에 칠한다. 끝나는 날은 화면에만 보이고 PDF 양식은 그대로다.
 * 고른 값은 종전 칸(year · month · day · bizMonth · bizDay)에 그대로 적는다. 일을 모르면 달만 정할 수 있다(종전에도 일은 비울 수 있었다).
 */
export type MoveInValues = Pick<BriefValues, "year" | "month" | "day" | "bizMonth" | "bizDay">;

const WEEK = ["일", "월", "화", "수", "목", "금", "토"];
/** 몇 년 뒤까지 넘겨 볼 수 있나 — 「5년 이상」의 끝나는 달이 보여야 한다 */
const AHEAD = 10;
/** 날짜 비교용 — 2027년 3월 1일 → 20270301 */
const num = (d: Date) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
/** 달 비교용 — 연 · 월을 한 수로 */
const monthNo = (d: Date) => d.getFullYear() * 12 + d.getMonth();
const dot = (d: Date) => `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;

export default function MoveInCalendar({ value, term, onChange }: {
  value: MoveInValues; term: string; onChange: (patch: Partial<MoveInValues>) => void;
}) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const sy = Number(value.year), sm = Number(value.month), sd = Number(value.day);
  const bm = Number(value.bizMonth), bd = Number(value.bizDay);
  /** 입주 달의 1일 · 입주일(일까지 골랐을 때) */
  const startMonth = sy && sm ? new Date(sy, sm - 1, 1) : null;
  const start = startMonth && sd ? new Date(sy, sm - 1, sd) : null;
  /** 끝나는 날 = 같은 날의 전날(민법 제160조) */
  const years = parseInt(term, 10) || 0;
  const end = start && years ? new Date(sy + years, sm - 1, sd - 1) : null;
  /** 영업 시작은 연도 칸이 없다 — 입주 뒤 1년 안으로 본다 */
  const bizFrom = start ?? startMonth;
  const bizUntil = bizFrom && new Date(bizFrom.getFullYear() + 1, bizFrom.getMonth(), bizFrom.getDate());
  const bizDate = bm && bizFrom
    ? new Date(bizFrom.getFullYear() + (bm * 100 + (bd || 31) < num(bizFrom) % 10000 ? 1 : 0), bm - 1, bd || 1) : null;

  const [target, setTarget] = useState<"move" | "biz">("move");
  const [view, setView] = useState(() => monthNo(startMonth ?? today));
  const first = monthNo(today), last = (today.getFullYear() + AHEAD) * 12 + 11;
  const show = (n: number) => setView(Math.min(last, Math.max(first, n)));
  const vy = Math.floor(view / 12), vm = (view % 12) + 1;

  const open = (next: "move" | "biz") => {
    setTarget(next);
    const to = next === "biz" ? bizDate ?? startMonth : startMonth;
    if (to) show(monthNo(to));
  };
  /** 영업 시작은 입주 전이나 1년 뒤로는 고르지 않는다 */
  const bizOut = (d: Date) => !!bizFrom && !!bizUntil && (num(d) < num(bizFrom) || num(d) >= num(bizUntil));
  const monthOut = target === "biz" && !!bizFrom && (view < monthNo(bizFrom) || view > monthNo(bizFrom) + 11);
  const pick = (day: string) => onChange(target === "move"
    ? { year: String(vy), month: String(vm), day }
    : { bizMonth: String(vm), bizDay: day });

  const period = !startMonth ? "달력에서 들어가고 싶은 날을 눌러 주세요."
    : !years ? "계약 기간을 고르면 끝나는 날까지 달력에 표시돼요."
      : !start || !end ? `${sy}년 ${sm}월부터 ${term} — 끝나는 날은 입주일까지 고르면 보여요.`
        : `계약 기간 ${dot(start)} ~ ${dot(end)}${term.includes("이상") ? " 이상" : ""} (${term})`;

  return <div className="bf-cal">
    <div className="bf-cal-tabs" role="group" aria-label="달력에서 고를 날">
      <button type="button" aria-pressed={target === "move"} onClick={() => open("move")}>입주 희망일
        <b>{startMonth ? `${sy}년 ${sm}월${sd ? ` ${sd}일` : ""}` : "아직 안 골랐어요"}</b></button>
      <button type="button" aria-pressed={target === "biz"} onClick={() => open("biz")}>영업 시작 희망
        <b>{bm ? `${bm}월${bd ? ` ${bd}일` : ""}` : "안 정해도 돼요"}</b></button>
    </div>
    <div className="bf-cal-box">
      <div className="bf-cal-head">
        <button type="button" className="bf-cal-nav" aria-label="이전 달" disabled={view <= first} onClick={() => show(view - 1)}>‹</button>
        <span>
          <select aria-label="달력 연도" value={vy} onChange={(e) => show(Number(e.target.value) * 12 + vm - 1)}>
            {Array.from({ length: AHEAD + 1 }, (_, i) => today.getFullYear() + i).map((y) => <option key={y} value={y}>{y}년</option>)}
          </select>{" "}
          <select aria-label="달력 월" value={vm} onChange={(e) => show(vy * 12 + Number(e.target.value) - 1)}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m} disabled={vy * 12 + m - 1 < first}>{m}월</option>)}
          </select>
        </span>
        <button type="button" className="bf-cal-nav" aria-label="다음 달" disabled={view >= last} onClick={() => show(view + 1)}>›</button>
      </div>
      <div className="bf-cal-grid">
        {WEEK.map((w) => <span key={w} aria-hidden="true">{w}</span>)}
        {Array.from({ length: new Date(vy, vm - 1, 1).getDay() }, (_, i) => <i key={`pad-${i}`} />)}
        {Array.from({ length: new Date(vy, vm, 0).getDate() }, (_, i) => {
          const d = i + 1, date = new Date(vy, vm - 1, d), n = num(date);
          const isStart = !!start && n === num(start), isEnd = !!end && n === num(end);
          const isBiz = bm === vm && bd === d && (!bizDate || n === num(bizDate));
          const cls = [isStart && "is-start", isEnd && "is-end", !!start && !!end && n > num(start) && n < num(end) && "is-range", isBiz && "is-biz"].filter(Boolean).join(" ");
          return <button key={d} type="button" className={`bf-cal-day ${cls}`} aria-label={`${vy}년 ${vm}월 ${d}일`}
            aria-pressed={target === "move" ? isStart : isBiz} title={isEnd ? "계약이 끝나는 날" : isBiz ? "영업 시작 희망일" : undefined}
            disabled={n < num(today) || (target === "biz" && bizOut(date))} onClick={() => pick(String(d))}>{d}</button>;
        })}
      </div>
    </div>
    <p className="bf-cal-period" aria-live="polite">{period}</p>
    <div className="bf-cal-more">
      <button type="button" disabled={monthOut} onClick={() => pick("")}>{vm}월까지만 정할게요 (며칠은 나중에)</button>
      {target === "biz" && !!bm && <button type="button" onClick={() => onChange({ bizMonth: "", bizDay: "" })}>영업 시작 희망 지우기</button>}
    </div>
  </div>;
}
