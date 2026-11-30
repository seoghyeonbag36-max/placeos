/**
 * 건물주 Proposal · Plan (2026-11-30 · 화면설계서 7판 §2).
 *
 *   Proposal — 내 건물로 온 문의 · 제안과, 창업자가 그 대화에 올린 **입점 희망서**를 읽는다. 한 건을 열면 대화(문의함의 한 건)가 열린다.
 *   Plan     — 대화가 「계약했어요」로 끝난 내 건물만 모인다. 창업자가 올린 **인테리어·시설 사전 안내서**를 읽는다.
 *
 * ⛔ 읽었다는 표시는 알림을 받았다는 뜻이지 공사 승인이 아니다(공사 범위 · 원상복구 · 비용 부담은 두 사람이 계약서 특약으로 정한다).
 * ⛔ PlaceOS 는 문서를 고치거나 조건을 권하지 않고 수수료도 받지 않는다 — 전달만 한다.
 */
import { useState } from "react";
import { getDirectInbox, getDirectThread, seeDirectDocument, type DirectApiError, type DirectDocumentKind, type DirectInquirySummary, type DirectThread } from "@/lib/api";
import DirectNotice from "@/components/direct/DirectNotice";
import DocumentView from "@/components/direct/DocumentView";
import "@/components/direct/direct.css";
import { useFlow } from "../context";
import { useLoad } from "../data";
import { go } from "../route";
import { FlowScreen, LoadError, ResultView, Row, RowList, SkeletonRows, TextButton } from "../ui";
import { OwnerTabs } from "./OwnerTabs";
import { NeedLogin } from "./Owner";

const STATUS: Record<DirectInquirySummary["status"], string> = { open: "진행 중", scheduled: "방문 확정", closed: "끝남" };

/** 줄 끝 문구 — 문서가 있으면 읽었는지, 없으면 빈 문자열 */
const docState = (r: DirectInquirySummary, kind: DirectDocumentKind): string => {
  const d = r.documents?.[kind];
  return d ? (d.seen ? "읽음" : "안 읽음") : "";
};

export function OwnerProposals() {
  const { token } = useFlow();
  const box = useLoad(token ? `direct-inbox:${token}` : null, () => getDirectInbox(token!));
  const [onlyProposal, setOnlyProposal] = useState(false);
  if (!token) return <NeedLogin tab="proposal" title="받은 Proposal 을 보려면 로그인해요" />;
  const rows = box.status === "ready" ? box.data.as_owner.filter((r) => !onlyProposal || r.documents?.proposal) : [];
  // 건물(매물) 순 — 같은 매물로 온 대화를 묶는다(첫 등장 순서 유지)
  const groups = rows.reduce<{ id: string; title: string; items: DirectInquirySummary[] }[]>((acc, r) => {
    const g = acc.find((x) => x.id === r.listing_id);
    if (g) g.items.push(r); else acc.push({ id: r.listing_id, title: r.listing_title || "내 매물", items: [r] });
    return acc;
  }, []);
  const arrived = box.status === "ready" ? box.data.as_owner.filter((r) => r.documents?.proposal && !r.documents.proposal.seen).length : 0;
  return (
    <FlowScreen back="/role" banner={<OwnerTabs current="proposal" />} caption="건물주 · Proposal" title="받은 Proposal"
      sub={arrived ? `아직 안 읽은 Proposal 이 ${arrived}건 있어요.` : "내 건물로 온 입점 희망서와 문의예요."}>
      <div className="fl-chips" role="group" aria-label="걸러 보기">
        <button type="button" className={"fl-chip" + (!onlyProposal ? " is-on" : "")} aria-pressed={!onlyProposal} onClick={() => setOnlyProposal(false)}>전체</button>
        <button type="button" className={"fl-chip" + (onlyProposal ? " is-on" : "")} aria-pressed={onlyProposal} onClick={() => setOnlyProposal(true)}>Proposal 도착</button>
      </div>
      {box.status === "loading" && <SkeletonRows n={3} />}
      {box.status === "error" && <LoadError what="받은 Proposal" error={box.error} onRetry={box.retry} />}
      {box.status === "ready" && groups.length === 0 && (
        <ResultView title={onlyProposal ? "Proposal 이 온 건물이 아직 없어요" : "아직 받은 문의가 없어요"}
          body="창업자가 내 건물에 입점 희망서를 전하면 여기에 모여요. 먼저 내 건물의 빈 층을 올려 두세요."
          action={{ label: "내 건물 보기", onClick: () => go("/owner") }} />
      )}
      {groups.map((g) => (
        <section key={g.id} aria-label={`건물 ${g.title}`}>
          <h2 className="fl-h2">{g.title}</h2>
          <RowList label={`${g.title}로 온 문의`}>
            {g.items.map((r) => {
              const state = docState(r, "proposal");
              return (
                <Row key={r.id} title={<>{r.kind_label || "문의"}{state && <span className={"ow-badge" + (state === "안 읽음" ? " is-new" : "")}>Proposal 도착 · {state}</span>}</>}
                  meta={`${STATUS[r.status]}${r.last_message ? ` · ${r.last_message}` : ""}`}
                  onClick={() => go(`/inquiry/${encodeURIComponent(r.id)}`)} />
              );
            })}
          </RowList>
        </section>
      ))}
      <RowList label="내 상권의 창업자">
        <Row title="내 상권을 희망한 창업자의 입점 희망서" meta="희망 상권에 내 확인 매물이 있는 창업자 · 조건만 공개된 희망서" onClick={() => go("/owner/briefs")} />
      </RowList>
      <DirectNotice text={box.status === "ready" ? box.data.notice : null} />
    </FlowScreen>
  );
}

