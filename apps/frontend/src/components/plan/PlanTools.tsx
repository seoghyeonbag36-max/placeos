/**
 * 그림 지도의 색 풀이와 바탕 고르기(2026-12-24). 색만 보고는 뜻을 알 수 없는 변(파랑 · 빨강)을 늘 풀어 적는다 — 휴대폰에서는 「읽는 법」 안에 있다.
 * 그림 지도에는 역 · 가게 이름이 없다. 그게 필요하면 「네이버 지도」로 바꾼다. 고른 것은 이 브라우저에 남는다.
 * 휴대폰은 자리가 좁아 「읽는 법」 하나만 두고, 네이버 지도로 바꾸는 단추는 그 안에 있다(돌아오는 단추는 늘 보인다 — stage.css).
 */
import { useId, useRef, useState } from "react";
import type { MapBase } from "@/lib/sceneSupport";
import { PLAN_COLOR } from "./planPaint";

const KEYS: { text: string; color: string; shape: "area" | "edge" | "dot" }[] = [
  { text: "조사한 상가", color: PLAN_COLOR.shop, shape: "area" },
  { text: "길 쪽 벽", color: PLAN_COLOR.street, shape: "edge" },
  { text: "옆 건물과 붙은 벽", color: PLAN_COLOR.joined, shape: "edge" },
  { text: "그 밖의 건물", color: PLAN_COLOR.other, shape: "area" },
  { text: "횡단보도 추정", color: PLAN_COLOR.crossing, shape: "dot" },
];

export function PlanTools({ base, onBase }: { base: MapBase; onBase: (next: MapBase) => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const plan = base === "plan";
  const close = () => { setOpen(false); button.current?.focus(); };
  const keys = KEYS.map((k) => <li key={k.text}><i data-shape={k.shape} style={{ background: k.color }} />{k.text}</li>);
  return (
    <div className="plan-tools" data-base={base}>
      {plan && <section id={id} className="plan-help" hidden={!open} aria-label="지도 읽는 법"
        onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } }}>
        <h2>지도 읽는 법</h2>
        <ul className="plan-keys">{keys}</ul>
        <p>흰 건물은 빈 층을 조사한 상가 건물이고, 연두는 그 가운데 빈 층이 나온 건물이에요. 베이지 건물은 상가가 아니에요. 더 짙은 쪽은 높이를 모르는 건물이에요.</p>
        <p>건물 외곽선은 V-World, 도로와 공원, 물, 주변 건물은 © OpenStreetMap 기여자(ODbL)와 East Asian Buildings(CC BY 4.0)이고 Overture Maps로 받았어요. 길 폭, 길 쪽 벽, 횡단보도 자리는 추정이에요. 횡단보도는 자료에 없어 큰길이 만나는 곳마다 그려 넣었어요.</p>
        <p>역과 가게 이름은 네이버 지도에 있어요. <button type="button" className="plan-link" onClick={() => { setOpen(false); onBase("naver"); }}>네이버 지도로 보기</button></p>
        <button type="button" className="plan-close" onClick={close}>닫기</button>
      </section>}
      {plan && <div className="plan-legend">
        <ul className="plan-keys" aria-label="지도 색">{keys}</ul>
        <button ref={button} type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)}>읽는 법</button>
      </div>}
      <div className="stage-seg plan-base" role="group" aria-label="지도 바탕">
        <button type="button" aria-pressed={plan} onClick={() => onBase("plan")}>그림 지도</button>
        <button type="button" aria-pressed={!plan} onClick={() => { setOpen(false); onBase("naver"); }}>네이버 지도</button>
      </div>
    </div>
  );
}
