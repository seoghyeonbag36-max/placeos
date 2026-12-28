/**
 * 「내 업종으로 본 상권」 — Platform 패널 맨 위(화면설계서 3판 Platform).
 *
 * 3판의 주요 고객은 업종에서 출발한다. 그래서 「이 상권은 어떤 곳인가」보다 먼저 답한다:
 *   · 창업 · 상권 옮기기 → 내 업종이면 **어느 상권**인가(상권 순위 · 옮기기는 지금 상권 고정 줄)
 *   · 업종 바꾸기        → 지금 상권에서 **무엇으로** 바꾸나(이 상권 업종 순위)
 *
 * ⚠ 입지 적합도는 매출·생존이 아니라 "비슷한 입지에 그 업종이 이미 모여 있는 정도"다(GNN 상권
 *   평균, Top-3 근사). 순위로만 읽는다 — 그 사실을 카드가 늘 한 줄로 적는다. 모델 라벨이 없거나 서빙
 *   어휘(산출물이 정한다)에 없는 업종은 순위를 내지 않는다(가까운 업종 점수로 대신 채우지 않는다).
 */
import { useEffect, useId, useState } from "react";
import { SITE_DEFAULT_REGION } from "@/lib/siteScope";
import {
  getDistrictIndustries, getIndustryFit,
  type DistrictIndustries, type DistrictSummary, type IndustryFit, type IndustryFitRow, type IndustryOption,
} from "@/lib/api";
import { GOALS, topic, toward, type BusinessProfile } from "@/lib/businessProfile";
import { fitGroups, mixedRulers, rankText } from "@/lib/fitGroups";
import "./IndustryFitCard.css";
import DistrictRankList, { RankFacts, RankSkeleton, RankSourceNote, rankItem, type RankFact } from "@/components/DistrictRankList";
import { IndustryCompetitionPanel } from "@/components/IndustryDetailFields";

const FIT_NOTE = "입지 적합도는 비슷한 입지에 그 업종이 이미 모여 있는 정도를 모델이 배운 값입니다 — 매출·생존율이 아닙니다. 순위로만 읽으세요.";

const pct1 = (v: number | null | undefined) => (v == null || !Number.isFinite(v) ? null : `${(v * 100).toFixed(1)}%`);

export interface IndustryFitCardProps {
  business: BusinessProfile | null;
  industries: IndustryOption[] | null;
  districtId: string;
  districts: DistrictSummary[];
  onDistrictChange: (id: string) => void;
  onOpenBusiness?: () => void;
  onTryIndustry?: (input: string) => void;
  /** 고른 상권을 펼친 자리에 더 적을 사실(매출이 가장 큰 때) — 상권 정체성 응답을 든 화면이 준다 */
  extraFact?: RankFact | null;
  /** 화면이 이미 부른 업종 순위 — 같은 업종이면 여기서 다시 부르지 않는다. `fit` 이 undefined 면 받는 중, null 이면 못 받았다 */
  given?: { key: string; fit: IndustryFit | null | undefined };
}

export default function IndustryFitCard(props: IndustryFitCardProps) {
  const { business, industries, onOpenBusiness } = props;
  if (business?.industryKey === "other") return <div className="fitcard fitcard-empty">
    <strong>{business.customIndustry} · 직접 입력 업종</strong>
    <p>이 업종의 상권 추천 순위는 제공하지 않습니다. 지도에서 공실·임대시세를 탐색하고, 직접 확인한 계약 비용을 비교할 수 있습니다.</p>
    {onOpenBusiness && <button type="button" onClick={onOpenBusiness}>내 사업 수정</button>}
  </div>;
  const ind = business && industries?.find((i) => i.key === business.industryKey);
  if (!business || !ind) {
    if (!onOpenBusiness) return null;
    return (
      <div className="fitcard fitcard-empty">
        <span>업종을 알려주면 어느 상권이 맞는지부터 보여줍니다.</span>
        <button type="button" onClick={onOpenBusiness}>내 사업 설정</button>
      </div>
    );
  }
  return <>
    {business.industryDetailKey && <IndustryCompetitionPanel districtId={props.districtId} detailKey={business.industryDetailKey} />}
    {business.industryDetailKey && <p className="fit-note">아래 적합도는 상위 업종({ind.label}) 참고 비교입니다. 선택한 세부 업종의 추천 점수가 아닙니다.</p>}
    {business.goal === "pivot"
    ? <PivotCard {...props} business={business} ind={ind} />
    : <DistrictRankCard key={ind.key} {...props} business={business} ind={ind} />}
  </>;
}

