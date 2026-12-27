import { useEffect, useRef, type ReactNode } from "react";
import "./FullDialog.css";

/**
 * 화면을 다 덮는 창(2026-12-26) — 「건물주에게 건네는 한 장」 · 「계약하기 전에 확인할 것」이 같이 쓴다. 여닫기는 hooks/useOverlay.
 *
 * 다른 주소로 옮기지 않고 그 위에 연다 — Proposal 에 적던 값과 Page 에서 고른 자리는 그 화면이 떠 있는 동안만 있어, 옮기면 사라진다.
 * 네이티브 <dialog> + showModal 이라 초점이 안에 갇히고 Esc · 휴대폰의 「뒤로」는 cancel 로 온다. 열리면 제목(h2)을 읽고, 닫으면 누른 단추로 돌아간다.
 */
export default function FullDialog({ label, className = "", onClose, children }: {
  label: string; className?: string; onClose: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current, back = document.activeElement as HTMLElement | null;
    if (node && !node.open) {
      // jsdom 에는 showModal 이 없다 — 그때는 open 속성으로 물러난다(테스트 · 옛 브라우저)
      if (typeof node.showModal === "function") node.showModal(); else node.setAttribute("open", "");
    }
    node?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
    return () => {
      if (node?.open && typeof node.close === "function") node.close();
      back?.focus?.({ preventScroll: true });
    };
  }, []);
  return <dialog ref={ref} className={`full-dialog ref-theme ${className}`} aria-label={label}
    onCancel={(e) => { e.preventDefault(); onClose(); }}>{children}</dialog>;
}
