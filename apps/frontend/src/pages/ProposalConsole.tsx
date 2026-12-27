import { useCallback, useEffect, useState, type ReactNode } from "react";
import StepFlow, { type StepDef } from "@/components/step/StepFlow";
import BriefForm, { type BriefContext, type BriefFill, type BriefListingFacts, type BriefPart } from "@/components/proposal/BriefForm";
import { briefMissing, emptyBrief, type BriefValues } from "@/lib/briefPdf";
import ProposalSend from "@/components/proposal/ProposalSend";
import OwnerSheet from "@/components/proposal/OwnerSheet";
import ContractCheck from "@/components/ContractCheck";
import { MatchStatus } from "@/components/posting/PostingMatch";
import { useOverlay } from "@/hooks/useOverlay";
import { useSessionToken } from "@/hooks/useSessionToken";
import { getMe, getUseChecks, listDirectListings, type BuildingTwin, type DirectListingCard } from "@/lib/api";
import { useLoad } from "@/flow/data";
import { needM2 } from "@/flow/spot";
import { loadFlow, pickedItem } from "@/flow/state";
import { answerText } from "@/flow/useCheckLabels";
import { loadPlanSummary } from "@/lib/planSummary";
import { floorFromUnitId, floorNumberOf, splitSpaceLabel } from "@/lib/proposalPlace";
import { loadStageTwin } from "@/lib/sceneGeo";
import { countStep } from "@/lib/stepCount";
import type { BuildingSelection } from "@/lib/workspaceState";

/**
 * Proposal — 고른 자리의 건물주에게 건넬 **입점 희망서**(2026-11-29 · 사용자 「방금 만든 html 파일대로 PlaceOS 홈페이지에 배포」).
 *
 * 레일 Platform → Page → **Proposal** → Plan. 그전 Proposal(입점 계산 · 트랙 키 `posting`)은 이름만 **Plan** 으로 바꿨고,
 * 그 안의 「매칭 · 계약 현황」은 이 화면으로 왔으며 「입점 희망서 제출」(PlaceOS 안에서 보내기)은 「입점 희망서 작성」(PDF 로 만들어
 * 창업자가 직접 건넨다)이 대신한다 → docs/decision-proposal-plan-split-2026-11-29.md.
 *
 * 열면 채워 두는 값(빈칸만 · 칸마다 출처 · 2026-12-26 부터 누르지 않아도 채운다):
 *   앞에서 답한 것(창업자가 적은 것) — 업종 · 계약 주체(처음/옮기기·바꾸기) · 영업 시간 · 주로 파는 것(12-22).
 *     보증금 · 월세(상한) · 관리비는 저절로 넣지 않고 금액 단계에서 「빈칸에 넣기」를 누를 때만 넣는다
 *   Page 에서 고른 자리 — 건물 이름 · 주소 · 층 · 대장 면적(고른 층 `vfu-` · Page 와 3D 가 함께 보는 층 · 흐름의 자리 이름)
 *   Page · 건물주가 적은 값 — 그 건물에 소유자 확인 매물이 있으면 주소 · 호실 · 전용 면적 · 관리비(흐름 답이 없을 때)
 *   Plan · 메뉴 설정 — 주로 파는 것(메뉴 이름) · 운영 형태 · 나만 보는 칸(객단가 · 원가율 · 고정비 · 영업일)
 *   계정 — 이메일(「계정 이메일 넣기」를 켤 때만)
 * PlaceOS 가 계산 · 추정한 값은 넣지 않는다(L16) — BriefForm 머리말.
 *
 * 2026-11-30 사용자 승인(화면설계서 6판 6-1): 지도 위 패널이 아니라 **한 페이지에 한 질문**씩 넘어간다(components/step/StepFlow).
 * 2026-12-24 사용자 승인 「예시 그대로」: 왼쪽 패널에 서고 오른쪽 무대에는 고른 자리의 3D 가 선다(App.tsx) → docs/decision-panel-tabs-stage-2026-12-24.md
 * 양식 칸 · PDF · 직거래 규칙은 그대로이고, 한 장짜리 양식을 질문 단위로 나눠 보일 뿐이다(BriefForm `part`) → docs/decision-step-pages-proposal-plan-2026-11-30.md
 */
