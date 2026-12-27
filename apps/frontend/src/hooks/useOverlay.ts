import { useCallback, useEffect, useState } from "react";

/**
 * 화면을 다 덮는 창(components/FullDialog)을 여닫는다 — **「뒤로」가 그 창을 닫는다**.
 *
 * 화면처럼 보이는 창이라 휴대폰에서 「뒤로」를 누르면 창이 닫혀야 한다. 기록을 하나 더하고, 그 기록에서 나오면(닫기 단추도 뒤로 간다) 닫는다 —
 * 닫는 길이 하나라 뒤에 남는 기록이 없다. 주소가 그대로면 창만 닫힌 것이라, 주소를 다시 읽는 뒤의 화면(App · StepFlow)에는 알리지 않는다 —
 * 적던 값 · 고른 건물 · 단계가 바뀌지 않는다.
 */
export function useOverlay() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const from = window.location.href;
    const on = (e: PopStateEvent) => {
      if (window.location.href === from) e.stopImmediatePropagation();
      setOpen(false);
    };
    window.addEventListener("popstate", on, true);      // capture — 뒤의 화면보다 먼저 듣는다
    return () => window.removeEventListener("popstate", on, true);
  }, [open]);
  const show = useCallback(() => {
    window.history.pushState(window.history.state, "", window.location.href);
    setOpen(true);
  }, []);
  const hide = useCallback(() => window.history.back(), []);
  return { open, show, hide };
}
