/**
 * 상권 목록 — 순위 · 이름 · 빈 층 · 1층 평당 월세만 적고, 고른 상권은 그 줄에서 펼친다(2026-12-24 「예시 그대로」).
 * 빈 자리 수는 2026-12-26 에 호실에서 층으로 바꿨다 — 상권 소개 · 지도 · 빈 자리 목록과 같은 수다(lib/vacancyLabels).
 *
 * 종전 여섯 칸 표(순위 · 상권 · 적합도 · 같은 업종 · 1층 평당 · 이동 단추)는 패널 너비에서 단추 글자가 세로로 쪼개졌다.
 * 견주는 데 쓰는 두 수만 줄에 남기고, 나머지는 고른 상권을 펼친 자리(`more`)에 적는다. 줄 어디를 눌러도 그 상권으로 간다.
 * 칸 너비를 맞추려고 줄을 grid 로 세우므로 표의 역할(table · row · cell)을 직접 적어 둔다.
 */
import { Fragment, useState, type ReactNode } from "react";
import type { DistrictSummary, IndustryFitRow } from "@/lib/api";
import { VACANT_NOTE, vacantTotal, type VacantFloors } from "@/lib/vacancyLabels";
import "./DistrictRankList.css";

const TOP_N = 5;

export interface RankItem {
  id: string; name: string; sub: string;
  /** 순위 칸의 글 — 묶음 밖 상권은 「경기 1위」처럼 묶음을 붙인다. 순위가 없으면 null */
  rank: string | null; order: number | null;
  vacant: VacantFloors | null; rent: number | null; rentShared: boolean;
}

/** 상권 요약과 업종 응답 한 줄 → 목록 한 줄. 층 자료가 없는 상권은 빈 층을 비운다 */
export function rankItem(id: string, d: DistrictSummary | undefined, row: IndustryFitRow | undefined): RankItem {
  return {
    id, name: row?.name ?? d?.name ?? id, sub: [row?.gu ?? d?.gu, d?.type].filter(Boolean).join(", "),
    rank: row?.fit_rank != null ? String(row.fit_rank) : null, order: row?.fit_rank ?? null,
    vacant: d?.vacant_floors ?? null,
    rent: row?.rent_1f_per_pyeong ?? null, rentShared: !!row?.rent_shared,
  };
}

type SortKey = "fit" | "vacant" | "rent";
const SORTS: Record<SortKey, { label: string; dir: "ascending" | "descending"; of: (r: RankItem) => number | null }> = {
  fit: { label: "모델 순서", dir: "ascending", of: (r) => r.order },
  vacant: { label: "빈 층", dir: "descending", of: (r) => (r.vacant == null ? null : -vacantTotal(r.vacant)) },
  rent: { label: "1층 평당 월세", dir: "ascending", of: (r) => r.rent },
};
const cmp = (a: number | null, b: number | null) => (a == null ? (b == null ? 0 : 1) : b == null ? -1 : a - b);

export interface DistrictRankListProps {
  items: RankItem[];
  currentId: string;
  /** 무엇의 목록인지 — 화면 낭독기가 표 이름으로 읽는다 */
  caption: string;
  /** 순위로 세운 목록인가. 아니면 순위 칸 없이 빈 층이 많은 곳부터 세운다 */
  ranked: boolean;
  /** 순위의 이름 — 없으면 입지 모델의 순서다 */
  orderLabel?: string;
  /** 늘 맨 위에 두는 상권(옮기기의 지금 가게 상권) */
  pinnedId?: string | null;
  /** 맨 앞에 두는 상권들(창업자가 고른 곳). 접힌 목록의 자리에 넣어 센다 — 고른 곳 먼저, 합쳐서 다섯 줄 */
  first?: string[];
  /** 고른 상권을 펼친 자리에 적을 것 */
  more?: ReactNode;
  onPick: (id: string) => void;
}

