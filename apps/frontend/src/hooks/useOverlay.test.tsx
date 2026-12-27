/** 덮는 창을 여닫는 기록(2026-12-26 서비스 보고서 추가 2 · 3) — 「뒤로」는 그 창만 닫고, 주소가 그대로면 뒤의 화면은 그 일을 모른다 */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useOverlay } from "./useOverlay";

const behind = vi.fn();
beforeEach(async () => {
  await new Promise((done) => setTimeout(done, 20));      // 셋업이 주소를 비우며 낸 popstate 가 늦게 온다 — 다 온 뒤에 시작한다
  window.history.replaceState(null, "", "/#/explore?track=proposal&building=A");
  behind.mockClear();
  window.addEventListener("popstate", behind);
});
afterEach(() => { window.removeEventListener("popstate", behind); });

it("닫기도 「뒤로」도 창만 닫는다 — 주소를 다시 읽는 다른 화면(App · StepFlow)에 알리지 않는다", async () => {
  const { result } = renderHook(useOverlay);
  for (const leave of [() => result.current.hide(), () => window.history.back()]) {
    act(() => result.current.show());
    expect(result.current.open).toBe(true);
    act(leave);
    await waitFor(() => expect(result.current.open).toBe(false));
    expect(window.location.hash).toBe("#/explore?track=proposal&building=A");
  }
  expect(behind).not.toHaveBeenCalled();
});

it("주소까지 바뀌었으면 다른 화면도 안다 — 기록을 여러 칸 건너뛰어 나갔을 때", async () => {
  window.history.pushState(null, "", "/#/explore?track=proposal&building=B");
  const { result } = renderHook(useOverlay);
  act(() => result.current.show());
  act(() => window.history.go(-2));
  await waitFor(() => expect(result.current.open).toBe(false));
  expect(window.location.hash).toBe("#/explore?track=proposal&building=A");
  expect(behind).toHaveBeenCalledTimes(1);
});
