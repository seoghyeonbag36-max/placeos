import { useState } from "react";
import NearbyCompetition from "./NearbyCompetition";
import "./TransitAccessPanel.css";

/**
 * Page 건물 상세의 「주변 업종 지도」(2026-11-29 사용자 지시 — Plan 에서 Page 로 옮김).
 *
 * 펼친 뒤에만 그린다 — NearbyCompetition 은 마운트하면 지도를 그 건물 100m 안으로 맞추고 업종 목록을 부르므로,
 * 건물을 고를 때마다 지도가 움직이거나 호출이 나가지 않게 「찾아오는 길」(TransitAccessPanel)과 같이 눌러서 연다.
 * 접는 틀의 모양은 그 패널의 CSS(.transit-access-panel)를 그대로 쓴다.
 */
export default function NearbyCompetitionPanel({ districtId, lat, lng, industry }: {
  districtId: string; lat: number; lng: number; industry: string;
}) {
  const [open, setOpen] = useState(false);
  return <section className="transit-access-panel" aria-label="주변 업종 지도">
    <details open={open}>
      <summary onClick={(event) => { event.preventDefault(); setOpen((v) => !v); }}>주변 업종 지도 · 같은 업종과 체인점</summary>
      {open && <NearbyCompetition districtId={districtId} lat={lat} lng={lng} industry={industry} />}
    </details>
  </section>;
}
