/**
 * 지도의 색 풀이와 바탕 고르기(2026-12-24 · 바탕 셋은 2026-12-25). 색만 보고는 뜻을 알 수 없는 변(파랑 · 빨강)을 늘 풀어 적는다 — 휴대폰과 낮은 화면에서는 「읽는 법」 안에 있다(stage.css).
 * Platform · Proposal 은 빈 층이 주인공이라 빈 층 · 실측 범위 · 숫자를 늘 적고, 나머지 색은 「읽는 법」에 둔다. 바탕을 바꿔도 그 풀이는 남는다.
 *
 *   기본 지도    네이버 지도에 조사한 상가와 빈 층을 끼운 것 — 가게 · 아파트 · 시설 이름이 보인다. Platform · Proposal 은 빈 층만 끼운다
 *   그림 지도    상권 그림 자료로 그린 것 — 이름이 없는 대신 벽과 건물이 또렷하다. Platform · Proposal 은 건물을 옅게 물린다
 *   네이버 지도  네이버 지도 그대로
 *
 * 고른 것은 이 브라우저에 남는다. 휴대폰은 자리가 좁아 「읽는 법」 하나만 두고, 다른 바탕으로 바꾸는 단추는 그 안에 있다(돌아오는 단추는 늘 보인다 — stage.css).
 */
import { useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { MapBase } from "@/lib/sceneSupport";
import { SOFT_LOOK } from "@/lib/vacancyLook";
import { PLAN_COLOR } from "./planPaint";

interface Key { text: string; shape: string; color?: string; sample?: ReactNode }
const CROSSING: Key = { text: "횡단보도 추정", color: PLAN_COLOR.crossing, shape: "dot" };
const KEYS: Key[] = [
  { text: "조사한 상가", color: PLAN_COLOR.shop, shape: "area" },
  { text: "길 쪽 벽", color: PLAN_COLOR.street, shape: "edge" },
  { text: "옆 건물과 붙은 벽", color: PLAN_COLOR.joined, shape: "edge" },
  { text: "그 밖의 건물", color: PLAN_COLOR.other, shape: "area" },
  CROSSING,
];
/** 건물을 옅게 물린 그림 지도(Platform · Proposal) — 벽의 파랑 · 빨강이 없다 */
const SOFT_KEYS: Key[] = [
  { text: "조사한 상가", color: PLAN_COLOR.softShop, shape: "area" },
  { text: "그 밖의 건물", color: PLAN_COLOR.softOther, shape: "area" },
  CROSSING,
];

const VACANT_KEYS: Key[] = [
  { text: "희망서를 쓰는 자리", shape: "picked" },
  { text: "빈 층이 있는 건물", shape: "vacant" },
  { text: "빈 층이 추정뿐인 건물", shape: "guess" },
  { text: "모양 자료가 없는 건물", shape: "spot" },
  { text: "그 둘레의 빈 층 수", shape: "count", sample: "12" },
  { text: "실측 범위", shape: "range" },
];
/** 빈 층 견본의 색 — 지도의 면과 같은 것을 stage.css 에 넘긴다 */
const MARK = { "--mark": SOFT_LOOK.confirmed.fill, "--mark-line": SOFT_LOOK.confirmed.line, "--mark-guess-line": SOFT_LOOK.probable.line } as CSSProperties;
const BASES: { base: MapBase; name: string }[] = [{ base: "mixed", name: "기본 지도" }, { base: "plan", name: "그림 지도" }, { base: "naver", name: "네이버 지도" }];
const listed = (keys: readonly Key[]) => keys.map((k) => <li key={k.text}><i data-shape={k.shape} style={k.color ? { background: k.color } : undefined}>{k.sample}</i>{k.text}</li>);

/** `base` 는 고른 바탕, `drawn` 은 실제로 깔린 바탕(이름을 따로 띄우지 못하면 네이버 지도 그대로다), `vacant` 는 지도에 빈 층을 얹었는가(Platform · Proposal),
 *  `soft` 는 빈 층이 없는 건물을 옅게 물렸는가(Platform · Proposal), `dots` 는 점으로 찍은 건물이 있는가, `chips` 는 숫자 자리에 업종 칩이 서 있는가,
 *  `form` 은 희망서 화면인가(눌러도 자리를 바꾸지 않는다), `picked` 는 그 자리를 짚었는가 — 지도에 없는 것은 풀이에서도 뺀다 */
export function PlanTools({ base, drawn = base, onBase, vacant = false, soft = false, dots = false, chips = false, form = false, picked = false }: {
  base: MapBase; drawn?: MapBase; onBase: (next: MapBase) => void; vacant?: boolean; soft?: boolean; dots?: boolean; chips?: boolean; form?: boolean; picked?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  // 섞은 지도에서 우리가 칠한 바탕은 Page 의 흰 상가뿐이다 — 흰 견본 하나만 서면 빈 체크박스로 보여 세우지 않는다
  const ours = drawn !== "naver", keys = drawn !== "plan" ? [] : soft ? SOFT_KEYS : KEYS;
  const vacantKeys = VACANT_KEYS.filter((k) => (k.shape !== "count" || !chips) && (k.shape !== "spot" || dots) && (k.shape !== "picked" || picked));
  const close = () => { setOpen(false); button.current?.focus(); };
  const go = (to: MapBase, text: string) => <button type="button" className="plan-link" onClick={() => { setOpen(false); onBase(to); }}>{text}</button>;
  const white = "흰 건물은 빈 층을 조사한 상가 건물이고, 연두는 그 가운데 빈 층이 나온 건물이에요.";
  return (
    <div className="plan-tools" data-base={base} data-vacant={vacant || undefined} style={vacant ? MARK : undefined}>
      {(ours || vacant) && <section id={id} className="plan-help" hidden={!open} aria-label="지도 읽는 법"
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}>
        <h2>지도 읽는 법</h2>
        {vacant && <>
          <ul className="plan-keys">{listed(vacantKeys)}</ul>
          {form && <p>{picked ? "희망서를 쓰는 자리는 굵은 테두리와 이름표로 짚었어요. 자리를 바꾸려면 Page에서 다른 건물을 고르세요." : "Page에서 건물을 고르면 희망서를 쓰는 자리를 여기에 짚어 드려요."}</p>}
          <p>연두 건물에 빈 층이 있어요. {chips ? "이 단계에서는 숫자 자리에 업종 칩이 서요. 칩을 누르면 그 자리를 비교에 담거나 빼요."
            : `숫자는 그 둘레의 빈 층을 더한 수예요. 가까이 가면 숫자 없이 건물만 보여요. ${form ? "건물에 마우스를 올리거나 건물을 누르면 몇 층이 비었는지 나와요."
              : "건물에 마우스를 올리면 몇 층이 비었는지 나오고, 누르면 Page에서 그 건물이 열려요."} 추정은 층을 모르는 점포가 다른 층이면 비어 있는 자리예요.`}</p>
          {dots && <p>동그란 점은 빈 층이 있는데 건물 모양 자료가 없는 곳이에요. 자리만 알아서 점으로 찍었어요.</p>}
          <p>굵은 선 안쪽이 실측 범위, 곧 빈 층을 조사한 곳이에요. 상권의 경계는 아니에요. 층을 모르는 공실 의심 건물은 이 지도에 없고 Page 지도에 있어요.{!form && " 목록의 「빈 호실」은 건축물대장으로 센 호실이라 빈 층 수와 달라요."}</p>
        </>}
        {ours && keys.length > 0 && <ul className={vacant ? "plan-keys is-more" : "plan-keys"}>{listed(keys)}</ul>}
        {drawn === "mixed" && <>
          {soft ? vacant && <p>연두가 아닌 건물은 빈 층이 안 나왔거나 조사하지 않은 곳이에요. 연두 건물의 외곽선은 V-World 자료라 그 둘레의 건물과 조금 어긋나기도 해요.</p>
            : <p>{white} 외곽선은 V-World 자료예요.</p>}
          <p>도로와 {soft ? "옅은" : "나머지"} 건물, 가게와 아파트, 시설, 역 이름은 네이버 지도예요. 이름은 네이버가 고른 곳만 나오고, 가까이 갈수록 많아져요. 우리 목록과 출처가 달라 가게 이름이 다를 수 있어요.</p>
          <p>{soft ? "다른 바탕으로도 볼 수 있어요." : "이름 없이 건물만 또렷하게 볼 수도 있어요."} {go("plan", "그림 지도로 보기")} {go("naver", "네이버 지도로 보기")}</p>
        </>}
        {drawn === "plan" && <>
          <p>{soft ? "연두가 아닌 건물은 옅게 그렸어요. 조금 더 밝은 쪽이 빈 층을 조사한 상가이고, 나머지는 조사하지 않은 건물이에요."
            : `${white} 베이지 건물은 조사하지 않은 그 밖의 건물이고, 더 짙은 쪽은 높이를 모르는 건물이에요.`}</p>
          <p>건물 외곽선은 V-World, 도로와 공원, 물, 주변 건물은 © OpenStreetMap 기여자(ODbL)와 East Asian Buildings(CC BY 4.0)이고 Overture Maps로 받았어요. {soft ? "길 폭과" : "길 폭, 길 쪽 벽,"} 횡단보도 자리는 추정이에요. 횡단보도는 자료에 없어 큰길이 만나는 곳마다 그려 넣었어요.</p>
          <p>역과 가게, 아파트 이름은 기본 지도에 있어요. {go("mixed", "기본 지도로 보기")}</p>
        </>}
        <button type="button" className="plan-close" onClick={close}>닫기</button>
      </section>}
      {(ours || vacant) && <div className="plan-legend">
        {(vacant || keys.length > 0) && <ul className="plan-keys" aria-label="지도 색">{listed(vacant ? vacantKeys : keys)}</ul>}
        <button ref={button} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>읽는 법</button>
      </div>}
      <div className="stage-seg plan-base" role="group" aria-label="지도 바탕">
        {BASES.map((b) => <button key={b.base} type="button" aria-pressed={base === b.base} onClick={() => { if (b.base === "naver") setOpen(false); onBase(b.base); }}>{b.name}</button>)}
      </div>
    </div>
  );
}