export function OwnerPlans() {
  const { token } = useFlow();
  const box = useLoad(token ? `direct-inbox:${token}` : null, () => getDirectInbox(token!));
  if (!token) return <NeedLogin tab="plan" title="계약한 자리의 Plan 을 보려면 로그인해요" />;
  const rows = box.status === "ready" ? box.data.as_owner.filter((r) => r.outcome === "contracted") : [];
  return (
    <FlowScreen back="/role" banner={<OwnerTabs current="plan" />} caption="건물주 · Plan" title="계약한 자리"
      sub="계약한 창업자가 올린 인테리어·시설 사전 안내서예요. 공사 범위 · 원상복구 · 비용 부담은 계약서 특약으로 정해요.">
      {box.status === "loading" && <SkeletonRows n={3} />}
      {box.status === "error" && <LoadError what="계약한 자리" error={box.error} onRetry={box.retry} />}
      {box.status === "ready" && rows.length === 0 && (
        <ResultView title="계약했다고 표시한 문의가 아직 없어요"
          body="창업자와 계약을 맺었다면 문의함의 그 대화에서 「계약했어요」를 눌러 주세요. 그러면 창업자가 Plan 을 올릴 수 있고, 여기에 모여요."
          action={{ label: "받은 Proposal 보기", onClick: () => go("/owner/proposals") }} />
      )}
      {rows.length > 0 && (
        <RowList label="계약한 자리">
          {rows.map((r) => {
            const state = docState(r, "plan");
            return (
              <Row key={r.id} title={<>{r.listing_title || "내 매물"}{state && <span className={"ow-badge" + (state === "안 읽음" ? " is-new" : "")}>Plan 도착 · {state}</span>}</>}
                meta={state ? "인테리어·시설 사전 안내서" : "창업자가 아직 올리지 않았어요"}
                onClick={() => go(`/owner/plan/${encodeURIComponent(r.id)}`)} />
            );
          })}
        </RowList>
      )}
      <DirectNotice text={box.status === "ready" ? box.data.notice : null} />
    </FlowScreen>
  );
}

export function OwnerPlan({ id }: { id: string }) {
  const { token, toast } = useFlow();
  const res = useLoad(token ? `direct-thread:${id}:${token}` : null, () => getDirectThread(token!, id));
  const [seen, setSeen] = useState<DirectThread["document_bodies"] | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!token) return <NeedLogin tab="plan" title="Plan 을 보려면 로그인해요" />;
  if (res.status === "loading") return <FlowScreen back="/owner/plans" banner={<OwnerTabs current="plan" />} title="Plan 을 불러오고 있어요"><SkeletonRows n={3} /></FlowScreen>;
  if (res.status === "error") return <FlowScreen back="/owner/plans" banner={<OwnerTabs current="plan" />} title="Plan 을 불러오지 못했어요"><LoadError what="Plan" error={res.error} onRetry={res.retry} /></FlowScreen>;
  const t = res.data;
  const doc = (seen ?? t.document_bodies)?.plan ?? null;
  const mark = () => {
    setError(null);
    seeDirectDocument(token, t.id, "plan")
      .then((d) => { setSeen({ ...(t.document_bodies ?? {}), plan: d }); toast("읽었다고 표시했어요"); })
      .catch((e: DirectApiError) => setError(e.detail ?? "표시하지 못했어요."));
  };
  return (
    <FlowScreen back="/owner/plans" banner={<OwnerTabs current="plan" />} caption="건물주 · Plan" title={t.listing_title || "계약한 자리"}>
      {t.role !== "owner" || t.outcome !== "contracted"
        ? <ResultView title="이 대화는 계약한 내 건물의 것이 아니에요" action={{ label: "계약한 자리 목록", onClick: () => go("/owner/plans") }} />
        : !doc
          ? <ResultView title="창업자가 아직 Plan 을 올리지 않았어요" body="계약한 자리에 하려는 인테리어 · 시설 이동 · 공사를 창업자가 올리면 여기에서 읽어요."
              action={{ label: "대화 열기", onClick: () => go(`/inquiry/${encodeURIComponent(t.id)}`) }} />
          : <>
            <p className="fl-note">{doc.seen ? "읽었다고 표시했어요." : "아직 안 읽었어요."} 이 표시는 알림을 받았다는 뜻이고, 공사에 대한 승인 · 동의가 아니에요. 공사 범위 · 원상복구 · 비용 부담은 창업자와 계약서 특약으로 정하세요.</p>
            <DocumentView doc={doc} />
            <div className="fl-actions">
              {!doc.seen && <button type="button" className="fl-btn fl-btn-strong" onClick={mark}>읽었어요</button>}
              <TextButton onClick={() => go(`/inquiry/${encodeURIComponent(t.id)}`)}>이 창업자와의 대화 보기</TextButton>
            </div>
          </>}
      {error && <p className="dr-error" role="alert">{error}</p>}
      <DirectNotice text={t.notice} />
    </FlowScreen>
  );
}
