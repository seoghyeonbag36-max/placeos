# PlaceOS 개발 문서

Claude Code(CLI) 기반 PlaceOS 개발 가이드. PPPP 프레임워크 4기능별로 "무엇을 설치하고 어떤 코드를 작성하는지" 정리한다.

## 문서 목록

| 문서 | 내용 |
|------|------|
| [00-claude-code-setup.md](00-claude-code-setup.md) | Claude Code 설치·인증·프로젝트 연결·공통 워크플로우 |
| [01-app-design-handoff.md](01-app-design-handoff.md) | **외부 작업자 핸드오프** — 파일 이전 + Claude Code 설치 + 디자인/프론트엔드 작업 |
| [feature-platform.md](feature-platform.md) | **Platform** — 상권 AI 추천 엔진 (LSTM 공실 예측 + GNN 업종 추천) |
| [feature-page.md](feature-page.md) | **Page** — 공실 히트맵 + 층별 매물 목록 + 네이버 거리뷰 |
| [feature-posting.md](feature-posting.md) | **Posting** — 입점 솔루션 (전략별 비용-효용·ROI 분석) |
| [feature-program.md](feature-program.md) | **Program** — 예비창업자·검증하려는 기창업자의 팝업/가오픈/MVP 검증 program 생성 (2026-09-17 대상 재정의 §0-V) |
| [placeos-vibe-build-sequence.md](placeos-vibe-build-sequence.md) | **빌드 순서 + 현재 위치** — Phase 0~6 의존 순서, 막힌 것의 종류 구분 |
| [deploy-cloud-run.md](deploy-cloud-run.md) | **배포(현행)** — main 푸시 → GitHub Actions → Cloud Run. 빌드 시점 가드·수동 배포·무료 한도 |
| [api-keys-and-specs.md](api-keys-and-specs.md) · [api-key-checklist.md](api-key-checklist.md) | 인증키 5종과 응답 필드 스펙 |
| [poc-building-vacancy.md](poc-building-vacancy.md) | 건물 단위 공실 PoC 설계 (D1 스키마) |
| [decision-infra-layer-2026-08-25.md](decision-infra-layer-2026-08-25.md) | **결정·구현 기록** — PPPP 게이트가 세지 않는 층(DB·인증·과금·오케스트레이션) |
| [decision-owner-direct-matching-2026-11-18.md](decision-owner-direct-matching-2026-11-18.md) | **결정·구현 기록** — 건물주 직거래 연결 층(확인 매물·문의·방문 예약). 성사·중개 수수료 없이 정액 광고·구독 + 정보 판매. 법적 불변식 L1~L10 |
| [decision-founder-brief-2026-11-21.md](decision-founder-brief-2026-11-21.md) | **결정·구현 기록** — 입점 희망서(3단계 공개 · 신용 점수 없음) · 건물주 제안 · 조건 제안서·팝업 신청 · 계약 진행 방법(직접/제휴 중개사 정액) · 1층 밖 쏠림 계측. 불변식 L11~L16 · Program 재정의는 다음 PR |
| [decision-proposal-plan-split-2026-11-29.md](decision-proposal-plan-split-2026-11-29.md) | **결정·구현 기록** — 레일 넷: Proposal(새 화면 · 입점 희망서를 PlaceOS 에 입력한 값으로 빈칸만 채워 PDF 로 저장 · 매칭 · 계약 현황) · Plan(그전 Proposal = 계산 화면 · 키 `posting`). 계산 값은 참고만(L16) · 대신 보내지 않음 |
| [decision-plan-hidden-2026-12-01.md](decision-plan-hidden-2026-12-01.md) | **결정·구현 기록** — Plan(계약 이후 계산 화면 · 건물주 Plan 탭)을 데이터는 두고 화면에서만 숨김 · 설정 `lib/screenFlags.PLAN_ON_SCREEN` · 레일 셋 · 옛 주소는 Page 로 |
| [finding-collective-vacancy-interior-2026-11-30.md](finding-collective-vacancy-interior-2026-11-30.md) | **실측 · 검증** — 서울 집합상가 공실 · 실내 구성을 정확히 아는 방식 29개 평가. 공공 조합만으론 호실 정답 불가 → 세 층(추정 · 확인 · 검증) · 평면도 발급 경로(계약 전 건물주 · 계약 뒤 임차인) · R-ONE 집합상가 계열 미수집 정정 |
| [prep-sgis-application.md](prep-sgis-application.md) | SGIS 집계구 경계 취득 기록 (막힘 5 해소 · 재신청 절차 보존) |

