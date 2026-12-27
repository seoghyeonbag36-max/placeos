import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import FullDialog from "@/components/FullDialog";
import { askedText } from "@/flow/spot";
import type { SpotAnswers } from "@/flow/state";
import { blank, money, type BriefValues } from "@/lib/briefPdf";
import { countStep } from "@/lib/stepCount";
import { OWNER_QR, OWNER_QR_SIZE } from "./ownerQr";
import "./OwnerSheet.css";

/**
 * 건물주에게 직접 건네는 한 장(2026-12-26 서비스 보고서 추가 2 → docs/decision-service-report-order-2026-12-26.md).
 *
 * 열 칸짜리 희망서 PDF(lib/briefPdf)는 그대로 두고 **옆에** 더한 짧은 글이다 — 처음 건네기 쉽고, 받은 건물주가 답할 주소(QR)가 있다.
 * 값은 희망서에 적은 것 그대로이고 비운 칸은 손으로 적게 밑줄로 남긴다. 브라우저의 인쇄 창으로 뽑는다(서버로 보내는 것은 없다).
 *
 * ⛔ 바라는 임대 조건에 PlaceOS 가 추정한 월세를 넣지 않는다 — 창업자가 적은 값이거나 빈칸이다.
 * ⛔ 「이미 계약되었다면 알려 주세요」와 「현장에서 확인하지 않았습니다」는 늘 들어간다 — 대장으로 본 빈 층이라 틀릴 수 있다.
 * ⛔ PlaceOS 는 건물주에게 대신 보내지 않는다. 창업자가 직접 건넨다(CLAUDE.md 직거래 연결 규칙).
 */
type Part = "spot" | "hours" | "prep" | "who";
const PARTS: { key: Part; title: string; hint: string }[] = [
  { key: "spot", title: "찾는 조건", hint: "층, 면적, 월세 상한" },
  { key: "hours", title: "영업 시간", hint: "건물주가 이웃 가게와 맞는지 봐요" },
  { key: "prep", title: "준비한 정도", hint: "직접 고른 때만 들어가요" },
  { key: "who", title: "연락 칸", hint: "비워 두고 손으로 적어도 돼요" },
];
/** 희망서에서 고른 계약 주체 → 사업자등록 여부. 안 골랐으면 빈칸 */
const REGISTERED: Record<string, string> = { "예비 창업자": "사업자등록 전", "개인사업자": "사업자등록 마침", "법인": "사업자등록 마침" };

function Paper({ v, asked, on }: { v: BriefValues; asked: string; on: Record<Part, boolean> }) {
  // 희망서의 「건물 이름 · 주소」 칸 — 이름은 굵게, 주소는 아랫줄에
  const [name, ...address] = v.building.split(" · ");
  const shop = [v.industry, v.sells].map((x) => x.trim()).filter(Boolean).join(", ");
  const rows: [string, ReactNode][] = [
    ["희망 자리", <>{blank(name, 16)} {blank(v.floor, 4)}층{v.unit.trim() && ` ${v.unit.trim()}호`}{address.length > 0 && <span>{address.join(" · ")}</span>}</>],
    ["하려는 가게", blank(shop, 20)],
  ];
  if (on.spot && asked) rows.push(["찾는 조건", asked]);
  rows.push(["바라는 임대 조건", `보증금 ${money(v.deposit)}만원, 월세 ${money(v.rent)}만원`], ["입주 희망", `${blank(v.year, 6)}년 ${blank(v.month, 4)}월`]);
  if (on.hours && v.open && v.close) rows.push(["영업 시간", `${v.open}시~${v.close}시`]);
  if (on.prep) rows.push(["준비한 정도", `${REGISTERED[v.party] ?? `사업자등록 ${blank("", 6)}`}, 자금 준비 ${blank("", 4)}%`]);
  if (on.who) rows.push(["연락", blank([v.name, v.contact].map((x) => x.trim()).filter(Boolean).join(" · "), 20)]);
  return <article className="osheet-paper">
    <h3>이 자리에서 가게를<br />열고 싶습니다</h3>
    <p className="osheet-hello">건물주님께. 비어 있는 것으로 보이는 자리를 보고 희망 조건을 적어 드립니다. 이미 계약되었거나 비어 있지 않다면 알려 주세요.</p>
    <table><tbody>{rows.map(([k, x]) => <tr key={k}><th scope="row">{k}</th><td>{x}</td></tr>)}</tbody></table>
    <div className="osheet-qr">
      <svg viewBox={`-4 -4 ${OWNER_QR_SIZE + 8} ${OWNER_QR_SIZE + 8}`} role="img" aria-label="건물주 화면으로 가는 QR 코드" shapeRendering="crispEdges"><path d={OWNER_QR} stroke="#17231F" strokeWidth="1" /></svg>
      <div>
        <b>조건이 맞으면 이 주소에서 답할 수 있어요</b>
        <p>placeos.co.kr/#/owner<br />로그인하고 소유자 확인을 마치면 빈 층을 직접 올리고 희망서를 받아요. 건물주가 내는 수수료는 없어요.</p>
      </div>
    </div>
    <p className="osheet-small">이 글은 창업자가 직접 쓰고 직접 건네는 희망서입니다. PlaceOS는 조건을 조율하거나 계약을 권하지 않습니다. 빈 층 정보는 건축물대장과 상가정보로 본 것이며 현장에서 확인하지 않았습니다.</p>
  </article>;
}