type CardProps = IndustryFitCardProps & { business: BusinessProfile; ind: IndustryOption };

function Eyebrow({ goal }: { goal: BusinessProfile["goal"] }) {
  return <div className="fit-eyebrow">내 업종으로 본 상권 · {GOALS.find((g) => g.key === goal)?.label}</div>;
}

/** 상세 출처만 접는다. 원문과 필수 해석 안내는 바꾸지 않는다. */
function SourceDisclosure({ source }: { source: string }) {
  const contentId = useId();
  const [open, setOpen] = useState(false);
  if (!source?.trim()) return null;
  return (
    <div className="fit-source-disclosure">
      <button type="button" className="fit-source-toggle" aria-expanded={open}
        aria-controls={contentId} onClick={() => setOpen((value) => !value)}>
        <span className="fit-help-icon" aria-hidden="true">?</span>
        데이터 기준·출처
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>
      <p id={contentId} className="fit-src" hidden={!open}>{source}</p>
    </div>
  );
}

/* ── 창업 · 상권 옮기기: 상권 순위 ─────────────────────────────────────────── */

function DistrictRankCard({ business, ind, districtId, districts, onDistrictChange, extraFact, given }: CardProps) {
  const headId = useId();
  const [data, setData] = useState<{ key: string; fit: IndustryFit | null } | null>(null);
  const shared = given?.key === ind.key;
  useEffect(() => {
    if (shared) return;
    let live = true;
    getIndustryFit(ind.key)
      .then((fit) => live && setData({ key: ind.key, fit }))
      .catch(() => live && setData({ key: ind.key, fit: null }));
    return () => { live = false; };
  }, [ind.key, shared]);
  const fit = shared ? given.fit : data?.key === ind.key ? data.fit : undefined;

  if (fit === null) return <div className="fitcard is-list"><p className="fit-err">업종 기준 상권 비교를 불러오지 못했습니다.</p></div>;
  if (!fit) return <div className="fitcard is-list"><RankSkeleton>{ind.label} 기준으로 상권을 견주는 중…</RankSkeleton></div>;

  const byId = new Map(fit.districts.map((d) => [d.district_id, d]));
  const here = byId.get(districtId) ?? null;
  const homeId = business.goal === "move" ? business.homeDistrictId : null;
  const home = homeId ? byId.get(homeId) ?? null : null;
  const hereName = here?.name ?? districts.find((d) => d.id === districtId)?.name ?? districtId;

  // 순위는 묶음(잣대 × 시도)마다 따로다(2026-10-27 · 11-01) — 목록은 지금 보는 상권이 든 묶음(없으면 첫 묶음 = 서울)이다.
  // 평균도 그 묶음 것이다 — 같은 잣대의 묶음이 둘(경기 · 광주)이라 잣대가 아니라 묶음 열쇠로 찾는다
  const groups = fitGroups(fit);
  const group = groups.find((g) => here && g.rows.includes(here)) ?? groups[0];
  const meanFit = fit.rank_groups?.find((g) => (g.key ?? g.fit_model) === group?.key)?.mean_fit ?? fit.seoul_fit;
  const covered = fit.model_covered;
  // 순위가 있으면 그 묶음의 순위 + (옮기기) 지금 가게 상권 + 순위 밖이어도 지금 보는 상권. 없으면 순위 칸 없이 전부
  const rows: IndustryFitRow[] = covered ? [...(group?.rows ?? [])] : fit.districts;
  if (covered) for (const r of [home, here]) if (r && !rows.includes(r)) rows.push(r);
  const hub = (id: string) => districts.find((d) => d.id === id);
  const items = rows.map((r) => ({
    ...rankItem(r.district_id, hub(r.district_id), r),
    // 목록은 한 묶음의 순위다. 그 묶음 밖 줄(옮기기의 「지금」 상권)은 숫자만 두면 이 묶음의 순위로 읽힌다 —
    // 「경기 1위」처럼 묶음을 붙인다(리뷰 2026-11-01: 광주 표에 밤가시마을 「1」이 섰다)
    ...(r.fit_rank != null && group && !group.rows.includes(r) ? { rank: rankText(r, true), order: null } : {}),
  }));
  if (!here) items.push(rankItem(districtId, hub(districtId), undefined));   // 산출물에 없는 상권을 보고 있어도 그 줄은 선다

  // 지금 상권 대비 차이는 같은 잣대일 때만 — 잣대가 다르면 점수 차이가 모델 차이를 섞는다(묶음만 다른 경기 · 광주는 낸다 · 11-01)
  const diff = home && here && home.district_id !== here.district_id && home.fit != null && here.fit != null
    && !mixedRulers([home, here]) ? (here.fit - home.fit) * 100 : null;
  const meanName = group?.name || SITE_DEFAULT_REGION;
  const facts: RankFact[] = here ? [
    ...(covered ? [{ label: "입지 적합도", value: pct1(here.fit) ?? "미제공",
      note: meanFit != null ? `${meanName} 평균 ${pct1(meanFit)}` : undefined }] : []),
    { label: "같은 업종", value: shareText(here) },
    ...(extraFact ? [extraFact] : []),
  ] : [];

  return (
    <section className="fitcard is-list" aria-labelledby={headId}>
      {!covered && (
        <p className="fit-uncovered">{topic(ind.label)} 적합도 순위를 내지 않습니다{fit.fit_unavailable_reason ? ` — ${fit.fit_unavailable_reason}` : " — 모델 추천 대상 밖"}. 같은 업종 비중·임대료를 보여드립니다.</p>
      )}
      <DistrictRankList ranked={covered} items={items} currentId={districtId} pinnedId={homeId} onPick={onDistrictChange}
        caption={covered ? `${ind.label} 기준 ${group?.name ? `${group.name} ` : ""}상권 순위` : "상권 목록 · 빈 층이 많은 곳부터"}
        more={<>
          <h2 id={headId}>
            {ind.label} — {hereName}
            {covered && (here?.fit_rank != null
              ? <> {here.rank_group_name ?? SITE_DEFAULT_REGION} {here.rank_n ?? fit.ranked_n}곳 중 <b>{here.fit_rank}위</b></>
              : <> <span className="fit-muted">순위 없음(이 상권은 모델 산출물이 없습니다)</span></>)}
          </h2>
          {diff != null && (
            <p className="fit-diff">지금 상권({home!.name}) 대비 적합도 <b>{diff > 0 ? "+" : ""}{diff.toFixed(1)}%p</b></p>
          )}
          {home && home.district_id === districtId && (
            <p className="fit-diff">지금 가게 상권을 보고 있습니다 — 목록에서 다른 상권과 견주세요.</p>
          )}
          {home && here && home.district_id !== here.district_id && mixedRulers([home, here]) && (
            <p className="fit-diff">지금 상권({home.name})과 이 상권은 다른 모델로 매긴 점수라 차이를 내지 않습니다.</p>
          )}
          <RankFacts facts={facts} />
        </>} />
      {/* 적합도·순위를 읽는 법이라 순위가 없으면 싣지 않는다 */}
      {covered && <p className="fit-note">왼쪽 숫자는 {meanName} 상권 가운데 순서예요. {FIT_NOTE}</p>}
      <RankSourceNote shared={items.some((r) => r.rentShared)} />
      <SourceDisclosure key={ind.key} source={fit.source} />
    </section>
  );
}

