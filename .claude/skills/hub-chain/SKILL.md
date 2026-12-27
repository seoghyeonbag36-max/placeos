---
name: hub-chain
description: 거점 하나를 후보 판정 → 등록 → 수집 → Gold → 앵커 대조 → 서빙 등재 → 검증 → 배포까지 한 줄로 미는 선형 체인. 새 거점·새 도시를 실제로 세울 때 이것을 따라 내려간다.
---

# 거점 체인 — 한 거점을 끝까지 민다

여러 skill 을 순서대로 부르는 **파이프라인**이다. 각 단계는 앞 단계의 산출물을 입력으로
받고, **통과 조건을 산출물로 확인한 뒤에만** 다음으로 간다.

상태는 선언이 아니라 파일에서 읽는다:

```bash
python scripts/chain_status.py <slug>          # 9단계 통과 여부 + 근거 + 다음 명령
python scripts/chain_status.py <slug> --next   # 다음 한 수만
python scripts/chain_status.py --all --json    # 기계용
```

호출 인수 = 거점 slug(들). 비어 있으면 무엇을 밀지 먼저 묻는다.

## 체인

| # | 단계 | 부르는 skill | 통과 조건(프로버 단계) |
|---|---|---|---|
| 0 | 후보 판정 | `probe-first` | 건물당 점포 ≤10 · top10 지번 >25%면 주의·대장 확인 · R-ONE 매핑 확인 |
| 1 | 등록 | `hub-onboard` §1 | `등록` ok — page_hubs ↔ cities 정합 |
| 2 | 점포·폴리곤 | `hub-onboard` §2 | `점포` `폴리곤` ok |
| 3 | 대장(쿼터) | `quota` + `autorun` | `대장` ok · `정밀분모` ok |
| 4 | Gold 빌드 | `gold-build` | `Page마스터` = Tier1 · 정밀커버리지 ≥80% |
| 5 | 앵커 대조 | `gold-build` | `앵커` 격차 \|gap\| ≤ 30%p |
| 6 | 서빙 등재 | `page` / `backend-dev` | `서빙등재` ok — API 목록에 뜬다 |
| — | (서빙 보류) | — | `서빙등재` **`[--]`** — 도시가 `measured_pages.SERVED_CITIES` 밖이다. 결손이 아니라 **제품 판단**이니 고칠 코드를 찾지 말 것 |
| 7 | 검증 | `verify` | 정적 3종 + 지도 픽셀 |
| 8 | 배포 | `deploy` | CI 초록 (`vacancy_source: gold` 확인 포함) |

## 단계별 실행

### 0. 후보 판정 — 등록 전에 잰다
판정은 **두 단계**다. 두 지표를 하나로 합치거나, 집중도를 단독 기각 기준으로 쓰지 않는다.

1. 건물당 점포 수(상가정보 ÷ `bdMgtSn` 그룹) **>10이면 계획상가 밀집으로 기각**한다.
2. top10 지번 집중도 **>25%면 주의**로 올리고, 대장을 확인한 뒤 판정한다.

둘이 다른 방향을 가리키는 실측 반례가 있다. 화정은 건물당 점포 **7.7**로 1단계를
통과했지만 대장에서 집합 비중이 **93%**였다. 운정은 집중도 **53.4%**였지만 실제 집합
비중은 **22%**였다. 백석역은 **4.1 / 38.3%**로 두 지표가 서로 반대 방향이다. 따라서
1단계 통과를 일반건축물 보장으로 읽지 않고, 2단계 주의를 기각으로 읽지도 않는다.

초기 프로브에서 일산 라페스타 **37.4**가 1단계에 걸렸고 대조군 가로수길 **4.0**을
같이 쟀다. 이 기각 이력은 유효하다. 사업상 예외 채택할 때는 일반 채택으로 바꾸지 않고
계획상가 밀집 `caveat`를 붙인다.

### 1~2. 등록과 1차 수집
```bash
# page_hubs.py 에 PageHub 한 줄 (+ 새 도시면 app/data/cities.py 에도)
python -m data.collectors.vworld_bldg <slug>
python -m data.collectors.building_vacancy <slug> --no-ledger
```
경기 인허가는 경기데이터드림 `GENRESTRT`를
`data/collectors/gg_licensing.py`로 수집한다.

여기까지는 쿼터가 넉넉하다. 이 시점에서 이미 **지도에 폴리곤이 뜨는 Tier2** 다.