### 계획 (plan-*) — 무엇을 어떤 순서로 할 것인가

| 문서 | 내용 |
|------|------|
| [plan-mvp-3hubs-2026-09.md](plan-mvp-3hubs-2026-09.md) | **9월 미션** — 연남동·신촌·홍대 3거점 MVP → 66거점 화면 루프 엔지니어링. 데이터는 이미 9/9 라 미션은 화면 과제다 |
| [ux-persona-journey-2026-09-07.md](ux-persona-journey-2026-09-07.md) | **페르소나 3명 여정 지도** — PPPP 4화면에서 소상공인·프랜차이즈·지자체가 어디서 걸리나. 기준 시나리오의 검증 가능판은 `design/planning/01-scenario-m1-yeonnam.md` |
| [plan-design-upgrade-2026-09.md](plan-design-upgrade-2026-09.md) | **디자인 고도화** — 2026-09-06 디자이너 피드백을 코드 작업으로 번역. 기획안→PRD→디자인재료→앱 개편(D0~D6). 랜딩만 Lovable, 앱은 이식 |
| [prd-landing.md](prd-landing.md) | **랜딩 PRD (D2 산출물)** — Lovable 에 그대로 넣는 입력본. 섹션 S0~S11 순서·카피 초안·이미지 슬롯·CTA·모바일 접힘 규칙. 독자는 투자자 하나로 고정(부록 C 로 교체) |
| [plan-gyeonggi-expansion-2026-08-29.md](plan-gyeonggi-expansion-2026-08-29.md) | 경기(고양·파주) 확장 계획 — 서빙 보류 상태 |

### 실측 기록 (finding-*) — 판단의 근거가 남은 곳

