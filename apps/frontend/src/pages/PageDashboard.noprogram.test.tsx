/** 옛 거점 보드(#board) — Program 섹션(「상권 행사 · 콘텐츠」 · GET /marketing/{id})을 걷은 뒤에도 심층 뷰가 선다 (2026-11-29).
 *
 * 이 화면은 서버 `/marketing/*` 와 함께 Program 코드를 지울 때 그 섹션만 걷었다. 지킬 것:
 *   1. 거점을 열면 상세·매물을 받고 심층 뷰가 서며, 지운 `/marketing/{id}` 를 부르지 않는다(부르면 404 가 화면 전체를 에러로 떨어뜨린다)
 *   2. 「상권 행사 · 콘텐츠」 섹션과 그 로그인 안내가 다시 나오지 않는다
 */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import PageDashboard from "@/pages/PageDashboard";
import { district } from "@/test/fixtures";
import { installFetchStub } from "@/test/fetchStub";

// 지도 SDK 는 이 테스트의 관심사가 아니다 — 불러오기에 실패하는 쪽으로 닫아 둔다.
vi.mock("@/lib/naverMap", () => ({
  loadNaverMaps: () => Promise.reject(new Error("지도 SDK 없음(테스트)")),
  describeNaverMapError: (e: unknown) => String(e),
}));

const HUB = "garosugil";
const DETAIL = {
  id: HUB, name: HUB, sub: "테스트 상권", gu: "강남구", type: "패션",
  center: [37.5205, 127.023], zoom: 16, poi: [], zones: [], units: [], events: [], insta: [],
};

describe("PageDashboard — Program 섹션을 걷은 뒤", () => {
  it("거점을 열어도 /marketing 을 부르지 않고 「상권 행사 · 콘텐츠」 섹션이 없다", { timeout: 20000 }, async () => {
    const api = installFetchStub([
      { match: /\/commercial-districts$/, body: [district(HUB)] },
      { match: new RegExp(`/commercial-districts/${HUB}$`), body: DETAIL },
      { match: new RegExp(`/commercial-districts/${HUB}/postings$`), body: [] },
    ]);
    render(<PageDashboard />);
    fireEvent.click(await screen.findByRole("button", { name: new RegExp(HUB) }));

    // 심층 뷰가 상세와 매물을 둘 다 받았다 — 위 Promise.all 이 marketing 때문에 깨지지 않는다
    await waitFor(() => expect(api.count(new RegExp(`/commercial-districts/${HUB}/postings$`))).toBe(1));
    await waitFor(() => expect(api.count(new RegExp(`/commercial-districts/${HUB}$`))).toBeGreaterThanOrEqual(1));
    expect(api.count(/\/marketing\//)).toBe(0);
    expect(screen.queryByText(/상권 행사 · 콘텐츠/)).toBeNull();
    expect(screen.queryByText(/시드 카피/)).toBeNull();
  });
});