### 3. 대장 — 이 체인의 유일한 실질 병목
```bash
python scripts/quota_preflight.py                      # 쿼터·전원·시도이력
python -m data.collectors.building_vacancy <slug>      # 전유부→표제부
python -m data.collectors.floor_capacity <slug>        # 층별개요
```
하루에 안 끝나면 **여기서 잠시 멈추는 것이 정상이다.** 다음 날 이어 받는다 — 수집기가
받은 것을 건너뛴다. 자리를 비운 채 돌릴 때는 `autorun`(keep_awake · UTF-8 · watch).

### 4~5. Gold 와 앵커
```bash
python -m data.pipelines.build_building_attrs <slug>
python -m data.pipelines.recalc_floor_ouln <slug>
python -m data.pipelines.build_page_master <slug>
python -m data.pipelines.build_vacant_units <slug>
python -m data.pipelines.build_vacant_floor_units <slug>   # 층 단위 매물 — 창업자 흐름 R3 가 읽는다
python -m data.pipelines.build_floor_uses                  # 서울 거점이면 — 위 줄이 만든 빈 층의 대장 용도코드
python -m data.pipelines.build_industry_floor_fit          # 서빙 거점 풀링 관측표 — 거점이 늘면 다시
python -m data.collectors.rone_rent                       # ⚠ 새 거점이면 먼저 — 아래 함정 「앵커 폴백」
python -m data.pipelines.calibrate_vacancy <slug…>
python scripts/chain_status.py <slug>
```
⚠ 2026-10-27: 고양·파주 9거점이 이 목록대로 서고 **층 단위 매물만 빠진 채** 서빙에 올라, 흐름 R3 가 9곳 모두
「빈 층 목록을 만들 자료가 없어요」였다(그때 이 목록에 `build_vacant_floor_units` 가 없었다). 가드:
`tests/test_floor_vacancies.test_every_served_hub_has_floor_inventory`.

### 6. 서빙 등재 — **여기가 이 체인에서 유일하게 되돌리기 어려운 단계다**
`app/data/seoul_pages.DISTRICTS` 에 오르는 순간 화면에 뜬다. Gold 가 서기 전에 올리면
**시드(zones·units)를 지어내야 하고**, 그러면 합성값이 실측처럼 보인다. 4~5 를 통과하기
전에는 올리지 않는다. 새 도시 거점은 `city` 필드가 붙어 있어야 프론트가 가른다.

**서울 밖 거점을 서빙하면 업종 추천 공통 피처판도 다시 학습한다**(거점 원핫 열 수가 바뀌어 `--predict-only` 로는 못 늘린다).
학습 전에 그래프 입력 셋을 **같은 날짜로** 맞춘다 — `build_gold --platform13`(노드) → `build_store_graph_edges --platform13` →
`build_page_building_features`. 2026-10-31 에 노드만 새것이고 엣지·건물 피처가 10-27(90거점)이었다 — 그대로 학습하면 새 거점 노드가
이웃·건물 피처 없이 조용히 약해진다. 학습 명령·판정 → docs/finding-gnn-common-retrain-2026-10-31.md

### 7~8. 검증과 배포
`verify` → `deploy`. 푸시는 백그라운드로(GCM 인증창).

## 2단계(고양·파주) 현재 상태 — 20거점 (2026-08-30)

착수 계획 4곳에서 **20곳**으로 늘었다. Gold가 선 **7곳만 서빙**하고, 나머지 **13곳은
등록만** 되어 있다. 등록은 노출이 아니다. 등록만인 거점의 앵커 격차는 지어내지 않고
`미측정`으로 둔다.

| 상태 | 거점 | city | R-ONE | 앵커 격차(%p) | caveat 종류 |
|---|---|---|---|---:|---|
| 서빙 | `hwajeong` 화정 | goyang | 정확 `경기>고양시청` | -4.42 | 계획상가 밀집 |
| 서빙 | `tanhyeon` 탄현 | goyang | 정확 `경기>탄현역` | -9.51 | 계획상가 밀집 |
| 서빙 | `ilsan` 일산 라페스타 | goyang | 공유 | -5.43 | 계획상가 밀집 |
| 서빙 | `westerndom` 일산 웨스턴돔 | goyang | 공유 | +8.37 | 계획상가 밀집 |
| 서빙 | `geumchon` 금촌 | paju | 정확 `경기>파주시청` | -2.70 | — |
| 서빙 | `unjeong` 운정 | paju | 공유 | -8.27 | — |
| 서빙 | `yadang` 야당 | paju | 공유 | -3.30 | — |
| 등록만 | `bamgasi` 밤가시마을 | goyang | 공유 | 미측정 | — |
| 등록만 | `wondang` 원당역 | goyang | 공유 | 미측정 | — |
| 등록만 | `baekseok` 백석역 | goyang | 공유 | 미측정 | — |
| 등록만 | `daehwa` 대화역 | goyang | 공유 | 미측정 | — |
| 등록만 | `haengsin` 행신역 | goyang | 공유 | 미측정 | — |
| 등록만 | `madu` 마두역 | goyang | 공유 | 미측정 | 계획상가 밀집 |
| 등록만 | `juyeop` 주엽역 | goyang | 공유 | 미측정 | 계획상가 밀집 |
| 등록만 | `kintex` 킨텍스 | goyang | 공유 | 미측정 | 단일시설 |
| 등록만 | `starfield` 스타필드 고양 | goyang | 공유 | 미측정 | 단일시설 |
| 등록만 | `samsong` 삼송역 | goyang | 공유 | 미측정 | 단일시설 |
| 등록만 | `munsan` 문산역 | paju | 공유 | 미측정 | — |
| 등록만 | `mokdong` 운정 목동 | paju | 공유 | 미측정 | 계획상가 밀집 |
| 등록만 | `pajuoutlet` 파주 프리미엄아울렛 | paju | 공유 | 미측정 | 단일시설 |

