/** 지도의 색 풀이와 바탕 고르기 — 지도에 없는 것을 풀이하지 않고, 어느 바탕에서든 다른 바탕으로 갈 수 있는가 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MapBase } from "@/lib/sceneSupport";
import { PlanTools } from "./PlanTools";

const open = (props: Partial<Parameters<typeof PlanTools>[0]> = {}) => {
  const onBase = vi.fn<(next: MapBase) => void>();
  render(<PlanTools base="mixed" onBase={onBase} {...props} />);
  return onBase;
};
const key = () => screen.queryByRole("list", { name: "지도 색" })?.textContent;
const read = () => { fireEvent.click(screen.getByRole("button", { name: "읽는 법" })); return screen.getByRole("region", { name: "지도 읽는 법" }); };

describe("PlanTools", () => {
  it("바탕은 셋이고, 지금 바탕을 짚는다", () => {
    const onBase = open(), group = within(screen.getByRole("group", { name: "지도 바탕" }));
    expect(group.getAllByRole("button").map((b) => [b.textContent, b.getAttribute("aria-pressed")])).toEqual([["기본 지도", "true"], ["그림 지도", "false"], ["네이버 지도", "false"]]);
    fireEvent.click(group.getByRole("button", { name: "네이버 지도" }));
    expect(onBase).toHaveBeenCalledExactlyOnceWith("naver");
  });

  it("Page 의 기본 지도에는 색 견본을 세우지 않는다 — 흰 네모 하나는 빈 체크박스로 보인다. 뜻은 「읽는 법」에 있다", () => {
    open();
    expect(key()).toBeUndefined();
    const help = read();
    expect(within(help).queryByRole("list")).toBeNull();
    expect(help.textContent).toContain("흰 건물은 빈 층을 조사한 상가 건물이고, 연두는 그 가운데 빈 층이 나온 건물이에요");
    expect(help.textContent).toContain("가게와 아파트, 시설, 역 이름은 네이버 지도예요");
    expect(help.textContent).toContain("우리 목록과 출처가 달라 가게 이름이 다를 수 있어요");
  });

  it("Platform 의 기본 지도는 빈 층 풀이를 늘 세우고, 숫자가 가까이서는 사라진다고 적는다", () => {
    open({ vacant: true });
    expect(key()).toBe("빈 층이 있는 건물빈 층이 추정뿐인 건물12그 둘레의 빈 층 수실측 범위");
    const help = read();
    expect(help.textContent).toContain("가까이 가면 숫자 없이 건물만 보여요");
    expect(help.textContent).toContain("조사한 상가");
    expect(help.textContent).not.toContain("길 쪽 벽");      // 그림 지도에만 있는 색
  });

  it("「읽는 법」 안에서 다른 바탕으로 가고, 그림 지도에서는 이름이 있는 기본 지도로 돌아온다", () => {
    const onBase = open();
    fireEvent.click(within(read()).getByRole("button", { name: "그림 지도로 보기" }));
    expect(onBase).toHaveBeenLastCalledWith("plan");
    expect(screen.queryByRole("region", { name: "지도 읽는 법" })).toBeNull();
    fireEvent.click(within(read()).getByRole("button", { name: "네이버 지도로 보기" }));
    expect(onBase).toHaveBeenLastCalledWith("naver");
  });

  it("그림 지도에서는 다섯 색을 풀고, 이름이 있는 기본 지도로 가는 길을 둔다", () => {
    const onBase = open({ base: "plan" });
    expect(key()).toBe("조사한 상가길 쪽 벽옆 건물과 붙은 벽그 밖의 건물횡단보도 추정");
    fireEvent.click(within(read()).getByRole("button", { name: "기본 지도로 보기" }));
    expect(onBase).toHaveBeenLastCalledWith("mixed");
  });

  it("이름을 따로 띄우지 못해 네이버 지도 그대로 깔렸으면 흰 건물을 풀이하지 않는다", () => {
    open({ drawn: "naver" });
    expect(screen.queryByRole("button", { name: "읽는 법" })).toBeNull();
    expect(screen.getByRole("button", { name: "기본 지도" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("Esc 로 닫으면 연 단추로 돌아간다", () => {
    open();
    fireEvent.keyDown(read(), { key: "Escape" });
    expect(screen.queryByRole("region", { name: "지도 읽는 법" })).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "읽는 법" }));
  });
});
