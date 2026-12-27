/**
 * StepFlow — 지도 없이 한 페이지에 한 질문씩(2026-11-30 · 화면설계서 6판 6-1).
 * 틀의 약속: 단계 하나만 보인다 · 필수 칸이 비면 「다음」이 잠기고 이유를 말한다 · 선택 단계는 건너뛸 수 있다 ·
 * 같은 본문이 여러 단계에 걸쳐도 지워지지 않는다 · 단계가 주소에 남고 뒤로가기가 앞 단계로 간다.
 */
import { useState } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StepFlow, { type StepDef } from "./StepFlow";
import type { TrackKey } from "@/design/tokens/colors";
import { hashWithStep, stepOf } from "@/flow/route";
import { installFetchStub } from "@/test/fetchStub";

const STEPS: StepDef[] = [
  { id: "a", body: "form", title: "첫 질문", ready: false, reason: "먼저 적어 주세요" },
  { id: "b", body: "form", title: "둘째 질문", optional: true },
  { id: "c", body: "other", title: "셋째 질문", cta: "끝내기" },
];

function Harness({ steps = STEPS, onDone, start = "a", track = "proposal" }: { steps?: StepDef[]; onDone?: () => void; start?: string; track?: TrackKey }) {
  const [id, setId] = useState(start);
  const [text, setText] = useState("");
  const withReady = steps.map((s) => (s.id === "a" ? { ...s, ready: text.trim() !== "" } : s));
  return <StepFlow track={track} label="테스트 화면" steps={withReady} activeId={id} onChange={setId} onDone={onDone}
    bodies={{ form: <input aria-label="값" value={text} onChange={(e) => setText(e.target.value)} />, other: <p>다른 본문</p> }} />;
}
const title = () => document.querySelector(".stepflow-title")!.textContent;
const next = () => document.querySelector<HTMLButtonElement>(".stepflow-next")!;

beforeEach(() => { window.history.replaceState(null, "", "#/explore?track=proposal&district=garosugil"); });
afterEach(() => cleanup());

describe("주소의 step", () => {
  it("stepOf · hashWithStep — step 만 더하고 떼고 다른 쿼리는 그대로 둔다", () => {
    expect(stepOf("#/explore?track=proposal&step=3")).toBe(3);
    expect(stepOf("#/explore?track=proposal")).toBeNull();
    expect(stepOf("#/explore?step=0")).toBeNull();
    expect(stepOf("#/explore?step=abc")).toBeNull();
    expect(stepOf("#/explore")).toBeNull();
    expect(hashWithStep("#/explore?track=posting&district=g", 4)).toBe("#/explore?track=posting&district=g&step=4");
    expect(hashWithStep("#/explore?track=posting&step=4", 5)).toBe("#/explore?track=posting&step=5");
    expect(hashWithStep("#/explore?track=posting&step=4", null)).toBe("#/explore?track=posting");
    expect(hashWithStep("#/explore?step=2", null)).toBe("#/explore");
    expect(hashWithStep("#/explore", 2)).toBe("#/explore?step=2");
  });
});

describe("StepFlow — 본문 아래 안내", () => {
  it("안내(after)는 첫 단계에서만 펼쳐 두고, 그다음부터는 접는다 — 지우지 않는다", () => {
    render(<StepFlow track="page" label="테스트 화면" steps={STEPS.map((s) => ({ ...s, ready: true }))} activeId="a" onChange={() => {}} bodies={{ form: <p>본문</p>, other: null }} after={<p>세 단계 진행 순서</p>} />);
    expect(screen.getByText("세 단계 진행 순서").closest("details")).toBeNull();
    cleanup();
    render(<StepFlow track="page" label="테스트 화면" steps={STEPS} activeId="b" onChange={() => {}} bodies={{ form: <p>본문</p>, other: null }} after={<p>세 단계 진행 순서</p>} />);
    const box = screen.getByText("세 단계 진행 순서").closest("details")!;
    expect(box.open).toBe(false);
    expect(box.querySelector("summary")!.textContent).toBe("단계가 이어지는 방식");
  });
});