function shareText(row: { same_n: number | null; same_share: number | null; sample_n?: number | null }): string {
  if (row.same_n == null || row.same_share == null) return "미제공";
  return row.sample_n != null ? `${pct1(row.same_share)} (${row.same_n}/${row.sample_n}곳)` : `${pct1(row.same_share)} (${row.same_n}곳)`;
}


/* ── 업종 바꾸기: 이 상권 업종 순위 ─────────────────────────────────────────── */

function PivotCard({ business, ind, districtId, districts, onDistrictChange, onTryIndustry }: CardProps) {
  const headId = useId();
  const [data, setData] = useState<{ id: string; mix: DistrictIndustries } | null>(null);
  const [err, setErr] = useState<{ id: string; msg: string } | null>(null);
  useEffect(() => {
    let live = true;
    getDistrictIndustries(districtId)
      .then((mix) => live && setData({ id: districtId, mix }))
      .catch((e) => live && setErr({ id: districtId, msg: String(e) }));
    return () => { live = false; };
  }, [districtId]);
  const mix = data?.id === districtId ? data.mix : null;
  const hereName = districts.find((d) => d.id === districtId)?.name ?? districtId;
  const homeId = business.homeDistrictId;
  const homeName = districts.find((d) => d.id === homeId)?.name ?? "지금 가게 상권";

  if (err?.id === districtId) {
    return (
      <div className="fitcard"><Eyebrow goal={business.goal} />
        <p className="fit-err">{/404/.test(err.msg) ? "이 상권은 업종 순위 산출물이 없습니다." : "업종 순위를 불러오지 못했습니다."}</p>
      </div>
    );
  }
  if (!mix) return <div className="fitcard"><Eyebrow goal={business.goal} /><p className="fit-loading">{hereName}의 업종을 견주는 중…</p></div>;

  const mine = mix.rows.find((r) => r.key === ind.key);
  return (
    <section className="fitcard" aria-labelledby={headId}>
      <Eyebrow goal={business.goal} />
      <h2 id={headId}>
        {hereName}에서 바꿔볼 업종
        <span className="fit-sub"> — 지금 업종 {mine?.fit_rank != null
          ? <>{topic(ind.label)} <b>{mine.fit_rank}위</b></>
          : <>{topic(ind.label)} 순위가 없습니다{mine?.fit_unavailable_reason ? ` — ${mine.fit_unavailable_reason}` : ""}</>}</span>
      </h2>
      {homeId && homeId !== districtId && (
        <p className="fit-diff">
          지금 가게 상권({homeName})이 아닌 상권을 보고 있습니다.{" "}
          <button type="button" className="fit-link" onClick={() => onDistrictChange(homeId)}>지금 상권으로</button>
        </p>
      )}
      <p className="fit-note">{FIT_NOTE}</p>
      <div className="fit-table-wrap">
        <table className="fit-table">
          <caption>{hereName} 업종 순위</caption>
          <thead><tr><th scope="col">순위</th><th scope="col">업종</th><th scope="col">적합도</th><th scope="col">같은 업종</th><th scope="col"><span className="sr-only">계산</span></th></tr></thead>
          <tbody>
            {mix.rows.map((r) => {
              const isMine = r.key === ind.key;
              return (
                <tr key={r.key} className={isMine ? "is-current" : undefined}>
                  <td className="num">{r.fit_rank ?? "—"}</td>
                  <th scope="row">{r.label}{isMine && <em className="fit-tag">지금</em>}</th>
                  <td className="num">{r.model_label && !r.fit_unavailable_reason
                    ? (pct1(r.fit) ?? "미제공")
                    : <span className="fit-muted" title={r.fit_unavailable_reason ?? undefined}>모델 밖</span>}</td>
                  <td className="num">{shareText({ ...r, sample_n: mix.sample_n })}</td>
                  <td>
                    {!isMine && onTryIndustry && (
                      <button type="button" onClick={() => onTryIndustry(r.input)} aria-label={`${toward(r.label)} 입점 계산`}>
                        이 업종으로 입점 계산 →
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <SourceDisclosure key={districtId} source={mix.source} />
    </section>
  );
}
