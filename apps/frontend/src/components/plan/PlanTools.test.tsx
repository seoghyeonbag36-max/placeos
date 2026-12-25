/** 지도의 색 풀이와 바탕 고르기 — 지도에 없는 것을 풀이하지 않고, 어느 바탕에서든 다른 바탕으로 갈 수 있는가 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { MapBase } from "@/lib/sceneSupport";
import { SOFT_LOOK } from "@/lib/vacancyLook";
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
    open({ vacant: true, soft: true });
    expect(key()).toBe("빈 층이 있는 건물빈 층이 추정뿐인 건물12그 둘레의 빈 층 수실측 범위");
    const help = read();
    expect(help.textContent).toContain("가까이 가면 숫자 없이 건물만 보여요");
    // 빈 층이 없는 건물은 네이버가 그린 그대로다 — 우리가 칠한 흰 상가가 없으니 풀이에도 없다
    expect(help.textContent).toContain("연두가 아닌 건물은 빈 층이 안 나왔거나 조사하지 않은 곳이에요");
    expect(help.textContent).toContain("도로와 옅은 건물, 가게와 아파트, 시설, 역 이름은 네이버 지도예요");
    for (const gone of ["흰 건물", "조사한 상가", "길 쪽 벽"]) expect(help.textContent, gone).not.toContain(gone);
  });

  it("Proposal 은 희망서를 쓰는 자리를 맨 앞에 풀이하고, 자리를 바꾸는 곳은 Page 라고 적는다", () => {
    open({ vacant: true, soft: true, form: true, picked: true });
    expect(key()).toBe("희망서를 쓰는 자리빈 층이 있는 건물빈 층이 추정뿐인 건물12그 둘레의 빈 층 수실측 범위");
    const help = read();
    expect(help.textContent).toContain("자리를 바꾸려면 Page에서 다른 건물을 고르세요");
    expect(help.textContent).toContain("건물을 누르면 몇 층이 비었는지 나와요");
    // 눌러도 Page 로 가지 않고, 이 화면에는 목록이 없다
    for (const gone of ["누르면 Page에서 그 건물이 열려요", "목록의 「빈 호실」"]) expect(help.textContent, gone).not.toContain(gone);
  });

  it("Proposal 에서 아직 건물을 고르지 않았으면 지도에 없는 자리를 풀이하지 않는다", () => {
    open({ vacant: true, soft: true, form: true });
    expect(key()).not.toContain("희망서를 쓰는 자리");
    expect(read().textContent).toContain("Page에서 건물을 고르면 희망서를 쓰는 자리를 여기에 짚어 드려요");
  });

  it("빈 층 자료를 못 받았으면 연두를 말하지 않는다 — 빈 건물도 옅게 보인다", () => {
    open({ soft: true });
    expect(screen.queryByRole("list", { name: "지도 색" })).toBeNull();
    const help = read();
    expect(help.textContent).not.toContain("연두");
    expect(help.textContent).toContain("도로와 옅은 건물");
  });

  it("Platform 의 그림 지도는 옅게 물린 건물을 풀이한다 — 벽의 파랑 · 빨강은 지도에 없다", () => {
    open({ base: "plan", vacant: true, soft: true });
    const help = read();
    expect(within(help).getAllByRole("list").map((l) => l.textContent)).toEqual(["빈 층이 있는 건물빈 층이 추정뿐인 건물12그 둘레의 빈 층 수실측 범위", "조사한 상가그 밖의 건물횡단보도 추정"]);
    expect(help.textContent).toContain("연두가 아닌 건물은 옅게 그렸어요");
    for (const gone of ["흰 건물", "길 쪽 벽"]) expect(help.textContent, gone).not.toContain(gone);
  });

  it("빈 층 견본은 지도의 면과 같은 색이다", () => {
    open({ vacant: true, soft: true });
    const tools = screen.getByRole("list", { name: "지도 색" }).closest<HTMLElement>(".plan-tools")!;
    expect(["--mark", "--mark-line", "--mark-guess-line"].map((k) => tools.style.getPropertyValue(k))).toEqual([SOFT_LOOK.confirmed.fill, SOFT_LOOK.confirmed.line, SOFT_LOOK.probable.line]);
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
