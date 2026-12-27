/**
 * 단계가 열린 횟수 — 하루 합계만 센다(2026-12-26 · docs/decision-service-report-order-2026-12-26.md 추가 5).
 *
 * 보내는 것은 **단계 이름 하나**다. 상권 · 건물 · 답 · 계정 · 기기는 싣지 않는다(서버도 이름 말고는 받지 않는다).
 * 로그인했어도 토큰을 붙이지 않는다. 막히거나 서버가 꺼져 있어도 화면은 그대로다.
 *
 * ⚠ 이름은 서버 `services/step_counts.STEPS` 와 순서까지 같아야 한다 — 백엔드 tests/test_step_counts.py 가 이 파일을 읽어 대조한다.
 */
import { sendStepCount } from "@/lib/api";

/** 이름 → 관리자 표에 적는 말 */
export const STEP_LABEL = {
  "q-start": "분야",
  "q-customer": "손님",
  "q-hours": "영업 시간",
  "q-product": "파는 것",
  "q-price": "가격대",
  "q-district-types": "상권 종류",
  "q-spot": "찾는 자리",
  "q-matched": "맞춤 상권",
  "platform-pick": "1 상권 고르기",
  "platform-identity": "2 어떤 곳인지",
  "platform-audience": "3 누가 언제 오는지",
  "platform-voice": "4 밖에서 부르는 말",
  "platform-sites": "5 어울리는 업종",
  "platform-done": "6 빈 자리로",
  "page-list": "1 건물 목록",
  "page-floors": "2 빈 층",
  "page-fit": "3 업종이 되는지",
  "page-access": "4 오는 길 · 주변",
  "page-look": "5 눈으로 확인",
  "page-compare": "6 후보 비교",
  "page-done": "7 이 자리로 정하기",
  "proposal-place": "1 자리",
  "proposal-shop": "2 가게",
  "proposal-price": "3 임대 조건",
  "proposal-term": "4 기간 · 입주",
  "proposal-run": "5 운영",
  "proposal-work": "6 공사",
  "proposal-party": "7 계약할 사람",
  "proposal-etc": "8 더 하고 싶은 말",
  "proposal-review": "9 확인",
  "proposal-preview": "10 저장",
  "proposal-send": "11 전하기",
  "proposal-match": "12 매칭 현황",
  "start-picked": "분야를 골랐다",
  "start-result": "「맞는 상권 먼저 보기」를 눌렀다",
  "matched-next": "맞춤 상권에서 지도로 갔다",
  "matched-next-many": "그중 2곳 이상 고르고 갔다",
  "platform-change": "Platform 1단계에서 상권을 바꿨다",
  "page-fit-next": "Page 3단계에서 다음으로 갔다",
  "page-fit-back": "Page 3단계에서 목록으로 돌아갔다",
  "need-filled": "하루 판매량 네 칸을 다 채웠다",
  "need-kept": "계산한 뒤 후보로 저장하거나 희망서로 갔다",
  "sheet-open": "건네는 한 장을 열었다",
  "sheet-print": "건네는 한 장을 뽑았다",
  "contract-open": "계약 전 확인을 열었다",
  "contract-check": "계약 전 확인에서 하나를 표시했다",
  "link-in": "답이 담긴 링크로 들어왔다",
  "link-change": "링크로 들어온 뒤 답을 바꿨다",
  "owner-home": "건물주 첫 화면(로그인 전)을 열었다",
  "owner-login": "거기서 로그인을 눌렀다",
  "owner-sheet": "건네받은 한 장의 QR로 들어왔다",
} as const;

export type StepName = keyof typeof STEP_LABEL;

/** 한 번 센다. 목록에 없는 이름(Plan · 건물주 등록 단계 등)은 보내지 않는다 */
export function countStep(name: StepName | (string & {})): void {
  if (name in STEP_LABEL) sendStepCount(name);
}
