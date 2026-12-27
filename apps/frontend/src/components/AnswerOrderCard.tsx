/**
 * 「내 답과 닮은 순서」 — Platform 첫 단계의 목록(2026-12-27 · docs/decision-service-report-order-2026-12-26.md 수정 6).
 *
 * 맞춤 상권에서 본 순서와 번호를 그대로 잇고, 거기서 고른 상권을 맨 앞에 둔다. 모델의 순서와 섞지 않는다(합친 점수를 만들지 않는다) —
 * 모델의 순서는 제 이름으로 이 목록 아래에 접어 둔다(`children` · PlatformConsole).
 */
import { useId, type ReactNode } from "react";
import type { DistrictSummary } from "@/lib/api";
import { fitText, inOrder, rankText } from "@/flow/target";
import type { AnswerOrder } from "@/flow/useAnswerOrder";
import DistrictRankList, { RankFacts, RankSkeleton, RankSourceNote, rankItem, type RankItem } from "@/components/DistrictRankList";
import "./IndustryFitCard.css";

export default function AnswerOrderCard({ order, districts, loading, currentId, onPick, children }: {
  order: AnswerOrder; districts: DistrictSummary[];
  /** 상권 목록(빈 층 수)을 아직 받는 중 */
  loading: boolean;
  currentId: string; onPick: (id: string) => void;
  /** 다른 기준의 목록 */
  children: ReactNode;
}) {
  const headId = useId();
  const { match: m, target: t, same } = order;
  if (!m || loading) return <section className="fitcard is-list"><RankSkeleton>내 답과 상권을 견주는 중…</RankSkeleton>{children}</section>;

  const rows = inOrder(m, t.types);
  const picks = t.picks.filter((p) => rows.some((d) => d.id === p.id)).map((p) => p.id);
  const hub = (id: string) => districts.find((d) => d.id === id);
  const item = (id: string, i: number): RankItem => {
    const d = m.districts.find((x) => x.id === id);
    return { ...rankItem(id, hub(id), undefined), ...(d && { name: d.name, sub: `${d.gu}, ${picks.includes(id) ? "내가 고른 곳" : d.type_name}`,
      rent: d.rent_1f_per_pyeong, rentShared: d.rent_shared }), ...(i >= 0 && { rank: String(i + 1), order: i + 1 }) };
  };
  const items = rows.map((d, i) => item(d.id, i));
  if (!rows.some((d) => d.id === currentId)) items.push(item(currentId, -1));      // 고른 종류 밖이나 견줄 자료가 없는 상권을 보고 있어도 그 줄은 선다
  const here = m.districts.find((d) => d.id === currentId);
  const n = m.conditions.length;
  return (
    <section className="fitcard is-list" aria-labelledby={headId}>
      <div className="fit-head">
        <h3 id={headId}>내 답과 닮은 순서</h3>
        <p className="fit-note">{same && picks.length > 0 && "앞 화면에서 본 순서 그대로예요. "}답 {n > 1 ? `${n}가지` : "하나"}로{" "}
          {t.types?.length ? `고른 종류의 상권 ${rows.length}곳` : `${rows.length}곳`}을 견줬어요. 장사가 잘되는 순서는 아니에요.</p>
      </div>
      <DistrictRankList ranked orderLabel="닮은 순서" first={picks} items={items} currentId={currentId} onPick={onPick} caption="내 답과 닮은 순서"
        more={here ? <RankFacts facts={m.conditions.map((c) => {
          const v: number | undefined = here.values[c.key], rank: number | undefined = here.ranks[c.key];
          return { label: c.label, value: v == null ? "자료 없음" : fitText(c, v), note: v != null && rank ? rankText(c, v, rank, m.n) : undefined };
        })} /> : <p className="fit-note">이 상권은 내 답과 견줄 자료가 없어요.</p>} />
      {children}
      <RankSourceNote shared={items.some((r) => r.rentShared)} />
    </section>
  );
}