describe("StepFlow — 단계가 열린 횟수(2026-12-26)", () => {
  const REAL: StepDef[] = ["place", "shop", "price"].map((id) => ({ id, body: id, title: id }));
  const sent = (api: ReturnType<typeof installFetchStub>) => api.matching(/\/metrics\/step$/).map((c) => (c.body as { step: string }).step);
  it("단계가 열릴 때마다 이름 하나만 보낸다 — 같은 단계에 머무는 동안은 다시 세지 않는다", () => {
    const api = installFetchStub([]);
    render(<Harness steps={REAL} start="place" />);
    fireEvent.click(next());
    expect(sent(api)).toEqual(["proposal-place", "proposal-shop"]);
    expect(api.calls.every((c) => c.headers.Authorization === undefined && Object.keys(c.body as object).join() === "step")).toBe(true);
  });
  it("주소의 step 으로 바로 열면 그 단계만 센다 — 스쳐 간 첫 단계는 연 것이 아니다", () => {
    const api = installFetchStub([]);
    window.history.replaceState(null, "", "#/explore?track=proposal&step=3");
    render(<Harness steps={REAL} start="place" />);
    expect(sent(api)).toEqual(["proposal-price"]);
  });
});

describe("StepFlow — 다른 트랙의 주소", () => {
  it("뒤로가기가 다른 트랙의 주소로 가는 중이면 따라가지 않고 그 주소에 step 기록을 남기지도 않는다 — 곧 이 화면이 내려간다", () => {
    render(<Harness start="c" />);
    const before = window.history.length;
    window.history.pushState(null, "", "#/explore?track=page&district=garosugil&step=2");
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(title()).toBe("셋째 질문");              // 둘째 단계로 가지 않았다
    expect(window.location.hash).toBe("#/explore?track=page&district=garosugil&step=2");   // 다른 트랙 주소를 건드리지 않았다
    expect(window.history.length).toBe(before + 1);   // 이 테스트가 민 한 칸뿐
  });

  it("트랙이 없는 지도 주소(허브 탭 「지도」의 #/explore)는 Platform 것이다 — Platform 만 단계를 적고 뒤로가기를 따라간다", () => {
    window.history.replaceState(null, "", "#/explore");
    render(<Harness start="b" track="platform" />);
    fireEvent.click(next());
    expect(window.location.hash).toBe("#/explore?step=3");
    window.history.pushState(null, "", "#/explore");
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(title()).toBe("첫 질문");
    cleanup();
    window.history.replaceState(null, "", "#/explore?step=2");
    render(<Harness start="b" track="page" />);
    fireEvent.click(next());
    expect(title()).toBe("셋째 질문");
    expect(window.location.hash).toBe("#/explore?step=2");
  });
});

