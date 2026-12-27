import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { SITE_SCOPE_KEY } from "@/lib/siteScope";
import { canonicalRedirect } from "@/lib/canonicalHost";
// 전역 리셋·토큰. MapShell 에서만 임포트하던 탓에 실제 화면에는 로드되지 않아
// body 기본 여백이 남아 있었다(2026-07-24 스크롤바 2개 증상).
import "@/styles/tokens.css";
import "@/styles/refTheme.css";

// 정식 주소(placeos.co.kr)가 아니면(Firebase 기본 주소 · 옛 사이트 · www) 그리기 전에 옮긴다 — 정식 주소 밖에서는
// 지도 인증이 실패할 수 있다(lib/canonicalHost · 2026-11-01). replace 라 뒤로가기에 옛 주소가 남지 않는다.
const moveTo = canonicalRedirect(window.location);
if (moveTo) {
  window.location.replace(moveTo);
} else {
  if (SITE_SCOPE_KEY === "gwangju") document.title = "PlaceOS 광주광역시 - 창업자와 건물주를 잇는 부동산 앱";
  ReactDOM.createRoot(document.getElementById("root")!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
