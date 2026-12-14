/**
 * 랜딩이 말하는 숫자 — 한 곳에만 둔다 (2026-10-08).
 *
 * 거점 수는 이 저장소에서 문서마다 세 번 낡았다(CLAUDE.md 「거점」 행). 랜딩은 방문자가 가장 먼저 읽는
 * 자리라, 낡은 숫자가 거기 남으면 그날부터 거짓 광고가 된다. 그래서 숫자를 컴포넌트 문장 안에 흩뿌리지 않고
 * 여기 두고, `apps/backend/tests/test_landing_facts.py` 가 서빙 거점 수(`data.config.page_hubs.ACTIVE_HUBS` 중
 * 사이트에 보이는 도시 — `lib/siteScope.SITE_CITIES`)와 이 값이 어긋나면 운다. 거점을 늘리거나 줄였을 때 그 테스트가 알려 주는 대로 이 값만 고친다.
 *
 * 단일 기준은 `python scripts/pppp_status.py` 다. 여기에 **적지 않는** 것 — 정확도·예측 성능·고객 수·가격:
 * 공실 예측(LSTM) 두 축은 아직 확인 대기이고(CLAUDE.md KPI①), 파일럿 실적은 없으며, 요금은 정해지지 않았다.
 */
import { SITE_SCOPE_KEY } from "@/lib/siteScope";

export const LANDING_HUBS = 81;

/** 보이는 지역 — 2026-10-26 고양·파주를 서빙하며 「서울」에서 늘었고, 10-29 「서울·경기」, 10-31 「서울·경기·광주」, 그 뒤 「서울·경기·광주·전주」(158곳)가 됐다.
 *  2026-11-10 사용자 결정으로 사이트는 **서울만** 보인다(`lib/siteScope`) — 서울 밖 데이터는 그대로 있지만 화면에 안 나오니 랜딩도 서울 거점 수만 말한다.
 *  거점 수와 같이 움직인다(`LANDING_HUBS` = 보이는 도시의 서빙 거점 수 — `tests/test_landing_facts.py`) */
export const LANDING_REGION = "서울";

/** 고양·파주 범위(`lib/siteScope` 의 `goyang-paju` · 2026-11-23) — 보이는 도시(고양 · 파주)의 서빙 거점 수. 테스트가 같은 방식으로 대조한다 */
export const LANDING_HUBS_GOYANG_PAJU = 26;
export const LANDING_REGION_GOYANG_PAJU = "고양·파주";

/** 지금 이 탭의 범위가 말하는 지역 이름과 거점 수 — 기본(서울)은 위 두 상수 그대로다 */
export const LANDING_HUBS_GWANGJU = 40;
export const LANDING_REGION_GWANGJU = "광주광역시";

/** 첫 화면 「이 건물의 층」 그림의 값 — 실제 자리 하나(서울 불광 · 5층 건물 3층 · 건물 정보는 가린다).
 *  층은 Gold `bulgwang/vacant_floor_units.json` 의 그 건물(빈 층 확정 1·3·4 · 영업 중 2 · 상가 층 1~4 → 5층은 상가 아님),
 *  월세 줄은 2026-11-28 빈 자리 상세 화면 캡처(그때의 PNG)에 나온 값이다. 월세는 호가가 아닌 추정이라 그림 곁에 늘 그렇게 적는다.
 *  2026-12-14: PNG 를 실제 화면의 부품(FloorStack · StackLegend)으로 바꾸며 숫자가 글자로 들어와 여기에 둔다(Landing.test 숫자 그물). */
export const LANDING_SHOT = {
  floors: 5, here: 3, vacant: [1, 3, 4], occupied: [2], commercial: [1, 2, 3, 4],
  monthlyRentManwon: 262, rentPerPyeongManwon: 5,
} as const;

export function landingFacts(): { region: string; hubs: number } {
  if (SITE_SCOPE_KEY === "gwangju") return { region: LANDING_REGION_GWANGJU, hubs: LANDING_HUBS_GWANGJU };
  return SITE_SCOPE_KEY === "goyang-paju"
    ? { region: LANDING_REGION_GOYANG_PAJU, hubs: LANDING_HUBS_GOYANG_PAJU }
    : { region: LANDING_REGION, hubs: LANDING_HUBS };
}