export interface ProposalConsoleProps {
  districtId: string;
  /** Page · Plan 에서 넘어온 자리(건물 · 층) */
  selection?: BuildingSelection & { requestId: number };
  /** Page 와 3D 가 함께 보는 층(고르지 않았으면 null) — 단추가 아니라 위쪽 탭으로 오면 매물 id 없이 이것만 안다 */
  floor?: number | null;
  /** 「내 사업」 업종 이름(해 볼 업종) */
  industryLabel?: string | null;
  /** 그 업종의 key — 지도의 「내 사업」에서 업종을 바꿨으면 흐름에서 답한 파는 것 · 영업 시간은 앞 업종의 것이라 채우지 않는다 */
  industryKey?: string | null;
  /** 마지막 단계의 「계약을 맺었다면 Plan 으로」 */
  onOpenPlan?: () => void;
  /** 단계 화면 위 한 줄 — 고른 상권 후보(2026-12-22) */
  header?: ReactNode;
  /** 아직 비어 있는 필수 칸 수를 셸에 알린다 — 「Proposal」 탭 아래 작은 글(2026-12-24) */
  onBlanks?: (left: number) => void;
}

/** 단계(= 질문) — 순서가 곧 화면 순서다. `part` 가 있는 단계는 BriefForm 의 그 부분을, 없는 단계(match)는 자기 본문을 보인다 */
type StepId = "place" | "shop" | "price" | "term" | "run" | "work" | "party" | "etc" | "review" | "preview" | "send" | "match";

const listingFloorText = (floor: number) => (floor < 0 ? `지하 ${-floor}` : String(floor));
const manwon = (n: number | null | undefined) => (n != null && Number.isFinite(n) && n > 0 ? String(Math.round(n)) : "");

