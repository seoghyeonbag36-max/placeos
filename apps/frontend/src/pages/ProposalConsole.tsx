import { useEffect, useState } from "react";
import ConsolePages from "@/components/ConsolePages";
import BriefForm, { type BriefContext, type BriefFill, type BriefListingFacts } from "@/components/proposal/BriefForm";
import { MatchStatus } from "@/components/posting/PostingMatch";
import { useSessionToken } from "@/hooks/useSessionToken";
import { getMe, listDirectListings, type DirectListingCard } from "@/lib/api";
import { loadFlow } from "@/flow/state";
import { loadPlanSummary } from "@/lib/planSummary";
import { floorFromUnitId, floorNumberOf, splitSpaceLabel } from "@/lib/proposalPlace";
import type { BuildingSelection } from "@/lib/workspaceState";

/**
 * Proposal — 고른 자리의 건물주에게 건넬 **입점 희망서**(2026-11-29 · 사용자 「방금 만든 html 파일대로 PlaceOS 홈페이지에 배포」).
 *
 * 레일 Platform → Page → **Proposal** → Plan. 그전 Proposal(입점 계산 · 트랙 키 `posting`)은 이름만 **Plan** 으로 바꿨고,
 * 그 안의 「매칭 · 계약 현황」은 이 화면으로 왔으며 「입점 희망서 제출」(PlaceOS 안에서 보내기)은 「입점 희망서 작성」(PDF 로 만들어
 * 창업자가 직접 건넨다)이 대신한다 → docs/decision-proposal-plan-split-2026-11-29.md.
 *
 * 「입점 희망서 작성」이 채우는 값(빈칸만 · 칸마다 출처):
 *   흐름 답변(창업자가 적은 것) — 업종 · 보증금 · 월세(상한) · 관리비 · 계약 주체(처음/옮기기·바꾸기)
 *   Page · 고른 자리 — 건물 · 층(고른 층 `vfu-` · 흐름의 자리 이름)
 *   Page · 건물주가 적은 값 — 그 건물에 소유자 확인 매물이 있으면 주소 · 호실 · 전용 면적 · 관리비(흐름 답이 없을 때)
 *   Plan · 메뉴 설정 — 주로 파는 것(메뉴 이름) · 운영 형태 · 나만 보는 칸(객단가 · 원가율 · 고정비 · 영업일)
 *   계정 — 이메일(「계정 이메일 넣기」를 켤 때만)
 * PlaceOS 가 계산 · 추정한 값은 넣지 않는다(L16) — BriefForm 머리말.
 */
export interface ProposalConsoleProps {
  guided?: boolean;
  districtId: string;
  /** Page · Plan 에서 넘어온 자리(건물 · 층) */
  selection?: BuildingSelection & { requestId: number };
  /** 「내 사업」 업종 이름(해 볼 업종) */
  industryLabel?: string | null;
}

const listingFloorText = (floor: number) => (floor < 0 ? `지하 ${-floor}` : String(floor));
const manwon = (n: number | null | undefined) => (n != null && Number.isFinite(n) && n > 0 ? String(Math.round(n)) : "");

