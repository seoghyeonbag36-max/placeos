/**
 * #admin 「현장 확인」 칸(2026-12-27 · 보고서 추가 1).
 * 잡는 회귀: 토큰 없이 부르는 것 · 맞은 비율처럼 읽히는 숫자를 내는 것 · 「영업 중이었어요」가 눌린 층이 빠지는 것 · 표가 없는 상태를 0으로 읽게 두는 것.
 * 값은 합성이다.
 */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import AdminVisits from "./AdminVisits";
import type { AdminVisits as Payload } from "@/lib/api";
import { installFetchStub } from "@/test/fetchStub";

const URL = /\/api\/v1\/admin\/visits$/;
const REQ = { token: "op-token", seq: 1 };
const BODY: Payload = { ready: true, note: "합성 안내 — 458곳 조사와 섞지 않습니다", districts: [
  { id: "seoulsup", name: "서울숲 아틀리에길", vacant: 125, checked: 3, empty: 4, open: 2, unsure: 1, wrong: [
    { pnu: "1", floor: 1, name: "성수동1가 656-103", certainty: "probable", open: { n: 2, last: "2026-12" }, empty: { n: 1, last: "2026-11" } },
    { pnu: "2", floor: -1, name: null, certainty: null, open: { n: 1, last: "2026-12" } }] },
  { id: "yeonnam", name: "연남동", vacant: null, checked: 1, empty: 1, open: 0, unsure: 0, wrong: [] },
] };

describe("관리자 콘솔 현장 확인 칸(AdminVisits)", () => {
  it("토큰 전에는 아무것도 부르지 않는다", () => {
    const api = installFetchStub([]);
    render(<AdminVisits request={null} />);
    expect(screen.getByText(/관리자 토큰을 넣고 조회하면/)).toBeTruthy();
    expect(api.calls).toHaveLength(0);
  });

  it("상권마다 확인이 붙은 층 수를, 그 아래에 가서 고칠 층을 적는다 — 비율은 없다", async () => {
    const api = installFetchStub([{ match: URL, body: BODY }]);
    render(<AdminVisits request={REQ} />);
    const table = await screen.findByRole("table", { name: "상권별 현장 확인" });
    expect(api.calls[0].headers["X-Admin-Token"]).toBe("op-token");
    expect([...table.querySelectorAll("tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent)))
      .toEqual([["서울숲 아틀리에길", "3 / 125", "4", "2", "1"], ["연남동", "1", "1", "0", "0"]]);
    expect(within(screen.getByRole("list")).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "서울숲 아틀리에길, 성수동1가 656-103 1층 (추정) — 비어 있었음 1명, 마지막 2026년 11월 · 영업 중이었음 2명, 마지막 2026년 12월",
      "서울숲 아틀리에길, 2 지하 1층 (지금은 빈 층 목록에 없음) — 영업 중이었음 1명, 마지막 2026년 12월",
    ]);
    expect(screen.getByText(/458곳 조사와 섞지 않습니다/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("%");
  });

  it("표가 아직 없으면 0이 아니라 「아직 묻지 않습니다」라고 말한다 · 403 은 삼키지 않는다", async () => {
    installFetchStub([{ match: URL, body: { ready: false, note: "", districts: [] } }]);
    const view = render(<AdminVisits request={REQ} />);
    expect(await screen.findByText("아직 묻지 않습니다.")).toBeTruthy();
    expect(screen.queryByText("아직 눌린 층이 없습니다.")).toBeNull();
    view.unmount();
    installFetchStub([{ match: URL, status: 403, body: { detail: "no" } }]);
    render(<AdminVisits request={REQ} />);
    expect((await screen.findByRole("alert")).textContent).toContain("403");
  });
});