export default function OwnerSheet({ values, spot, onClose }: {
  /** 희망서에 지금 적혀 있는 값 */
  values: BriefValues;
  /** 앞에서 답한 찾는 자리(층 · 길 · 면적 · 월세 상한) */
  spot: SpotAnswers;
  onClose: () => void;
}) {
  const [on, setOn] = useState<Record<Part, boolean>>({ spot: true, hours: true, prep: false, who: true });
  const asked = Object.values(askedText(spot)).filter(Boolean).join(", ");
  // 넣을 것이 없는 줄은 고르게 하지 않는다
  const parts = PARTS.filter((p) => (p.key !== "spot" || asked) && (p.key !== "hours" || (values.open && values.close)));
  const paper = <Paper v={values} asked={asked} on={on} />;
  return <FullDialog label="건물주에게 직접 건네는 한 장" className="osheet" onClose={onClose}>
    <div className="osheet-view" role="region" aria-label="건네는 한 장 미리 보기" tabIndex={0}>{paper}</div>
    <section className="osheet-side">
      <button type="button" className="osheet-back" onClick={onClose}>희망서로 돌아가기</button>
      <h2 tabIndex={-1}>건물주에게 직접 건네는 한 장</h2>
      <p className="osheet-sub">아직 PlaceOS에 없는 건물주에게도 닿는 방법이에요. 인쇄해서 건네거나 PDF로 저장해요.</p>
      <fieldset>
        <legend>넣을 내용</legend>
        {parts.map((p) => <label key={p.key}><input type="checkbox" checked={on[p.key]} onChange={(e) => setOn({ ...on, [p.key]: e.target.checked })} />
          <span><b>{p.title}</b>{p.hint}</span></label>)}
      </fieldset>
      <p className="osheet-note">{values.deposit.trim() || values.rent.trim()
        ? "바라는 임대 조건은 희망서 3단계에 적은 값이에요."
        : "바라는 임대 조건은 비어 있어요. 창업자가 직접 적는 칸이라 추정 월세를 넣지 않아요."}</p>
      <button type="button" className="osheet-print-btn" onClick={() => { countStep("sheet-print"); window.print(); }}>인쇄하거나 PDF로 저장</button>
      <p className="osheet-tip">인쇄 창에서 「PDF로 저장」을 고르면 파일로 남아요. 창이 뜨지 않으면 크롬이나 사파리에서 열어 주세요.</p>
      <p className="osheet-note">PlaceOS가 대신 연락하지 않아요. 창업자가 보내는 자기 글이라 직거래 규칙(중개·수수료 없음)을 그대로 지켜요.</p>
    </section>
    {createPortal(<div className="osheet-print">{paper}</div>, document.body)}
  </FullDialog>;
}
