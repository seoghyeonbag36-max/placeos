import { useEffect, useState } from "react";

import { ApiError, getAdminSteps, type AdminSteps as Payload } from "@/lib/api";
import { STEP_LABEL, type StepName } from "@/lib/stepCount";
import type { Kpi3Request as PanelRequest } from "@/pages/AdminKpi3";

/**
 * #admin 의 「단계별 횟수」 칸 — 어느 단계에서 그만두는지 본다(2026-12-26 · 보고서 추가 5).
 *
 * - 열린 **횟수의 하루 합계**다. 사람 수가 아니라서 응답의 `note` 를 늘 싣는다.
 * - 남은 비율 = 이 줄 ÷ 앞 단계(움직임은 그 움직임이 나온 화면). 중간 단계로 바로 열면 100%를 넘을 수 있다.
 * - 최근 7일과 그 앞 7일을 나란히 둔다 — 화면을 고친 뒤 앞뒤로 견주는 자리다.
 */
const NAMES = Object.keys(STEP_LABEL) as StepName[];
/** 묶음과 개수 — 이름의 순서는 서버와 같다(백엔드 test_step_counts 가 대조) */
const GROUPS = ([["질문", 8], ["Platform", 6], ["Page", 7], ["Proposal", 12], ["단계 사이의 움직임", 18]] as const)
  .reduce<{ title: string; names: StepName[] }[]>((all, [title, n]) => {
    const from = all.reduce((sum, g) => sum + g.names.length, 0);
    return [...all, { title, names: NAMES.slice(from, from + n) }];
  }, []);
/** 움직임의 분모 — 보고서 「확인하는 법」이 견주는 짝 */
const FROM: Partial<Record<StepName, StepName>> = {
  "start-result": "start-picked", "matched-next": "q-matched", "matched-next-many": "matched-next",
  "platform-change": "platform-pick", "page-fit-next": "page-fit", "page-fit-back": "page-fit",
  "need-filled": "page-done", "need-kept": "need-filled", "sheet-open": "proposal-place", "sheet-print": "sheet-open",
  "contract-open": "page-done", "contract-check": "contract-open", "link-change": "link-in", "owner-login": "owner-home",
};
/** 앞 단계가 이만큼은 열려야 「가장 많이 줄어드는 곳」을 짚는다 — 몇 번뿐이면 우연이다 */
const ENOUGH = 30;
const WEEK = 7;

function errorText(err: unknown): string {
  const status = err instanceof ApiError ? err.status : 0;
  return status === 403 ? "단계별 횟수 — 관리자 토큰이 거부됐습니다 (403)."
    : status === 0 ? "단계별 횟수 — 서버에 연결하지 못했습니다."
    : `단계별 횟수 — 요청 실패 (${status})`;
}

export default function AdminSteps({ request }: { request: PanelRequest | null }) {
  // 응답은 조회 순번과 함께 둔다 — 겹친 조회는 마지막 것만(다른 칸과 같은 규칙)
  const [result, setResult] = useState<{ seq: number; data?: Payload; error?: string } | null>(null);
  useEffect(() => {
    if (!request?.token) return;
    let stale = false;
    const { token, seq } = request;
    getAdminSteps(token, WEEK * 2)
      .then((data) => { if (!stale) setResult({ seq, data }); })
      .catch((err: unknown) => { if (!stale) setResult({ seq, error: errorText(err) }); });
    return () => { stale = true; };
  }, [request]);

  const loading = !!request?.token && result?.seq !== request.seq;
  return (
    <section className="admin-kpi3" id="admin-steps" aria-label="단계별 횟수">
      <h2 className="admin-kpi3-title">단계가 열린 횟수 (하루 합계)</h2>
      {!request?.token && <p className="admin-cov-note">관리자 토큰을 넣고 조회하면 단계별 횟수가 나옵니다.</p>}
      {loading && <p className="admin-cov-note">단계별 횟수 조회 중…</p>}
      {!loading && result?.error && <div className="admin-kpi3-error" role="alert">{result.error}</div>}
      {!loading && result?.data && <StepsBody data={result.data} />}
    </section>
  );
}

function StepsBody({ data }: { data: Payload }) {
  const sum = (name: StepName, from: number, to?: number) =>
    (data.counts[name] ?? []).slice(from, to).reduce((a, b) => a + b, 0);
  const rows = (names: StepName[], moves: boolean) => {
    const list = names.map((name, i) => {
      const base = moves ? FROM[name] : names[i - 1];
      const now = sum(name, -WEEK), of = base ? sum(base, -WEEK) : 0;
      return { name, now, before: sum(name, 0, -WEEK), today: sum(name, -1), base, of, left: of > 0 ? now / of : null };
    });
    const worst = moves ? null : list.reduce<number | null>((min, r) =>
      (r.left != null && r.left < 1 && r.of >= ENOUGH && (min == null || r.left < min) ? r.left : min), null);
    return list.map((r) => ({ ...r, drop: worst != null && r.left === worst && r.of >= ENOUGH }));
  };
  return (
    <>
      {!data.ready && (
        <p className="admin-cov-note">
          <strong>아직 세지 않습니다.</strong> 이 데이터베이스에 합계 표가 없습니다(마이그레이션 전). 화면은 그대로 동작합니다.
        </p>
      )}
      <p className="admin-cov-note">{data.note}</p>
      <p className="admin-cov-note">
        남은 비율은 최근 7일 기준이고, 앞 단계(움직임은 괄호 안의 화면)로 나눈 값입니다. 중간 단계로 바로 열면 100%를 넘을 수 있습니다.
        앞 단계가 {ENOUGH}번 이상 열린 줄 가운데 가장 많이 줄어드는 곳에 색을 넣었습니다.
      </p>
      {GROUPS.map((g, i) => (
        <div className="admin-kpi3-list" key={g.title}>
          <h3 id={`admin-steps-${i}`}>{g.title}</h3>
          <div className="admin-cov-table-wrap">
            <table className="admin-cov-table admin-steps-table num" aria-labelledby={`admin-steps-${i}`}>
              <thead>
                <tr><th scope="col">단계</th><th scope="col">오늘</th><th scope="col">최근 7일</th>
                  <th scope="col">그 앞 7일</th><th scope="col">남은 비율</th></tr>
              </thead>
              <tbody>
                {rows(g.names, i === GROUPS.length - 1).map((r) => (
                  <tr key={r.name} className={r.drop ? "is-drop" : undefined}>
                    <th scope="row">{STEP_LABEL[r.name]}</th>
                    <td>{r.today.toLocaleString()}</td>
                    <td>{r.now.toLocaleString()}</td>
                    <td>{r.before.toLocaleString()}</td>
                    <td>{r.left == null ? "—" : `${Math.round(r.left * 100)}%`}
                      {i === GROUPS.length - 1 && r.base ? ` (${STEP_LABEL[r.base]})` : ""}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </>
  );
}
