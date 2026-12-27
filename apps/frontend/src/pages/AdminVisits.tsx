import { useEffect, useState } from "react";

import { ApiError, getAdminVisits, type AdminVisits as Payload } from "@/lib/api";
import { SEEN, visitText } from "@/lib/visits";
import { floorText } from "@/flow/spaces";
import type { Kpi3Request as PanelRequest } from "@/pages/AdminKpi3";

/**
 * #admin 의 「현장 확인」 칸(2026-12-27 · 보고서 추가 1) — 상권마다 확인이 붙은 빈 층 수와 「영업 중이었어요」가 눌린 층.
 *
 * ⛔ 맞은 비율을 계산하지 않는다 — 가 본 사람이 고른 곳의 기록이다. 비율은 미리 뽑아 둔 458곳 조사로만 말한다(응답의 `note`).
 */
function errorText(err: unknown): string {
  const status = err instanceof ApiError ? err.status : 0;
  return status === 403 ? "현장 확인 — 관리자 토큰이 거부됐습니다 (403)."
    : status === 0 ? "현장 확인 — 서버에 연결하지 못했습니다."
    : `현장 확인 — 요청 실패 (${status})`;
}

export default function AdminVisits({ request }: { request: PanelRequest | null }) {
  // 응답은 조회 순번과 함께 둔다 — 겹친 조회는 마지막 것만(다른 칸과 같은 규칙)
  const [result, setResult] = useState<{ seq: number; data?: Payload; error?: string } | null>(null);
  useEffect(() => {
    if (!request?.token) return;
    let stale = false;
    const { token, seq } = request;
    getAdminVisits(token)
      .then((data) => { if (!stale) setResult({ seq, data }); })
      .catch((err: unknown) => { if (!stale) setResult({ seq, error: errorText(err) }); });
    return () => { stale = true; };
  }, [request]);

  const loading = !!request?.token && result?.seq !== request.seq;
  const data = loading ? undefined : result?.data;
  const wrong = data?.districts.flatMap((d) => d.wrong.map((w) => ({ ...w, district: d.name }))) ?? [];
  return (
    <section className="admin-kpi3" id="admin-visits" aria-label="현장 확인">
      <h2 className="admin-kpi3-title">방문자 현장 확인</h2>
      {!request?.token && <p className="admin-cov-note">관리자 토큰을 넣고 조회하면 현장 확인이 나옵니다.</p>}
      {loading && <p className="admin-cov-note">현장 확인 조회 중…</p>}
      {!loading && result?.error && <div className="admin-kpi3-error" role="alert">{result.error}</div>}
      {data && <>
        {!data.ready && <p className="admin-cov-note"><strong>아직 묻지 않습니다.</strong> 이 데이터베이스에 표가 없습니다(마이그레이션 전). 화면에는 단추가 나오지 않습니다.</p>}
        <p className="admin-cov-note">{data.note}</p>
        {data.ready && !data.districts.length && <p className="admin-cov-note">아직 눌린 층이 없습니다.</p>}
        {data.districts.length > 0 && <div className="admin-cov-table-wrap">
          <table className="admin-cov-table admin-steps-table num" aria-label="상권별 현장 확인">
            <thead><tr><th scope="col">상권</th><th scope="col">확인 붙은 빈 층</th>{SEEN.map(([key, , short]) => <th scope="col" key={key}>{short}</th>)}</tr></thead>
            <tbody>{data.districts.map((d) => <tr key={d.id}><th scope="row">{d.name}</th>
              <td>{d.checked.toLocaleString()}{d.vacant != null && ` / ${d.vacant.toLocaleString()}`}</td>
              {SEEN.map(([key]) => <td key={key}>{d[key].toLocaleString()}</td>)}</tr>)}</tbody>
          </table>
        </div>}
        {wrong.length > 0 && <div className="admin-kpi3-list">
          <h3 id="admin-visits-wrong">「영업 중이었어요」가 눌린 층</h3>
          <ul aria-labelledby="admin-visits-wrong">{wrong.map((w) => <li key={`${w.pnu}:${w.floor}`}>
            {w.district}, {w.name ?? w.pnu} {floorText(w.floor)}{w.certainty ? ` (${w.certainty === "confirmed" ? "확정" : "추정"})` : " (지금은 빈 층 목록에 없음)"} — {visitText(w)}</li>)}</ul>
        </div>}
      </>}
    </section>
  );
}
