/**
 * Page 건물 상세의 「주변 업종 지도」(2026-11-29 · Plan 에서 옮겨 옴) — 펼치기 전에는 아무것도 부르지 않고, 펼치면 업종 목록을 받아 조회 칸을 보인다.
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import NearbyCompetitionPanel from "./NearbyCompetitionPanel";
import { installFetchStub } from "@/test/fetchStub";

afterEach(() => cleanup());

describe("Page · 주변 업종 지도", () => {
  it("접혀 있는 동안은 업종 목록도 점포도 부르지 않는다 — 건물을 고를 때마다 지도가 움직이지 않는다", () => {
    const api = installFetchStub([{ match: /\/ai\/industries$/, body: { industries: [{ key: "cafe", label: "카페", input: "카페", model_label: "카페" }] } }]);
    render(<NearbyCompetitionPanel districtId="garosugil" lat={37.52} lng={127.02} industry="카페" />);
    expect(screen.getByText("주변 업종 지도 · 같은 업종과 체인점")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "조회" })).toBeNull();
    expect(api.count(/\/ai\/industries$/)).toBe(0);
  });

  it("펼치면 내 업종을 고른 조회 칸이 나오고, 「조회」를 눌러야 점포를 찾는다", async () => {
    const api = installFetchStub([
      { match: /\/ai\/industries$/, body: { industries: [{ key: "cafe", label: "카페", input: "카페", model_label: "카페" }] } },
      { match: /\/nearby-stores/, body: { counts: { same: 1, same_chain: 0 }, stores: [], notes: [], store_as_of: "2026-09", edge_truncated: false } },
    ]);
    render(<NearbyCompetitionPanel districtId="garosugil" lat={37.52} lng={127.02} industry="카페" />);
    fireEvent.click(screen.getByText("주변 업종 지도 · 같은 업종과 체인점"));
    await waitFor(() => expect(api.count(/\/ai\/industries$/)).toBe(1));
    expect(await screen.findByRole("button", { name: "조회" })).toBeTruthy();
    expect(screen.getByText(/업종과 반경을 확인하고 「조회」를 누르면/)).toBeTruthy();
    expect(api.urls().some((u) => u.includes("nearby-stores"))).toBe(false);
    fireEvent.click(screen.getByText("주변 업종 지도 · 같은 업종과 체인점"));
    expect(screen.queryByRole("button", { name: "조회" })).toBeNull();
  });
});
