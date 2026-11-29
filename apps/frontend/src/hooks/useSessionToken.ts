import { useEffect, useState } from "react";
import { loadToken, SESSION_CHANGED_EVENT } from "@/lib/session";

/**
 * 지금 세션 토큰 — 로그인 · 로그아웃 · 세션 만료(`SESSION_CHANGED_EVENT` · `lib/session`)를 따라 바뀐다.
 * 2026-11-29 Proposal(입점 희망서 · `pages/ProposalConsole`)과 「매칭 · 계약 현황」(`components/posting/PostingMatch`)이 같이 쓴다 —
 * 그전에는 PostingMatch 안에만 있었다. 유효한지는 서버가 판정한다(`useSignedIn` 과 같다).
 */
export function useSessionToken(): string | null {
  const [token, setToken] = useState(() => loadToken());
  useEffect(() => {
    const on = () => setToken(loadToken());
    window.addEventListener(SESSION_CHANGED_EVENT, on);
    return () => window.removeEventListener(SESSION_CHANGED_EVENT, on);
  }, []);
  return token;
}