export default function DistrictRankList({ items, currentId, caption, ranked, orderLabel, pinnedId, first = [], more, onPick }: DistrictRankListProps) {
  const [sort, setSort] = useState<SortKey>(ranked ? "fit" : "vacant");
  const [all, setAll] = useState(false);
  const { of } = SORTS[sort];
  const rows = [...items].sort((a, b) => cmp(of(a), of(b)));
  const isAhead = (r: RankItem) => r.id === pinnedId || first.includes(r.id);
  const ahead = rows.filter(isAhead);
  const rest = rows.filter((r) => !isAhead(r));
  const room = TOP_N - first.length;
  const shown = all ? rest : rest.filter((r, i) => i < room || r.id === currentId);
  const head = (key: SortKey) => (
    <th role="columnheader" scope="col" className={key === "fit" ? "rl-h-name" : undefined} aria-sort={sort === key ? SORTS[key].dir : undefined}>
      <button type="button" onClick={() => setSort(key)}>{(key === "fit" && orderLabel) || SORTS[key].label}</button>
    </th>
  );
  return (
    <div className={`ranklist${ranked ? "" : " is-plain"}`}>
      <table role="table">
        <caption className="sr-only">{caption}{ranked ? ` · ${all ? `${items.length}곳` : first.length ? `고른 곳 먼저 ${TOP_N}곳` : `상위 ${TOP_N}`}` : ""}</caption>
        <thead role="rowgroup">
          <tr role="row">
            {ranked ? head("fit") : <th role="columnheader" scope="col" className="rl-h-name">상권</th>}
            {head("vacant")}
            {head("rent")}
          </tr>
        </thead>
        <tbody role="rowgroup">
          {[...ahead, ...shown].map((r) => {
            const current = r.id === currentId;
            return (
              <Fragment key={r.id}>
                <tr role="row" className={`rl-row${current ? " is-current" : ""}${current && more ? " is-open" : ""}`} aria-current={current || undefined}>
                  {ranked && <td role="cell" className="rl-rank">{r.rank ?? "—"}</td>}
                  <th role="rowheader" scope="row" className="rl-name">
                    <span className="rl-title">
                      {current ? <b>{r.name}</b> : <button type="button" aria-label={`${r.name} 상권 보기`} onClick={() => onPick(r.id)}><b>{r.name}</b></button>}
                      {r.id === pinnedId && <em className="fit-tag">지금</em>}
                    </span>
                    <small>{r.sub}</small>
                  </th>
                  <td role="cell" className="rl-num">
                    {r.vacant != null ? <>{vacantTotal(r.vacant).toLocaleString()}<small>확정 {r.vacant.confirmed.toLocaleString()}</small></> : <span className="rl-none">미제공</span>}
                  </td>
                  <td role="cell" className="rl-num">
                    {r.rent != null
                      ? <>{r.rent}<small>만원{r.rentShared && <span title="인접 상권 표본">*</span>}</small></>
                      : <span className="rl-none">미제공</span>}
                  </td>
                </tr>
                {current && more && <tr role="row" className="rl-more"><td role="cell" colSpan={ranked ? 4 : 3}>{more}</td></tr>}
              </Fragment>
            );
          })}
        </tbody>
      </table>
      {rest.length > room && (
        <button type="button" className="rl-all" aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? `${TOP_N}곳만 보기` : `${items.length}곳 모두 보기`}
        </button>
      )}
    </div>
  );
}

/** 고른 상권을 펼친 자리의 사실 한 칸 */
export interface RankFact { label: string; value: ReactNode; note?: ReactNode }
export function RankFacts({ facts }: { facts: RankFact[] }) {
  return <dl className="rl-facts">{facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}{f.note && <small> {f.note}</small>}</dd></div>)}</dl>;
}

/** 받는 동안 — 목록이 설 자리를 비워 두어 아래 것이 밀리지 않는다 */
export function RankSkeleton({ children }: { children: ReactNode }) {
  return <div className="rl-skeleton" role="status"><p>{children}</p>{Array.from({ length: TOP_N }, (_, i) => <i key={i} aria-hidden="true" />)}</div>;
}

/** 두 수를 어디서 셌나 — 목록이 서는 자리마다 같이 적는다 */
export function RankSourceNote({ shared }: { shared: boolean }) {
  return <p className="fit-note">{VACANT_NOTE} 월세는 한국부동산원 소규모 상가 1층 조사값이에요.
    {shared && <> * 표시는 <span>인접 상권 표본</span>이에요.</>}</p>;
}
