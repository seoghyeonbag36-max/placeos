import { useState, type ReactNode } from "react";
import FullDialog from "@/components/FullDialog";
import { contractMarks } from "@/lib/placeMarks";
import { countStep } from "@/lib/stepCount";
import "./UseFitPanel.css";
import "./ContractCheck.css";

/**
 * 계약하기 전에 확인할 것(2026-12-26 서비스 보고서 추가 3 → docs/decision-service-report-order-2026-12-26.md).
 *
 * 떼어 볼 서류 · 구청과 건물주에게 물어볼 것 열 가지와, 내 보증금 · 월세에 적용되는 보호 다섯 가지를 한 장에 모은다.
 * ⛔ 안내만 한다 — 이 계약이 괜찮은지 판단하거나 계약서를 받아 검토하지 않는다(법률 사무 · 계약서에는 개인정보가 가득하다).
 * ⛔ 추정 월세는 「추정 월세로 보기」를 누를 때만 칸에 들어간다. 적은 금액은 저장하지 않는다.
 *
 * ⚠ 법이 바뀌면 문구 · 기준 금액 · CHECKED_ON 을 같이 고친다. 근거(2026-12-27 확인):
 *   상가건물 임대차보호법 제2조 ③(기준을 넘어도 제3조 대항력 · 제10조 갱신 요구 · 제10조의4 권리금 보호는 적용) · 제5조 ②(확정일자 우선변제) ·
 *   제11조(인상 상한) · 제10조 ① 1호와 제10조의4 ① 단서(3기 연체면 갱신 · 권리금 보호 예외) · 시행령 제2조(서울 9억원) · 제4조(5%) ·
 *   관리비 내역 제공(2026-05-12 시행 · 시행령 별표의 14개 항목 · 그날 이후 맺거나 갱신한 계약부터).
 */
const CHECKED_ON = "2026년 12월 27일";
/** 서울의 환산보증금 기준(만원) — 넘으면 인상 상한 · 우선변제가 빠진다 */
const LIMIT = 90000;
/** 영업신고 · 등록을 맡는 곳 — 업종 key 마다 다르다. 없으면 부서 이름을 짐작해 적지 않는다 */
const DESK: Record<string, string> = {
  cafe: "위생과", restaurant: "위생과", bar: "위생과", beauty: "위생과", lodging: "위생과",
  clinic: "보건소", pharmacy: "보건소", education: "교육지원청",
};

export interface ContractPlace {
  /** 표시를 남기는 자리 — `건물 id:층`. 고른 자리가 없으면 빈 글자 */
  key: string;
  name?: string | null; floor?: string | null;
  /** 이 층의 대장 용도 */
  use?: string | null;
  /** 이 층의 월세 추정(만원) */
  rentEst?: number | null;
  /** 업종 점검 결과 — 「확인 필요 3가지」 */
  answer?: string | null;
}

const man = (text: string) => Number(text.replace(/,/g, "")) || 0;
/** 적는 대로 쉼표를 찍는다. 소수점 하나는 받는다 — 숫자만 남기면 82.5만원이 825만원이 된다 */
const typed = (text: string) => {
  const [whole, cents] = text.replace(/[^\d.]/g, "").split(".");
  const n = whole && Number(whole.slice(0, 7)).toLocaleString("ko-KR");
  return cents == null ? n : `${n || "0"}.${cents.slice(0, 2)}`;
};
/** 희망서에 적은 금액 — 「1억」처럼 글이 섞여 읽지 못하면 비운다 */
const written = (text: string) => (man(text) ? typed(text) : "");
/** 27000 → 「2억 7,000만원」 */
function eok(n: number): string {
  const e = Math.floor(n / 10000), rest = n % 10000;
  return `${e ? `${e}억` : ""}${e && rest ? " " : ""}${rest || !e ? `${rest.toLocaleString("ko-KR")}만` : ""}원`;
}

function Protection({ deposit, rent }: { deposit: string; rent: string }) {
  if (!rent) return <div className="cc-law" role="status"><p>월세를 넣으면 어떤 보호가 적용되는지 보여요.</p></div>;
  const base = Math.round(man(deposit) + man(rent) * 100), over = base > LIMIT;
  const lines: [boolean, string][] = [
    [true, "건물이 팔려 주인이 바뀌어도 계약을 이어 갈 수 있어요(대항력). 입주와 사업자등록이 필요해요."],
    [true, "처음 계약부터 10년까지 계약을 이어 달라고 요구할 수 있어요."],
    [true, "나갈 때 새 세입자에게 권리금을 받을 기회를 보호받아요."],
    [!over, over ? "월세를 올릴 때 5% 상한은 적용되지 않아요." : "월세를 올릴 때 5% 상한이 적용돼요."],
    [!over, over ? "경매 때 확정일자로 보증금을 먼저 돌려받는 권리는 적용되지 않아요." : "확정일자를 받아 두면 경매 때 나중에 잡힌 빚보다 보증금을 먼저 돌려받을 수 있어요."],
  ];
  return <div className="cc-law" role="status">
    <span>환산보증금 = 보증금 + 월세 × 100</span>
    <b>{eok(base)}, 서울 기준 9억원 {over ? "초과" : "이하"}</b>
    <ul>{lines.map(([on, text]) => <li key={text}><i className={`um is-${on ? "ledger_ok" : "zoning_prohibited"}`} aria-hidden="true">{on ? "✓" : "✕"}</i>{text}</li>)}</ul>
    <p>월세가 석 달 치 밀린 적이 있으면 갱신 요구와 권리금 보호를 받지 못할 수 있어요. 기준 금액은 지역마다 달라요.</p>
  </div>;
}