export default function ProposalConsole({ districtId, selection, floor: sharedFloor, industryLabel, industryKey, onOpenPlan, header, onBlanks }: ProposalConsoleProps) {
  const [page, setPage] = useState<StepId>("place");
  const [values, setValues] = useState<BriefValues>(emptyBrief);
  const onValues = useCallback((v: BriefValues) => setValues(v), []);
  const left = briefMissing(values).length;
  useEffect(() => { onBlanks?.(left); }, [onBlanks, left]);
  const [savedName, setSavedName] = useState<string | null>(null);
  const sheet = useOverlay(), contract = useOverlay();
  // 이 화면이 열릴 때의 답 — 흐름 · Plan 요약은 이 브라우저에 있다(서버로 보내지 않는다)
  const [flow] = useState(loadFlow);
  const [plan] = useState(loadPlanSummary);
  const token = useSessionToken();
  // 받은 값은 무엇에 대한 것인지(토큰 · 건물)와 같이 둔다 — 바뀌면 지난 값을 쓰지 않는다(이펙트 안에서 비우지 않고 읽을 때 거른다)
  const [emailFor, setEmailFor] = useState<{ token: string; email: string | null } | null>(null);
  const [listingsFor, setListingsFor] = useState<{ buildingId: string; items: DirectListingCard[] } | null>(null);
  const [twinFor, setTwinFor] = useState<{ buildingId: string; twin: BuildingTwin | null } | null>(null);

  // 흐름에서 고른 자리(R4)는 지금 고른 건물과 같을 때만 쓴다 — 다른 건물의 이름 · 층을 섞어 채우지 않는다.
  // 고른 건물이 없으면 지금 보는 상권의 자리일 때만 쓴다 — 후보 상권을 오가면(2026-12-22) 앞 상권의 건물이 남아 있다
  const flowPlace = selection ? !!flow.spaceAt?.buildingId && flow.spaceAt.buildingId === selection.buildingId : flow.districtId === districtId;
  const fromLabel = flowPlace ? splitSpaceLabel(flow.spaceLabel) : { building: "", floor: "" };
  const buildingId = selection?.buildingId ?? (flowPlace ? flow.spaceAt?.buildingId ?? null : null);
  const flowFloor = flowPlace ? floorFromUnitId(flow.spaceId) || fromLabel.floor : "";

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

  // 이름 · 주소 · 층 면적 · 월세 추정 — 오른쪽 3D 가 받는 자료를 같이 쓴다(다시 부르지 않는다)
  useEffect(() => {
    if (!buildingId) return;
    let live = true;
    const put = (twin: BuildingTwin | null) => { if (live) setTwinFor({ buildingId, twin }); };
    loadStageTwin(districtId, buildingId).then(put, () => put(null));
    return () => { live = false; };
  }, [districtId, buildingId]);
  const twin = buildingId && twinFor?.buildingId === buildingId ? twinFor.twin : null;

  // Page 와 3D 가 함께 보는 층은 둘러보기만 한 영업 중인 층일 수도 있다 — 빈 층 목록에 있는 층일 때만 희망서의 층이다(Page 7단계와 같다)
  const seenVacant = sharedFloor != null && (floorNumberOf(flowFloor) === sharedFloor || !!twin?.floors.some((f) => f.lv === sharedFloor && f.unit_id));
  const pickedFloor = floorFromUnitId(selection?.unitId)
    || (selection && sharedFloor !== undefined ? (seenVacant ? listingFloorText(sharedFloor!) : "") : flowFloor);
  // 같은 건물의 소유자 확인 매물 — 고른 층과 같은 층이 있으면 그것, 층을 모르면 한 개뿐일 때만(엉뚱한 층을 채우지 않게)
  const want = floorNumberOf(pickedFloor);
  const listing = want != null ? listings.find((l) => l.floor === want) ?? null : listings.length === 1 ? listings[0] : null;

  const twinFloor = want != null ? twin?.floors.find((f) => f.lv === want) ?? null : null;

  // 채울 값 — 어느 칸을 언제 채울지는 BriefForm 이 정한다. 매 그리기마다 새로 만들어도 싸다(이펙트가 이 값을 기다리지 않는다)
  const context: BriefContext = (() => {
    const fill: BriefFill = {};
    const name = selection?.buildingName && selection.buildingName !== "고른 건물" ? selection.buildingName
      : (flowPlace ? flow.spaceAt?.name || fromLabel.building : "") || twin?.name || "";
    const building = [name || listing?.title || "", listing?.address ?? twin?.road_addr?.replace(/^서울특별시 /, "") ?? ""].filter(Boolean).join(" · ");
    if (building) fill.building = { value: building, src: listing?.address && !name ? "owner" : "page" };
    const floor = listing ? listingFloorText(listing.floor) : pickedFloor;
    if (floor) fill.floor = { value: floor, src: listing ? "owner" : "page" };
    if (listing?.unit_label) fill.unit = { value: listing.unit_label.replace(/호$/, ""), src: "owner" };
    if (listing?.area_m2) fill.area = { value: String(Math.round(listing.area_m2 * 10) / 10), src: "owner" };
    else if (twinFloor?.area_m2) fill.area = { value: String(twinFloor.area_m2), src: "page" };
    // 들은 금액은 그 자리의 상권 것이다(건물주 확인 매물에서 옮겨 적었으면 그 매물의 상권) — 다른 후보 상권의 희망서에 넣지 않는다.
    // 월세 상한은 창업자의 예산이라 어디서나 쓴다
    const heardIn = flow.costs.listingDistrictId ?? flow.districtId;
    const heard = !heardIn || heardIn === districtId ? flow.costs : null;
    const deposit = manwon(heard?.deposit);
    if (deposit) fill.deposit = { value: deposit, src: "flow" };
    const cap = manwon(flow.rentCap ?? flow.spot.rentCap), rent = cap || manwon(heard?.rent);
    if (rent) fill.rent = { value: rent, src: "flow", ...(cap ? { as: "월세 상한" } : {}) };
    const maint = manwon(heard?.maintenance);
    if (maint) fill.maint = { value: maint, src: "flow" };
    else if (listing && listing.maintenance_manwon > 0) fill.maint = { value: String(listing.maintenance_manwon), src: "owner" };
    const industry = industryLabel?.trim() || flow.customIndustry?.trim();
    if (industry) fill.industry = { value: industry, src: "flow" };
    if (flow.goal) fill.party = { value: flow.goal === "start" ? "예비 창업자" : "개인사업자", src: "flow" };
    // 직접 적은 업종은 열쇠가 모두 "other" 다 — 적은 말까지 같아야 같은 업종이다
    const sameField = !industryKey || (industryKey === flow.industryKey && (industryKey !== "other" || !industryLabel || industryLabel.trim() === flow.customIndustry));
    if (plan?.menuNames.length) fill.sells = { value: plan.menuNames.slice(0, 4).join(" · "), src: "plan" };
    else if (sameField && flow.target.itemLabel) fill.sells = { value: flow.target.itemLabel, src: "flow" };
    // 영업 시간 — 흐름 답의 「닫는 시각 0시」는 양식의 24시, 여는 시각과 같으면 24시간 영업(0~24시)이다
    const { open, close } = flow.target;
    if (sameField && open != null) {
      fill.open = { value: String(open === close ? 0 : open), src: "flow" };
      if (close != null) fill.close = { value: String(open === close ? 24 : close || 24), src: "flow" };
    }
    if (plan) fill.own = { value: plan.ownership === "franchise" ? "가맹점" : "개인 매장", src: "plan" };
    const facts: BriefListingFacts | null = listing ? {
      deposit: listing.deposit_manwon, rent: listing.monthly_rent_manwon, maintenance: listing.maintenance_manwon,
      exhaustOk: listing.facilities?.exhaust_ok ?? null, waterOk: listing.facilities?.water_ok ?? null, powerKw: listing.facilities?.power_kw ?? null,
    } : null;
    return { fill, accountEmail: email, listing: facts, plan, rentEst: twinFloor?.rent_est_manwon ?? null };
  })();

  // 계약하기 전에 확인할 것(2026-12-27) — Page 7단계와 같은 창. 양식의 자리 · 업종을 고쳐 적었으면 고른 자리의 용도 · 월세 추정 · 점검 답을 붙이지 않는다
  const picked = !!buildingId && values.building === context.fill.building?.value && values.floor === context.fill.floor?.value;
  const ownTrade = flow.goal === "pivot" ? flow.targetIndustryKey : flow.industryKey, tradeKey = industryKey ?? ownTrade;
  const trade = tradeKey && tradeKey !== "other" && values.industry.trim() === context.fill.industry?.value ? tradeKey : null;
  const checkItem = trade === ownTrade ? pickedItem(flow) : null, useM2 = needM2(flow.spot).max;
  const uses = useLoad(contract.open && picked && trade ? `use1:${districtId}:${buildingId}:${trade}:${checkItem ?? ""}:${useM2 ?? ""}` : null,
    () => getUseChecks(districtId, { buildingId, industry: trade, item: checkItem, useM2 }));
  const unit = uses.status === "ready" ? uses.data.units.find((u) => u.floor === want) : undefined;

  const have = (k: keyof BriefValues) => !!String(values[k] ?? "").trim();
  const steps: StepDef[] = [
    { id: "place", body: "brief", title: "이 자리로 희망서를 쓸까요?",
      hint: <>{context.fill.building ? "Page에서 고른 자리예요. 맞으면 바로 다음으로 가세요." : "어느 건물 몇 층인지 적어 주세요."}
        {" "}<a href="#/brief">PlaceOS 에 입점 희망서 올리기 →</a> <small>(희망 상권에 확인 매물을 올린 건물주만 봐요)</small></>,
      ready: have("building") && have("floor"), reason: "건물과 층을 적어야 다음으로 갈 수 있어요" },
    { id: "shop", body: "brief", title: "어떤 가게를 열어요?", hint: "업종과 주로 파는 것을 알려 주세요. 건물 용도와 이웃 입점사에 맞는지 보는 정보예요.",
      ready: have("industry"), reason: "업종을 적어 주세요" },
    { id: "price", body: "brief", title: "원하시는 임대조건을 작성해주세요.", hint: "창업자가 바라는 조건이에요. 최종 조건은 건물주와 함께 정해요.",
      ready: have("deposit") && have("rent"), reason: "보증금과 월세를 적어 주세요" },
    { id: "term", body: "brief", title: "언제부터 쓰고 싶으세요?", hint: "계약 기간과 입주 희망일, 무상 임대가 필요한지 알려 주세요.",
      ready: have("term") && have("year") && have("month"), reason: "계약 기간을 고르고, 달력에서 입주 희망일을 눌러 주세요" },
    { id: "run", body: "brief", title: "가게는 어떻게 운영돼요?", hint: "영업 시간과 냄새 · 소음, 필요한 신고 · 허가를 알려 주세요. 모르면 건너뛰어도 돼요.", optional: true },
    { id: "work", body: "brief", title: "건물에 손댈 일이 있나요?", hint: "필요한 설비와 공사만 표시해요. 없으면 건너뛰어도 돼요.", optional: true },
    { id: "party", body: "brief", title: "누가 계약하세요?", hint: "연락과 계약서 작성에 필요한 최소한의 정보예요.",
      ready: have("party") && have("path"), reason: "계약 주체와 계약 방법을 골라 주세요" },
    { id: "etc", body: "brief", title: "건물주에게 더 하고 싶은 말이 있나요?", hint: "없으면 건너뛰어도 돼요.", optional: true },
    { id: "review", body: "brief", title: "이대로 만들까요?", hint: "필수 칸을 확인하고 PDF 로 만들어요. 건물주에게는 직접 건네요 — PlaceOS 는 대신 보내지 않고 수수료도 없어요.", hideCta: true },
    { id: "preview", body: "brief", title: "저장하고 건물주에게 건네세요", hint: "메일 · 인쇄로 직접 건네세요. 건물주에게 보이는 내용만 들어 있어요.", wide: true,
      cta: "다음 · 건물주에게 바로 전하기" },
    // 2026-11-30 사용자 승인(화면설계서 7판 §3-1): PDF 로 직접 건네는 길 옆에 PlaceOS 안에서 바로 전하는 길 — 건물주 확인 매물이 있을 때만 보낼 곳이 있다
    { id: "send", body: "send", title: "건물주에게 바로 전할까요?", hint: "PDF 로 직접 건네는 길은 그대로예요. 건물주가 PlaceOS 에 올린 자리라면 여기서 바로 전할 수 있어요.",
      cta: "다음 · 매칭 · 계약 현황 보기" },
    { id: "match", body: "match", title: "건물주와 어디까지 왔나요?", hint: "PlaceOS 안에서 건물주와 주고받은 문의 · 방문 · 조건 제안이에요.",
      cta: "계약을 맺었다면 · Plan 으로", hideCta: !onOpenPlan },
  ];

  const aside = (
    <div className="stepflow-summary">
      <b>지금까지 적은 것</b>
      <dl>
        <dt>자리</dt><dd>{[values.building, values.floor && `${values.floor}층`].filter(Boolean).join(" · ") || "—"}</dd>
        <dt>업종</dt><dd>{values.industry || "—"}</dd>
        <dt>보증금 · 월세</dt><dd>{values.deposit || values.rent ? `${values.deposit || "—"} / ${values.rent || "—"} 만원` : "—"}</dd>
        <dt>필수 칸</dt><dd>{left ? `${left}칸 남음` : "다 채웠어요"}</dd>
      </dl>
    </div>
  );

  // 처음 건네는 짧은 한 장(2026-12-26 서비스 보고서 추가 2) — 첫 단계에서 미리 보이고, 건네는 두 단계에서 뽑는다. 칸을 다 채우지 않아도 열린다
  const card = (title: string, text: string, label: string, onOpen: () => void) => <section className="bf-sheet">
    <h3>{title}</h3><p>{text}</p>
    <button type="button" className="bf-btn" onClick={onOpen}>{label}</button>
  </section>;
  const sheetCard = (title: string, text: string) => card(title, text, "건네는 한 장 미리 보기", () => { countStep("sheet-open"); sheet.show(); });
  const handing = sheetCard("처음 건넬 때는 한 장이면 돼요", "인쇄해서 건네거나 PDF로 보내는 짧은 글이에요. 받은 건물주가 QR로 들어와 답할 수 있어요.");

  const goPart = (part: BriefPart) => setPage(part as StepId);
  const bodies = {
    brief: <>
      <BriefForm context={context} onSaved={setSavedName} part={page === "match" || page === "send" ? "preview" : (page as BriefPart)}
        onValues={onValues} onPdfMade={() => setPage("preview")} onGoPart={goPart} />
      {page === "place" && sheetCard("다 쓰면 이렇게 쓸 수 있어요", "건물주에게 직접 건넬 수 있는 한 장으로 만들어요.")}
      {page === "preview" && handing}
    </>,
    send: <><ProposalSend values={values} listing={listing} onGoForm={() => setPage("review")} />{handing}</>,
    match: <>
      {savedName && <p className="proposal-saved" role="status">입점 희망서 PDF 를 저장했어요 — {savedName}. 건물주에게 메일 · 인쇄로 직접 건네세요.</p>}
      <MatchStatus onWrite={() => setPage("place")} />
      {card("계약하기 전에", "서류, 건물주에게 물어볼 것, 보증금 보호 범위를 한 장에서 확인해요.", "계약 전 확인 열기", () => { countStep("contract-open"); contract.show(); })}
    </>,
  };
  return <div className="proposal-console ref-theme" data-district={districtId}>
    {header}
    <StepFlow track="proposal" label="입점 희망서" steps={steps} bodies={bodies} activeId={page}
      onChange={(id) => setPage(id as StepId)} onDone={onOpenPlan} aside={aside} />
    {sheet.open && <OwnerSheet values={values} spot={flow.spot} onClose={sheet.hide} />}
    {contract.open && <ContractCheck trade={values.industry.trim()} tradeKey={trade} deposit={values.deposit} rent={values.rent} onClose={contract.hide}
      place={{ key: picked ? `${buildingId}${want != null ? `:${want}` : ""}` : `${values.building}:${values.floor}`,
        name: values.building.split(" · ")[0], floor: values.floor.trim() && `${values.floor.trim()}층`,
        ...(picked ? { use: twinFloor?.purps, rentEst: twinFloor?.rent_est_manwon, answer: unit ? answerText(Object.values(unit.answers)[0]) : null } : {}) }} />}
  </div>;
}