export default function ProposalConsole({ guided = false, districtId, selection, industryLabel }: ProposalConsoleProps) {
  const [page, setPage] = useState("write");
  const [savedName, setSavedName] = useState<string | null>(null);
  // 이 화면이 열릴 때의 답 — 흐름 · Plan 요약은 이 브라우저에 있다(서버로 보내지 않는다)
  const [flow] = useState(loadFlow);
  const [plan] = useState(loadPlanSummary);
  const token = useSessionToken();
  // 받은 값은 무엇에 대한 것인지(토큰 · 건물)와 같이 둔다 — 바뀌면 지난 값을 쓰지 않는다(이펙트 안에서 비우지 않고 읽을 때 거른다)
  const [emailFor, setEmailFor] = useState<{ token: string; email: string | null } | null>(null);
  const [listingsFor, setListingsFor] = useState<{ buildingId: string; items: DirectListingCard[] } | null>(null);

  // 흐름에서 고른 자리(R4)는 지금 고른 건물과 같을 때만 쓴다 — 다른 건물의 이름 · 층을 섞어 채우지 않는다
  const flowPlace = !selection || (!!flow.spaceAt?.buildingId && flow.spaceAt.buildingId === selection.buildingId);
  const fromLabel = flowPlace ? splitSpaceLabel(flow.spaceLabel) : { building: "", floor: "" };
  const buildingId = selection?.buildingId ?? flow.spaceAt?.buildingId ?? null;
  const pickedFloor = floorFromUnitId(selection?.unitId) || (flowPlace ? floorFromUnitId(flow.spaceId) || fromLabel.floor : "");

  useEffect(() => {
    if (!token) return;
    let live = true;
    getMe(token).then((me) => { if (live) setEmailFor({ token, email: me.email || null }); })
      .catch(() => { if (live) setEmailFor({ token, email: null }); });
    return () => { live = false; };
  }, [token]);
  const email = token && emailFor?.token === token ? emailFor.email : null;

  useEffect(() => {
    if (!buildingId) return;
    let live = true;
    listDirectListings({ building_id: buildingId }).then((r) => { if (live) setListingsFor({ buildingId, items: r.items ?? [] }); })
      .catch(() => { if (live) setListingsFor({ buildingId, items: [] }); });
    return () => { live = false; };
  }, [buildingId]);
  const listings = buildingId && listingsFor?.buildingId === buildingId ? listingsFor.items : [];

  // 같은 건물의 소유자 확인 매물 — 고른 층과 같은 층이 있으면 그것, 층을 모르면 한 개뿐일 때만(엉뚱한 층을 채우지 않게)
  const want = floorNumberOf(pickedFloor);
  const listing = want != null ? listings.find((l) => l.floor === want) ?? null : listings.length === 1 ? listings[0] : null;

  // 채울 값 — 누를 때만 칸에 들어간다(BriefForm). 매 그리기마다 새로 만들어도 싸다(이펙트가 이 값을 기다리지 않는다)
  const context: BriefContext = (() => {
    const fill: BriefFill = {};
    const name = selection?.buildingName && selection.buildingName !== "고른 건물" ? selection.buildingName
      : flowPlace ? flow.spaceAt?.name || fromLabel.building : "";
    const building = [name || listing?.title || "", listing?.address ?? ""].filter(Boolean).join(" · ");
    if (building) fill.building = { value: building, src: listing?.address && !name ? "owner" : "page" };
    const floor = listing ? listingFloorText(listing.floor) : pickedFloor;
    if (floor) fill.floor = { value: floor, src: listing ? "owner" : "page" };
    if (listing?.unit_label) fill.unit = { value: listing.unit_label.replace(/호$/, ""), src: "owner" };
    if (listing?.area_m2) fill.area = { value: String(Math.round(listing.area_m2 * 10) / 10), src: "owner" };
    const deposit = manwon(flow.costs.deposit);
    if (deposit) fill.deposit = { value: deposit, src: "flow" };
    const rent = manwon(flow.rentCap) || manwon(flow.costs.rent);
    if (rent) fill.rent = { value: rent, src: "flow" };
    const maint = manwon(flow.costs.maintenance);
    if (maint) fill.maint = { value: maint, src: "flow" };
    else if (listing && listing.maintenance_manwon > 0) fill.maint = { value: String(listing.maintenance_manwon), src: "owner" };
    const industry = industryLabel?.trim() || flow.customIndustry?.trim();
    if (industry) fill.industry = { value: industry, src: "flow" };
    if (flow.goal) fill.party = { value: flow.goal === "start" ? "예비 창업자" : "개인사업자", src: "flow" };
    if (plan?.menuNames.length) fill.sells = { value: plan.menuNames.slice(0, 4).join(" · "), src: "plan" };
    if (plan) fill.own = { value: plan.ownership === "franchise" ? "가맹점" : "개인 매장", src: "plan" };
    const facts: BriefListingFacts | null = listing ? {
      deposit: listing.deposit_manwon, rent: listing.monthly_rent_manwon, maintenance: listing.maintenance_manwon,
      exhaustOk: listing.facilities?.exhaust_ok ?? null, waterOk: listing.facilities?.water_ok ?? null, powerKw: listing.facilities?.power_kw ?? null,
    } : null;
    return { fill, accountEmail: email, listing: facts, plan };
  })();

  return <div className="proposal-console" data-district={districtId}>
    <ConsolePages enabled={guided} label="입점 희망" activeId={page} onChange={setPage} pages={[
      { id: "write", label: "입점 희망서 작성",
        description: "PlaceOS 에 입력한 정보로 양식을 채우고, PDF 로 만들어 미리 본 뒤 컴퓨터에 저장하세요. 건물주에게는 직접 건네요 — PlaceOS 는 대신 보내지 않고 수수료도 없어요.",
        content: <BriefForm context={context} onSaved={setSavedName} /> },
      { id: "match", label: "매칭 · 계약 현황",
        description: "저장한 입점 희망서와, PlaceOS 안에서 건물주와 주고받은 문의 · 방문 · 조건 제안이 어디까지 왔는지 봅니다.",
        content: <>
          {savedName && <p className="proposal-saved" role="status">입점 희망서 PDF 를 저장했어요 — {savedName}. 건물주에게 메일 · 인쇄로 직접 건네세요.</p>}
          <MatchStatus onWrite={() => setPage("write")} />
        </> },
    ]} />
  </div>;
}
