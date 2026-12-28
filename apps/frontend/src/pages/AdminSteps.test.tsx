/**
 * #admin 「단계별 횟수」 칸(2026-12-26 · 보고서 추가 5) — 하루 합계를 단계 묶음별로 보인다.
 * 잡는 회귀: 토큰 없이 부르는 것 · 앞뒤 7일을 섞는 것 · 남은 비율의 분모 · 몇 번뿐인 줄을 「가장 많이 줄어드는 곳」으로 짚는 것 ·
 *   표(DB)가 없는 상태를 「0번」으로 읽게 두는 것. 값은 합성이다.
 */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AdminSteps from "./AdminSteps";
import type { AdminSteps as Payload } from "@/lib/api";
import { STEP_LABEL } from "@/lib/stepCount";
import { installFetchStub } from "@/test/fetchStub";

const STEPS = /\/api\/v1\/admin\/steps\?days=14$/;
const REQ = { token: "op-token", seq: 1 };
/** 14일치 — 앞 7일은 하루 `before`, 최근 7일은 하루 `now` */
const days = (before: number, now: number) => [...Array<number>(7).fill(before), ...Array<number>(7).fill(now)];
const payload = (counts: Record<string, number[]>, ready = true): Payload => ({
  ready, days: Array.from({ length: 14 }, (_, i) => `2026-12-${String(i + 14).padStart(2, "0")}`), note: "합성 안내 — 사람 수가 아닙니다",
  counts: { ...Object.fromEntries(Object.keys(STEP_LABEL).map((k) => [k, days(0, 0)])), ...counts },
});
const row = (table: string, name: string) =>
  within(screen.getByRole("table", { name: table })).getByRole("rowheader", { name }).closest("tr") as HTMLTableRowElement;
const cells = (tr: HTMLTableRowElement) => [...tr.querySelectorAll("td")].map((td) => td.textContent);

describe("관리자 콘솔 단계별 횟수 칸(AdminSteps)", () => {
  it("토큰 전에는 아무것도 부르지 않는다", () => {
    const api = installFetchStub([]);
    render(<AdminSteps request={null} />);
    expect(screen.getByText(/관리자 토큰을 넣고 조회하면/)).toBeTruthy();
    expect(api.calls).toHaveLength(0);
  });

  it("묶음 다섯에 모든 단계를 빠짐없이 싣고, 최근 7일과 그 앞 7일 · 앞 단계 대비 남은 비율을 보인다", async () => {
    const api = installFetchStub([{ match: STEPS, body: payload({
      ...Object.fromEntries(Object.keys(STEP_LABEL).filter((k) => k.startsWith("q-")).map((k) => [k, days(4, 9)])),
      "q-start": days(5, 20), "q-customer": days(4, 10), "page-fit": days(0, 10), "page-fit-back": days(0, 4),
    }) }]);
    render(<AdminSteps request={REQ} />);
    await screen.findByRole("table", { name: "질문" });
    expect(api.calls[0].headers["X-Admin-Token"]).toBe("op-token");
    expect(screen.getAllByRole("rowheader").map((th) => th.textContent)).toEqual(Object.values(STEP_LABEL));
    expect(["질문", "Platform", "Page", "Proposal", "단계 사이의 움직임"].map((name) => within(screen.getByRole("table", { name })).getAllByRole("rowheader").length))
      .toEqual([8, 6, 7, 12, 18]);
    expect(cells(row("질문", "분야"))).toEqual(["20", "140", "35", "—"]);
    expect(cells(row("질문", "손님"))).toEqual(["10", "70", "28", "50%"]);
    expect(cells(row("단계 사이의 움직임", "Page 3단계에서 목록으로 돌아갔다"))).toEqual(["4", "28", "0", "40% (3 업종이 되는지)"]);
    // 가장 많이 줄어드는 줄 하나만 — 손님(50%). 영업 시간(90%)은 아니다
    expect(row("질문", "손님").className).toBe("is-drop");
    expect(row("질문", "영업 시간").className).toBe("");
    expect(screen.getByText("합성 안내 — 사람 수가 아닙니다")).toBeTruthy();
  });

  it("몇 번 열리지 않은 단계는 비율이 낮아도 짚지 않는다", async () => {
    installFetchStub([{ match: STEPS, body: payload({ "q-start": days(0, 2), "q-customer": days(0, 0) }) }]);
    render(<AdminSteps request={REQ} />);
    await screen.findByRole("table", { name: "질문" });
    expect(cells(row("질문", "손님"))[3]).toBe("0%");
    expect(document.querySelector(".is-drop")).toBeNull();
  });

  it("합계 표가 아직 없으면 0번이 아니라 「아직 세지 않습니다」라고 말한다 · 403 은 삼키지 않는다", async () => {
    installFetchStub([{ match: STEPS, body: payload({}, false) }]);
    const view = render(<AdminSteps request={REQ} />);
    expect(await screen.findByText("아직 세지 않습니다.")).toBeTruthy();
    view.unmount();
    installFetchStub([{ match: STEPS, status: 403, body: { detail: "no" } }]);
    render(<AdminSteps request={REQ} />);
    expect((await screen.findByRole("alert")).textContent).toContain("403");
  });
});
