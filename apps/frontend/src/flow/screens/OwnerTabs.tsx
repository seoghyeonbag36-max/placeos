/**
 * 건물주 화면의 세 탭 — Page · Proposal · Plan (2026-11-30 · 화면설계서 7판 §2).
 *
 * 창업자의 네 트랙(Platform · Page · Proposal · Plan)과 이름은 같되 건물주의 일에 맞춘 세 쪽이다:
 *   Page = 내 건물을 고르고 정보를 적는다 · Proposal = 내 건물에 온 입점 희망서를 읽는다 · Plan = 계약한 창업자의 사전 안내서를 읽는다.
 * 흐름 화면의 `banner` 자리에 얹는다. 「역할 바꾸기」는 역할 선택(`#/role`)으로 간다.
 */
import type { ReactNode } from "react";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";

export type OwnerTab = "page" | "proposal" | "plan";

const TABS: { key: OwnerTab; label: string; path: string }[] = [
  { key: "page", label: "Page", path: "/owner" },
  { key: "proposal", label: "Proposal", path: "/owner/proposals" },
  { key: "plan", label: "Plan", path: "/owner/plans" },
];

export function OwnerTabs({ current }: { current: OwnerTab }): ReactNode {
  return (
    <div className="ow-head">
      <nav className="ow-tabs" aria-label="건물주 화면">
        {/* 2026-12-01: Plan 을 화면에서 숨긴 동안(lib/screenFlags) Plan 탭은 그리지 않는다 — 항목 · 화면 코드 · 받은 문서는 그대로 */}
        {TABS.filter((t) => PLAN_ON_SCREEN || t.key !== "plan").map((t) => (
          <a key={t.key} href={`#${t.path}`} className={"ow-tab" + (t.key === current ? " is-on" : "")} data-track={t.key}
            aria-current={t.key === current ? "page" : undefined}>{t.label}</a>
        ))}
      </nav>
      <a className="ow-role" href="#/role">역할 바꾸기</a>
    </div>
  );
}