| 문서 | 무엇을 결론지었나 |
|------|------|
| [finding-sequence-and-accuracy-2026-08-17.md](finding-sequence-and-accuracy-2026-08-17.md) | 작업 순서·정확도 목표 재설정, Top-1 게이트 폐기와 off-prior 게이트 신설 |
| [finding-anchor-population.md](finding-anchor-population.md) | R-ONE 앵커 대조 — 격차를 어떻게 읽나 |
| [finding-expos-quota-2026-08-09.md](finding-expos-quota-2026-08-09.md) | 건축HUB 전유부 쿼터가 확장 속도를 정한 기록 (해소 08-17) |
| [finding-foot-traffic-resolution.md](finding-foot-traffic-resolution.md) | 유동인구 해상도 — ~~`foot` 만 집계구를 기다린다~~ → **해소 08-25**. 본문 결론 둘이 반증돼 문서 앞에 정정 배너가 붙어 있다 |
| [finding-posting-unit-area-sources-2026-08-29.md](finding-posting-unit-area-sources-2026-08-29.md) | Posting 호실 면적 공식 소스 재탐색 — 기존 54거점 528 거점-유닛에 승격 가능한 공개 후보 0건, 0.5 가중 유지 |
| [finding-platform13-batch-structure-2026-08-30.md](finding-platform13-batch-structure-2026-08-30.md) | 경기 Platform 을 막던 것은 배치 이름이 아니라 **세 곳에 흩어진 거점 목록**이었다 |
| [finding-goyang-paju-hubs-2026-08-30.md](finding-goyang-paju-hubs-2026-08-30.md) | 고양·파주 상권 판정 — 경기 거점의 정본. 라페스타·웨스턴돔은 **예외 서빙** |
| [finding-goyang-paju-candidates-2026-08-30.md](finding-goyang-paju-candidates-2026-08-30.md) | 고양·파주 추가 거점 후보 프로브 → 13곳 등록. **등록은 노출이 아니다** |
| [finding-ilsan-verdict-2026-08-30.md](finding-ilsan-verdict-2026-08-30.md) | 라페스타 기각 → **같은 날 폐기**. 정본은 위 `goyang-paju-hubs` |
| [finding-gyeonggi-aggregate-buildings-2026-08-30.md](finding-gyeonggi-aggregate-buildings-2026-08-30.md) | 경기 계획상가 실측 — 서울 규칙 유지, 화정만 근거가 얇다고 화면이 밝힌다 |
| [finding-gyeonggi-licensing-source-2026-08-30.md](finding-gyeonggi-licensing-source-2026-08-30.md) | 경기 인허가는 경기데이터드림 `GENRESTRT` — 키·응답 검증 완료, 좌표계 함정 하나 |
| [finding-hub-caveat-axes-2026-09-02.md](finding-hub-caveat-axes-2026-09-02.md) | 계획상가 거점을 가르는 **두 축이 어긋난다** — 판정 축이 프록시였음이 실측으로 드러났다 |
| [finding-map-provider-google-2026-09-15.md](finding-map-provider-google-2026-09-15.md) | 지도 공급자 재검증(네이버·카카오 → 구글) — **전환하지 않는다**. 부산물로 드러난 **카카오 로컬 영구저장 약관 저촉**은 저장층을 상가정보로 옮겨 해소(§7-2) |
| [finding-sbiz365-mcp-2026-09-15.md](finding-sbiz365-mcp-2026-09-15.md) | 소상공인365·창업 API·MCP 연동 판정 — **소상공인365 는 붙이지 않는다**(행정동 입도 · 이미 보유 · Iframe 이라 Bronze 불가). MCP 는 **서버 방향으로만**. 재평가 트리거는 전화 한 통 하나(§3-B) |
| [finding-project-review-4roles-2026-10-06.md](finding-project-review-4roles-2026-10-06.md) | 저장소 4역할 점검(기획·개발·테스트·리뷰보안, 읽기 전용) — 먼저 할 일은 **보안 1순위(비공개 사본) · 공개 저장소 위생 · 배포를 CI 전체에 묶기**. compose 로컬 스택 기동 불가, 바꾸기 사용자 업종 기본값 역전, Ruflo 데몬 metrics 불신 |
| [finding-page-oct-refresh-2026-10-10.md](finding-page-oct-refresh-2026-10-10.md) | 10월 상가정보·인허가 변환 + 대장 2,918동 + 학원(NEIS) 층 근거로 Page 81거점 재빌드 — 정렬 격차 중앙 **+9.6 → +7.6%p**. 개선은 학원 층 몫이고 점포 갱신만으로는 나아지지 않았다(과대추정 원인은 분자 결손). 후속(10-11): 인허가 27종 재수집 · 같은 업소 판정 보강 · Platform·GNN 10월 점포 재학습(`실력` +3.63%p) · 현장 라벨 458층 표본·채점기 |

## 진행률은 문서에서 읽지 않는다

```bash
python scripts/pppp_status.py
```

산출물을 세어 트랙별 진행률과 게이트를 찍는다. 문서의 거점 수·정확도는 **적은 날의
값**이라 낡는다(이 저장소에서 실제로 두 번 낡았다 — Tier1 을 13, 그 다음 22 로 적고
있었다). 위 스크립트가 `[자동]` 으로 표시하는 값이 단일 기준이고, `[선언]` 은 근거
경로를 확인한 뒤 인용한다.

`[선언]` 게이트는 줄이는 것이 목표다 — 2026-08-19 에 Platform off-prior 게이트가
학습 체크포인트에서 직접 읽히면서 `[선언]` 9 → 8 이 됐다.

⚠ **그리고 스크립트가 세지 않는 것이 둘 있다.** 진행률 100% 를 "끝났다"로 읽지 않으려면
같이 봐야 한다.

