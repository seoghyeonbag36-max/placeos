import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
  build: {
    // 폴더 이름은 압축을 켠 날(2026-12-26) 한 번 바꿨다. assets/* 는 1년 immutable 이라(apps/backend/app/main.py FrontendFiles), 이름이 그대로인 파일은
    // 앞단 캐시와 브라우저가 **누르지 않은 옛 사본**을 계속 내보낸다 — 압축을 켜도 받는 양이 줄지 않는다. `assets/` 로 시작해야 캐시 규칙이 맞는다.
    assetsDir: "assets/z",
  },
  server: {
    port: 5173,
    // 프록시 대상은 환경변수로 바꿀 수 있다 — 백엔드를 다른 포트로 띄운 채
    // 렌더 검증(scripts/render_validate.py)을 돌릴 때 쓴다. 미설정이면 종전 그대로.
    proxy: {
      // SPACEOS_API_TARGET 은 2026-09-12 PlaceOS 개명 전 이름 — 폴백으로 남긴다
      "/api": process.env.PLACEOS_API_TARGET ?? process.env.SPACEOS_API_TARGET ?? "http://localhost:8000",
    },
  },
});