export default function ContractCheck({ place, trade, tradeKey, deposit: deposit0 = "", rent: rent0 = "", onClose }: {
  place: ContractPlace;
  /** 업종 이름과 key — 고르지 않았으면 비운다 */
  trade?: string | null; tradeKey?: string | null;
  /** 창업자가 희망서에 적은 금액(만원) */
  deposit?: string; rent?: string;
  onClose: () => void;
}) {
  const [deposit, setDeposit] = useState(() => written(deposit0));
  const [rent, setRent] = useState(() => written(rent0));
  const [done, setDone] = useState(() => contractMarks.load(place.key));
  const toggle = (key: string) => {
    const on = !done.includes(key), next = on ? [...done, key] : done.filter((k) => k !== key);
    setDone(next);
    contractMarks.save(place.key, next);
    if (on) countStep("contract-check");
  };
  const list = (title: string, items: [key: string, title: string, hint: string][], after?: ReactNode) => <fieldset>
    <legend>{title}</legend>
    {items.map(([key, name, hint]) => <label key={key}><input type="checkbox" checked={done.includes(key)} onChange={() => toggle(key)} />
      <span><b>{name}</b>{hint}</span></label>)}
    {after}
  </fieldset>;
  const spot = [place.name, place.floor].filter(Boolean).join(" ");

  return <FullDialog label="계약하기 전에 확인할 것" className="cc" onClose={onClose}>
    <div className="cc-in">
      <div className="cc-bar">
        <button type="button" className="cc-back" aria-label="앞 화면으로" onClick={onClose}>‹</button>
        <button type="button" onClick={onClose}>닫기</button>
      </div>
      <h2 tabIndex={-1}>계약하기 전에 확인할 것</h2>
      <p className="cc-sub">{spot && `${[spot, trade].filter(Boolean).join(", ")}. `}안내예요. 법률 판단이 아니고, 다툼이 있으면 아래 상담 창구에 물어보세요.</p>
      <div className="cc-cols">
        <div>
          <h3>보증금과 월세로 보는 보호 범위</h3>
          <div className="cc-money">
            <label>보증금(만원)<input inputMode="decimal" autoComplete="off" value={deposit} onChange={(e) => setDeposit(typed(e.target.value))} /></label>
            <label>월세(만원)<input inputMode="decimal" autoComplete="off" value={rent} placeholder="건물주에게 들은 월세" onChange={(e) => setRent(typed(e.target.value))} /></label>
          </div>
          {!!place.rentEst && <button type="button" className="chip-btn" onClick={() => setRent(typed(String(Math.round(place.rentEst!))))}>추정 월세 {Math.round(place.rentEst).toLocaleString("ko-KR")}만원으로 보기</button>}
          <Protection deposit={deposit} rent={rent} />
          {list("떼어 볼 서류", [
            ["ledger", "건축물대장", `층의 용도와 위반건축물 표시를 봐요.${place.use ? ` 이 층 대장 용도: ${place.use}` : ""}`],
            ["registry", "등기부등본", "건물주 이름, 근저당과 압류를 봐요. 계약하는 날 다시 떼어 봐요."],
            ["land", "토지이용계획", "지구단위계획의 허용 용도를 봐요."],
            ["fixed-date", "사업자등록과 확정일자", "계약하고 바로 세무서에서 받아요."],
          ])}
        </div>
        <div>
          {list("구청에 물어볼 것", [
            ["permit", `${trade || "내 업종"} 영업신고나 등록이 되는지`,
              `${place.answer ? `PlaceOS 점검 결과는 「${place.answer}」예요. ` : ""}건축과와 ${(tradeKey && DESK[tradeKey]) || "그 업종을 맡는 부서"}에 주소와 층을 말하고 물어봐요.`],
            ["use-change", "용도변경이 필요한지", "정화조와 주차 기준이 함께 바뀔 수 있어요. 비용을 누가 낼지는 건물주와 정해요."],
          ])}
          {list("건물주에게 물어볼 것", [
            ["before", "앞 가게가 나간 때와 이유", "권리금과 시설 철거가 얽혀 있는지 봐요."],
            ["restore", "원상회복을 어디까지 하는지", "계약서 특약에 사진과 함께 적어 둬요."],
            ["repair", "수리는 누가 하는지", "누수, 냉난방, 간판 자리를 나눠 적어요."],
            ["fee", "관리비 내역", "월 정액이면 무엇이 들어 있는지 물어봐요. 일반관리비, 청소비, 경비비, 승강기 유지비 등 14개 항목의 내역을 달라고 할 수 있어요(2026년 5월 12일 뒤에 맺거나 갱신한 계약)."],
          ])}
          <h3>무료로 물어볼 곳</h3>
          <dl>
            <div><dt>서울시 상가임대차 상담</dt><dd><a href="tel:1600-0700">1600-0700</a> (내선 1)</dd></div>
            <div><dt>상가건물임대차분쟁조정위원회</dt><dd>월세, 보증금, 권리금 다툼</dd></div>
            <div><dt>찾기쉬운 생활법령정보</dt><dd><a href="https://www.easylaw.go.kr/CSP/csp1/lifeLawDetail/getLifeLawDetail.do?csmfldSeq=627&csmfldClsfSeq=3" target="_blank" rel="noopener noreferrer">상가건물 임대차 안내 (새 창)</a></dd></div>
          </dl>
        </div>
      </div>
      <p className="cc-foot">법과 제도는 {CHECKED_ON}에 확인했어요. 표시한 항목은 이 브라우저에만 남고, 적은 금액은 저장하지 않아요.</p>
    </div>
  </FullDialog>;
}
