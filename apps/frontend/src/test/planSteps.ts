import { expect } from "vitest";
import { fireEvent, screen, waitFor } from "@testing-library/react";

/**
 * 지도 없는 단계 화면(components/step/StepFlow · 2026-11-30)에서 「다음」을 눌러 원하는 단계 제목까지 간다.
 * 필수 칸이 비어 「다음」이 잠겨 있으면 풀릴 때까지 기다린다(자리 목록을 받는 중 등) — 끝내 안 풀리면 시간 초과로 실패한다.
 * 단계를 거슬러 가려면 진행 막대(「N단계 … 로 돌아가기」)나 「이전 단계」 버튼을 쓴다.
 */
export async function goToStep(title: string, max = 14): Promise<void> {
  for (let i = 0; i < max; i++) {
    if (screen.queryByRole("heading", { level: 2, name: title })) return;
    if (!document.querySelector(".stepflow-next")) throw new Error(`「${title}」 단계로 갈 수 없다 — 지금 단계(${stepTitle() || "없음"})에 「다음」 버튼이 없다`);
    await waitFor(() => {
      const next = document.querySelector<HTMLButtonElement>(".stepflow-next");
      expect(next).not.toBeNull();
      expect(next!.disabled).toBe(false);
    });
    const next = document.querySelector<HTMLButtonElement>(".stepflow-next");
    if (next) fireEvent.click(next);
  }
  throw new Error(`「${title}」 단계에 ${max}번 눌러도 닿지 못했다`);
}

/** 지금 단계 제목 */
export const stepTitle = () => document.querySelector(".stepflow-title")?.textContent ?? "";