서빙 7곳의 앵커 격차는 전부 서울 대역 **-10.66~+21.77%p** 안이다. R-ONE은
**정확 3곳 / 공유 17곳**이며, `경기>탄현역`은 카카오 좌표 실측으로 **고양 일산서구**임을
확정했다. `caveat`는 **계획상가 밀집**과 **단일시설**을 한 문구로 뭉치지 않는다.

### 초기 착수 계획과 판정 이력 (2026-08-29)

프로브와 R-ONE 표본으로 처음 정한 순서는 아래 4곳이었다. 현재 상태로 대체됐지만,
왜 멈추고 무엇을 먼저 검증했는지 남기기 위해 보존한다.

| 순서 | 거점 | city | R-ONE | 당시 건물당 점포 | 당시 판단 |
|---|---|---|---|---:|---|
| 1 | `hwajeong` 화정 | goyang | `경기>고양시청` | 8.5 | 표본·비율 둘 다 통과 |
| 2 | `geumchon` 금촌 | paju | `경기>파주시청` | 3.0 | 서울 평균보다 낮다 |
| 3 | `unjeong` 운정 | paju | 파주시청 **공유** | 5.3 | `rone-shared` 표기 필요 |
| 4 | `ilsan` 일산 라페스타 | goyang | 탄현역 공유 | **37.4** | 집합상가 명시 없이는 넣지 않는다 |

화정·금촌을 먼저 완주해 **경기 파이프라인이 서울과 같은 스키마로 서는지 확인**한 뒤
운정으로 가는 계획이었다. 운정부터는 임대 앵커 공유 표기(`rone-shared`)가 코드에 없으면
진행하지 않기로 했다 — 없는 채로 넣으면 공유 사실이 화면에서 사라진다. 라페스타는 §0
판정을 다시 받은 뒤 계획상가 밀집 예외로 서빙했다.

서울 거점 전부(현재 66)를 잇는 "road" 는 도시 필터로 연결한다 — **화면을 복제하지 않는다**(`city-expand` §5).

## 함정 (이 체인을 처음 돌리며 실제로 밟은 것)

- **수집기가 모르는 거점을 조용히 건너뛴다 → 지금은 죽는다.** 2026-08-30 `hwajeong`
  수집이 "미등록 거점 — 건너뜀"을 찍고 **exit 0** 으로 끝나, 체인은 성공으로 읽었다.
  원인은 경기 거점이 `GYEONGGI_HUBS` 라는 별도 dict 에 있는데 수집기가 `HUBS` 만 본 것.
  조회는 `page_hubs.get_hub()`(= `ALL_HUBS`)로 모았고 미등록은 `SystemExit` 이다.
  `apps/backend/tests/test_city_registry.py` 가 되돌림을 막는다.
  → **교훈: 단계 통과는 로그가 아니라 프로버로 확인한다.** exit 0 은 통과가 아니다.
- **인자 없이 도는 전 거점 루프는 서빙 대상 도시(서울)뿐이다 — 현재 66곳.** 경기 거점은 이름을 대고
  부를 때만 잡힌다 — 산출물 없는 거점이 매 실행 실패로 찍히고 거점 수 분모가 흔들리는 것을 막는다.