describe("StepFlow", () => {
  it("단계 하나의 질문만 보이고 진행 표시가 몇 번째인지 말한다", () => {
    render(<Harness />);
    expect(title()).toBe("첫 질문");
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(screen.getByRole("region", { name: "테스트 화면" })).toBeTruthy();
    expect(screen.queryByText("둘째 질문")).toBeNull();
    expect((screen.getByRole("button", { name: "이전 단계" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("필수 칸이 비면 「다음」이 잠기고 이유를 말한다 — 채우면 풀린다", () => {
    render(<Harness />);
    expect(next().disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toBe("먼저 적어 주세요");
    expect(next().getAttribute("aria-describedby")).toBe(screen.getByRole("status").id);
    fireEvent.click(next());
    expect(title()).toBe("첫 질문");
    fireEvent.change(screen.getByLabelText("값"), { target: { value: "x" } });
    expect(next().disabled).toBe(false);
    expect(screen.queryByRole("status")).toBeNull();
    fireEvent.click(next());
    expect(title()).toBe("둘째 질문");
  });

  it("선택 단계에는 「건너뛰기」가 있고, 마지막 단계의 버튼은 cta 글 · onDone 을 부른다", () => {
    const onDone = vi.fn();
    render(<Harness onDone={onDone} start="b" />);
    expect(screen.getByRole("button", { name: "건너뛰기" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "건너뛰기" }));
    expect(title()).toBe("셋째 질문");
    expect(screen.queryByRole("button", { name: "건너뛰기" })).toBeNull();
    expect(next().textContent).toBe("끝내기");
    fireEvent.click(next());
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("둘째 단계부터 하단 「다음」 왼쪽에 「이전」이 선다 — 첫 단계에는 없고, 「다음」이 없는 단계에도 있다", () => {
    render(<Harness steps={[{ id: "a", body: "form", title: "첫째" }, { id: "b", body: "form", title: "둘째", optional: true },
      { id: "c", body: "form", title: "셋째", hideCta: true }]} />);
    const prev = () => screen.queryByRole("button", { name: "이전" });
    const footer = () => [...document.querySelectorAll(".stepflow-cta button")].map((b) => b.textContent);
    fireEvent.change(screen.getByLabelText("값"), { target: { value: "x" } });
    expect(prev()).toBeNull();
    fireEvent.click(next());
    expect(footer()).toEqual(["이전", "건너뛰기", "다음"]);
    fireEvent.click(next());
    expect(footer()).toEqual(["이전"]);
    fireEvent.click(prev()!);
    expect(title()).toBe("둘째");
    fireEvent.click(prev()!);
    expect(title()).toBe("첫째");
  });

  it("마지막 단계에 onDone 도 cta 도 없으면 「다음」이 없다 · hideCta 도 같다", () => {
    render(<Harness steps={[{ id: "a", body: "form", title: "하나뿐", ready: true }]} />);
    expect(document.querySelector(".stepflow-next")).toBeNull();
    cleanup();
    render(<Harness steps={[{ id: "a", body: "form", title: "첫째", ready: true, hideCta: true }, { id: "b", body: "form", title: "둘째" }]} />);
    expect(document.querySelector(".stepflow-next")).toBeNull();
  });

  it("같은 본문을 쓰는 단계 사이를 오가도 입력이 지워지지 않는다 — 방문한 본문은 숨길 뿐이다", () => {
    render(<Harness start="b" />);
    fireEvent.change(screen.getByLabelText("값"), { target: { value: "남아야 함" } });
    fireEvent.click(next());          // c — 다른 본문
    expect(screen.getByText("다른 본문")).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "값" })).toBeNull();    // 숨겨진 본문은 접근성 트리에 없다
    fireEvent.click(screen.getByRole("button", { name: "이전 단계" }));
    expect((screen.getByLabelText("값") as HTMLInputElement).value).toBe("남아야 함");
  });

  it("지나온 단계의 진행 막대를 눌러 돌아갈 수 있다 — 앞으로는 못 간다", () => {
    render(<Harness start="c" />);
    expect(screen.getByRole("button", { name: "1단계 첫 질문로 돌아가기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "2단계 둘째 질문로 돌아가기" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /3단계/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "2단계 둘째 질문로 돌아가기" }));
    expect(title()).toBe("둘째 질문");
    expect(screen.queryByRole("button", { name: /3단계/ })).toBeNull();
  });

  it("단계가 바뀔 때마다 주소에 step 이 남고, 첫 단계에서는 뗀다", () => {
    render(<Harness start="b" />);
    // 처음 열 때 첫 단계가 아니면 주소를 맞춰 둔다(기록은 늘리지 않는다)
    expect(window.location.hash).toBe("#/explore?track=proposal&district=garosugil&step=2");
    const before = window.history.length;
    fireEvent.click(next());
    expect(window.location.hash).toContain("step=3");
    expect(window.history.length).toBe(before + 1);
    fireEvent.click(screen.getByRole("button", { name: "1단계 첫 질문로 돌아가기" }));
    expect(window.location.hash).toBe("#/explore?track=proposal&district=garosugil");
  });

  it("주소의 step 이 부모가 준 단계보다 앞선다(주소로 바로 연 경우) — 범위 밖이면 무시한다", () => {
    window.history.replaceState(null, "", "#/explore?track=proposal&step=3");
    render(<Harness />);
    expect(title()).toBe("셋째 질문");
    cleanup();
    window.history.replaceState(null, "", "#/explore?track=proposal&step=9");
    render(<Harness />);
    expect(title()).toBe("첫 질문");
  });

  it("브라우저 뒤로가기(popstate)가 주소의 step 을 따라간다 — 이벤트 도중 재렌더로 리스너가 갈려도 놓치지 않는다", () => {
    render(<Harness start="b" />);
    fireEvent.click(next());
    expect(title()).toBe("셋째 질문");
    window.history.pushState(null, "", "#/explore?track=proposal&district=garosugil&step=2");
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(title()).toBe("둘째 질문");
    // step 이 없는 주소는 첫 단계
    window.history.pushState(null, "", "#/explore?track=proposal&district=garosugil");
    act(() => { window.dispatchEvent(new PopStateEvent("popstate")); });
    expect(title()).toBe("첫 질문");
  });
});