1. **인프라 층** — DB·인증·과금·오케스트레이션 전체는 PPPP 트랙 게이트에 **아예 없다**.
   → [decision-infra-layer-2026-08-25.md](decision-infra-layer-2026-08-25.md)
2. **KPI③ 고객 검증(PMF)** — 창업자 파일럿 5~10곳을 재는 게이트가 **0개**였다(2026-08-27 당시
   이름은 「KPI② · B2B 파일럿 5~10건」 — 09-16 번호 재정의와 09-13 주요 고객 재정의로 바뀌었다).
   즉 PPPP 진행률은 KPI 절반(기술 완성도)만 말한다.
   → **2026-08-27 착수**: `pppp_status.py` 가 이제 KPI③ 블록을 따로 찍는다(트랙 평균에는
   섞지 않는다 — 섞으면 사각지대가 묻힌다). 계측은 배선됐고 실제 파일럿 수는
   `GET /api/v1/admin/pilot-w4` 의 W4 활성으로 센다(`/admin/usage` 의 `active_orgs` 는 30일 생존 창 — 2026-10-19).
   ⚠ **"계측 배선 6/6" 은 "파일럿 6건"이 아니다** — 잴 준비가 됐다는 뜻이다.
   (배선 항목: 기록기 · 라우터 · 생존 창 · 판정 창구 · 피드백 제출 제외(10-19) · 계정 DB 마이그레이션 가드
   (2026-08-28 Neon Postgres 연결과 함께).) 같은 블록 앞에 KPI① 빈 층 판정(사전등록 · 라벨 대기)도 따로 찍힌다
   → [finding-kpi-identity-alignment-2026-10-19.md](finding-kpi-identity-alignment-2026-10-19.md)
   → [decision-infra-layer-2026-08-25.md](decision-infra-layer-2026-08-25.md) §8

2026-08-29에는 Program 상용 입력 온보딩의 조직 인증·명시 동의·원문 비저장 계약까지
배선됐다(2026-09-17 Program 대상 재정의로 삭제 — 받을 점주 원문이 없다). 이것도 **파일럿 고객이 생겼다는 뜻은 아니었다**. 기술 계약 통과와 KPI③의
파일럿 실측(W4)을 분리해 읽는다.

**선언이 낡는 것이 이 저장소의 주된 실패 양식이다.** 2026-08-25 에 Platform 게이트가
"막힘 5 의 선행은 SGIS 자료신청" 이라고 적고 있는 동안 그 자료는 **같은 날 이미 받아
써서** Posting `foot` 을 승격시킨 뒤였다. 선언을 인용하기 전에 **근거 경로를 연다.**

## 권장 진행 순서

1. **00 설치/설정** → git init + Claude Code 로그인 + 슬래시 커맨드 확인
2. **데이터 기반 마련** — `data/`의 Bronze→Silver→Gold 파이프라인 (거점: 신사동 가로수길에서 시작해 현재 **서울 66거점 전부 Tier1**)
3. **Platform** — AI 모델이 다른 기능의 입력이 되므로 우선 구축
4. **Page** — 모델 결과를 히트맵·층별 매물 목록·거리뷰로 시각화
5. **Posting / Program** — 분석 결과를 입점 솔루션·마케팅으로 확장

## 공통 원칙 (CLAUDE.md 발췌)

- 응답·주석·문서는 한국어, 기술 용어 영문 병기
- 데이터 기반·추측 최소화 — 더미값은 `TODO`로 실연동 지점 명시
- 성능 목표: **AI 는 '정확도 70%+' 를 2026-09-16 에 폐기**하고 베이스라인 대비 실력으로 간다 (무정보 규칙이 그 선을 이미 넘었다 → [finding-kpi-leak-2026-09-16.md](finding-kpi-leak-2026-09-16.md)). 지도·건물 상세 로딩 <3초 · API p95 <200ms 는 2026-09-16 에 계측기를 세웠다(`GET /api/v1/admin/latency`) — 표본이 적으면 계측기가 스스로 판정을 보류한다. 배선 ≠ 달성이다
- 비밀값은 `.env`(`.gitignore` 보호)에만 — 커밋 금지