- **배터리면 2~7배 느리다.** 대장 단계 전에 AC 를 연결한다(프리플라이트가 경고한다).
- **무인 배치가 실패를 「완료」로 적었다(2026-10-28).** 자식 프로세스가 시작조차 못 해도(0xC0000142) 배치는 다음 단계로 넘어가
  `calibration.json` 을 만들었고, 그 파일만 보고 거점을 완료로 쳤다(단대오거리 정밀커버리지 5.5% 인 채로). 지금은 실패하면 그 거점을
  멈추고 `gold/{slug}/chain_failed.json` 을 남긴다 — 프로버도 「체인실패」 줄로 보인다. 시작 실패는 배치가 그 자리에서 다시 부른다.
- **쿼터 소진은 exit 0 이다.** 대장 수집기는 쿼터가 끝나도 받은 데까지 저장하고 정상 종료한다 — 종료코드가 아니라 **대장 잘림**
  (후보 건물 수 대비 행 수)으로 판정한다. 배치는 잘린 대장 위에 Gold 를 세우지 않고, 한 동도 못 받으면 그날은 멈춘다(`quota_day`).
  프로버의 대장 줄도 잘림을 본다(평택역 712/951동 — 종전에는 파일 존재만 봐서 OK 로 보였다).
- **경기 인허가는 배치 앞에서 한 번에 받는다.** `GENRESTRT` 는 시군 필터가 없어 전량 스캔(≈490콜)이다 — 거점마다 부르지 않는다.
  인허가가 Gold 보다 늦게 들어오면 배치가 그 Gold 를 낡은 것으로 보고 다시 세운다. 인허가 없이 세운 경기 공실은 과대다
  (10-28 수원역 +2.4 → −0.5%p · 인계동 +3.6 → −0.3%p).
- **새 거점의 앵커가 폴백 10.0 이었다(2026-10-31).** `calibrate_vacancy` 는 Bronze R-ONE 에 그 거점 행이 없으면 조용히
  10.0 을 쓴다. `rone_rent` 를 새 매핑으로 다시 안 돌려 경기 3차 50 · 광주 13 = 63거점이 그 값으로 「대조 통과」였고,
  공개 중인 경기 13곳의 화면 격차가 틀렸다. 지금은 `calibration.json` 의 `anchor_is_fallback` · 프로버의 앵커 TODO(다음 한 수로
  `rone_rent` 가 나온다) · 서빙의 폴백 앵커 거부(`gold_vacancy.anchor_of`)가 막는다. 같은 Bronze 를 Posting 임대(`build_posting_inputs`)도 읽으니 재수집 뒤 같이 다시 빌드한다
  → docs/decision-gwangju-serve-2026-10-31.md §2·§4
- **서울 밖 거점의 블로그 필터는 질의 접두어를 자기 도시로 본다.** `naver_blog.CITY_WORD` 에 새 도시를 넣지 않으면
  접두어가 「서울」로 떨어지고, 넣어도 `platform_places.DISTRICT_PLACES` 에 거점이 없으면 0건이다(10-30·10-31 두 번 밟았다).

## 규칙

- **신규 거점은 기존 거점과 이격을 먼저 확인한다.** 1.0km 미만이면 반경을 줄이거나
  넣지 않는다 — 또는 **가까운 쪽 귀속**(`PageHub.partition_with`, 2026-10-31 용봉동·전남대)으로 반경을 지키고 겹친
  점포·폴리곤만 중심이 가까운 거점에 담는다(반경을 줄여 상가가 잘리면 이쪽 — 용봉동 207m 때 점포의 18%만 담겼다). 운정역은 기존 `unjeong`과 **414m**라 제외했고, 마두↔웨스턴돔은
  **629m**라 마두 반경을 줄였다. 같은 점포를 두 거점에서 중복 집계하지 않기 위한 규칙이다.
- **대장(3단계)은 한 거점씩.** 건축HUB 쿼터는 키 단위라 동시에 돌리면 서로를 죽인다
  (429 는 키 단위 — 프리플라이트도 "전유부와 층별개요를 동시에 돌리지 말 것"이라 적는다).
  **2단계(점포·폴리곤)는 다르다** — 상가정보·V-World 는 별도 서비스에 쿼터도 넉넉해
  다음 거점 것을 미리 받아 둬도 된다. 2026-08-30 화정 대장이 도는 동안 금촌을 그렇게 받았다.
- **어디까지 왔는지는 기억이 아니라 프로버로 안다.** 여러 거점을 걸쳐 놨다면 더욱.
- **단계를 건너뛰지 않는다.** 특히 5→6. 앵커 대조 없이 등재된 거점은 나중에 값이
  틀렸을 때 화면에서 되돌려야 한다.
- **막히면 그 자리에 기록한다.** 쿼터·표본 부재는 실패가 아니라 대기다 —
  `docs/finding-*.md` 에 남기고 다음 거점으로 간다(그 판단은 `loop-engine`).
