/**
 * 이 빌드가 안드로이드 앱인가(2026-12-27 · docs/superpowers/specs/2026-12-27-android-app-design.md).
 *
 * 실행 중에 알아내지 않고 **빌드할 때** 정한다(`npm run build:app` = `--mode android`). 웹 빌드에서는 거짓으로 굳어
 * 앱 전용 코드가 번들에서 빠진다.
 */
import { CANONICAL_ORIGIN } from "@/lib/canonicalHost";

export const IS_APP = import.meta.env.MODE === "android";

/** 서버 주소 앞부분. 웹은 같은 출처라 빈 글자(상대경로), 앱은 화면이 휴대폰 안에서 나오므로 정식 주소다 */
export const API_ORIGIN = IS_APP ? CANONICAL_ORIGIN : "";
