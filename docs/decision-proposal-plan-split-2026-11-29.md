# Proposal 신설 · 그전 Proposal → Plan (2026-11-29)

> 사용자(같은 날 차례로):
> 1. 「기존 proposal을 plan으로 변경하고 page랑 plan 사이 proposal을 새로 추가해 입점 희망서 작성 칸 누르면 PlaceOS에서 입력한 정보들이 자동으로 기입되도록 설정한 것을 html 파일로 예시 들것」
> 2. 「이 자리 건물주에게 보내기가 아닌 입점희망서 PDF 파일 작성 클릭하면 다 채워진 입점희망서 양식을 PDF 파일로 만들고 미리보기 후 컴퓨터 저장 가능하게 끔 설정」
> 3. (사용자가 한/글에서 다듬은 최소 양식을 올리며) 「이 파일대로 html 파일 수정」 · 「html 파일 지도 삭제」
> 4. **「방금 만든 html 파일대로 PlaceOS 홈페이지에 배포해줘」** ← 이 문서의 결정

## 무엇이 바뀌었나

| | 이전(11-26) | 지금(11-29) |
|---|---|---|
| 레일 | Platform · Page · **Proposal**(입점 계산 · 키 `posting`) | Platform · Page · **Proposal**(새 화면) · **Plan**(그전 Proposal — 이름만) |
| 새 Proposal(`pages/ProposalConsole`) | — | 「입점 희망서 작성」 · 「매칭 · 계약 현황」 두 쪽 |
| Plan(`pages/PostingConsole`) | 매칭 · 계약 현황 → 시뮬레이션 결과 → … → 비용 비교 및 결정 → 입점 희망서 제출 | 시뮬레이션 결과 → 상권 맞춤 인테리어 → 주변 업종 지도 → 찾아오는 길 → 위험 확인 → 메뉴 설정 → 비용 비교 및 결정(끝에 버튼 없음 — 아래 「같은 날 뒤」) |
| 「입점 희망서 제출」(PlaceOS 안에서 건물주 확인 매물에 보내기 · `BriefSubmit`) | Plan 마지막 쪽 | **화면에서 내림**(사용자 2번 — 「보내기가 아닌 PDF 작성」) · 코드 · 테스트는 남김 |
| 상권 소개 주 버튼 | 「이 상권 세 단계로 따져 보기」 · 위 「Platform → Page → Proposal」 | 「이 상권 네 단계로 따져 보기」 · 위 「Platform → Page → Proposal → Plan」 |
| 랜딩 `#how` | 세 질문 | 네 질문(Proposal = 입점 희망서 · Plan = 계산) |
| 홈 지도 미리보기 칩 | 상권 · 빈 자리 · 입점 희망 | 상권 · 빈 자리 · 입점 희망(Proposal) · 계획(Plan) |

- **트랙 키 `posting` 은 그대로**다 — 옛 주소 `#/explore?track=posting` · 저장한 계산 · 초안(`PostingDraft`)이 그대로 계산 화면(Plan)을 연다. 새 키는 `proposal`(`flow/route.ts` `EXPLORE_TRACKS`).
- 초안이 옮긴 쪽(`match` · `submit`)을 열고 있었으면 Plan 첫 화면(「시뮬레이션 결과」)으로 연다(`RETIRED_PAGES`).
- 트랙 색: Proposal 은 화면이 빠진 Program 의 자두색(#7E2F53)을 물려받았다 — 세 토큰 파일(`styles/tokens.css` · `design/tokens/colors.ts` · `design/tokens/tokens.json`). `--track-program` 은 HourlyComparison · InteriorPlanner 가 아직 읽어 남겼다.
- Page 하단 「이 자리 비용 확인」 · 「입점 검토」는 종전처럼 계산(Plan)으로 간다. 넘긴 자리(건물 · 층)는 Proposal 도 같이 쓴다. Page 에서 그 뒤 다른 건물을 고르고 레일로 Proposal 을 열면 그 건물(층은 모름)을 쓴다.

## 「입점 희망서 작성」 — 무엇을 어디서 채우나

양식은 사용자가 한/글에서 다듬은 최소 양식(①~⑥ · 「확인해 주세요」 네 줄 · 작성일 · 작성자)이다(`lib/briefPdf.ts` 가 화면과 PDF 의 선택지 문구 단일 출처).
「입점 희망서 작성 — PlaceOS 에 입력한 정보로 채우기」는 **빈칸만** 채우고 칸마다 출처 칩을 붙인다. 이미 적은 칸은 건드리지 않고, 고친 칸은 「직접 고침」, 「채운 값 되돌리기」는 고치지 않은 칸만 지운다.

| 출처 | 칸 |
|---|---|
| 흐름 답변(창업자가 적은 것 · `placeos.flow.v1`) | 업종 · 보증금 · 월세(월세 상한, 없으면 적은 월세) · 관리비 · 계약 주체(처음 창업 → 예비 창업자 · 옮기기/바꾸기 → 개인사업자) |
| Page · 고른 자리 | 건물 이름 · 층(`vfu-` 층 매물 id · 흐름의 자리 이름) — 흐름의 자리는 지금 고른 건물과 같을 때만 |
| Page · 건물주가 적은 값(그 건물의 소유자 확인 매물 · **같은 층만**) | 주소 · 호실 · 전용 면적 · 관리비(흐름 답이 없을 때) |
| Plan · 메뉴 설정(이 탭의 sessionStorage `placeos.planSummary.v1` · 서버로 안 보냄) | 주로 파는 것(메뉴 이름 넷까지) · 운영 형태 · 나만 보는 칸(객단가 · 원가율 · 기타 월 고정비 · 월 영업일) |
| 계정 | 이메일 — 「계정 이메일 넣기」를 켤 때만 연락처에 |

**넣지 않는 것(L16 — PlaceOS 는 조건을 대신 쓰거나 권하지 않는다)**: Plan 이 계산한 하루 필요 판매량 · 업종 평균 식재료비 비율은 「자동으로 넣지 않는 값 — 참고만」에만 보인다. 하루 필요 판매량에는 **Plan 이 그 값을 계산한 자리 이름**(「○○빌딩 1F 조건」)을 같이 적는다 — Plan 에서 마지막으로 계산한 자리가 희망서의 자리와 다를 수 있어서다(로컬 실화면에서 확인). 매물에 건물주가 적은 보증금 · 월세 · 설비도 참고 줄에만 보이고 내 희망 금액 칸에 넣지 않는다. 신고·허가 칸은 채울 출처가 없어 직접 적는다.

## 「입점 희망서 PDF 파일 작성」

- 필수 10칸(건물 · 층 · 보증금 · 월세 · 계약 기간 · 입주 희망 연 · 월 · 업종 · 계약 주체 · 계약 방법)이 차야 누를 수 있다.
- 브라우저 안에서 만든다 — 쪽마다 캔버스에 양식을 그려 JPEG 로 바꾸고 PDF 1.4(DCTDecode)에 한 쪽씩 담는다. 라이브러리 · 서버 호출 없음. ⚠ 쪽이 그림이라 PDF 안 글자는 고를 수 없다(글꼴을 넣은 PDF 는 후속 과제).
- PDF 에는 **건물주가 볼 칸만** 들어간다 — 출처 칩 · 나만 보는 칸 · 참고 값은 빠진다. 비운 칸은 손으로 쓸 밑줄, 고른 선택지 ■ · 안 고른 것 □.
- 미리보기(쪽 그림 · 파일 이름 · 쪽수 · 크기) → 「새 탭에서 PDF 열기」 · 「컴퓨터에 저장 (PDF)」. Chrome · Edge 는 저장 창(`showSaveFilePicker`)으로 폴더를 고르고, 그 밖은 내려받기 폴더. 저장 창을 닫으면 저장했다고 말하지 않는다.
- 파일 이름 `입점희망서_{건물}_{층}층_{호}호_{YYYYMMDD}.pdf`.
- **PlaceOS 가 건물주에게 대신 보내지 않는다** — 창업자가 메일 · 인쇄로 직접 건넨다. 수수료 없음 · 「확인해 주세요」 넷째 줄이 직거래 고지문(`DIRECT_NOTICE`)과 같다.

## 지킨 규칙

- **PPPP 화면 보존(2026-10-21)** — 그전 세 화면(PlatformConsole · MapShell · PostingConsole)은 하나도 빠지지 않았다. 계산 화면은 레일 이름만 Proposal → Plan 이고, 입점 희망서 화면(ProposalConsole)을 **더했다**. 레일 · 진입로(허브 탭 「지도」 · 「지도에서 자세히」 · 빈 자리 목록 「지도」는 늘 `#/explore` · 상권 소개 주 버튼은 늘 그 상권 Platform) · 랜딩 질문은 접지 않는다. 사용자 명시 지시에 따라 루트 CLAUDE.md 「PPPP 화면 보존 규칙」 · 가드(`ppppScreens.test.tsx`) · 실화면 검사(`scripts/pppp_screens_check.py`) · 이 문서를 **같은 PR** 에서 고쳤다.
- **지도는 남겼다** — 예시 HTML 에서는 사용자 지시(「html 파일 지도 삭제」)로 지도를 뺐지만, 그 지시는 예시 파일에 대한 것이었고 실제 앱에서 지도 탐색(`#/explore`)의 지도를 빼면 보존 규칙의 「제외」(진입로 · 화면)에 걸린다. Proposal 화면도 다른 트랙처럼 지도 위 패널(`TrackMapFrame`)로 뜬다.
- **직거래(L11~L18)** — 위 「넣지 않는 것」 · 대신 보내지 않음 · 수수료 없음 · 「중개」는 부정문으로만 · 권리금 칸 없음 · 신용 점수 없음. 받는 개인정보는 늘지 않았다(PDF 는 이 브라우저에서 만들고 서버로 가지 않는다 · Plan 요약은 이 탭에만).
- **화면 안의 기능 축소** — Plan 마지막 쪽 「입점 희망서 제출」(PlaceOS 안에서 보내기)을 내린 것은 사용자 2번 지시다. `BriefSubmit` 코드 · 테스트는 남겼다(되살리거나 지우는 것은 사용자 결정). PlaceOS 안의 희망서(`#/brief` · 희망 상권 건물주가 봄)와 문의 · 방문 · 조건 제안(매물 상세 · `#/inbox`)은 그대로이고, Proposal 머리의 「PlaceOS 에 입점 희망서 올리기」 · 「매칭 · 계약 현황」이 그리로 잇는다.

## 11-30 뒤 — 「지도는 남겼다」를 뒤집음

> 사용자 「6-1 승인」: Proposal · Plan 은 지도 오버레이 없이 한 페이지씩. 위 「지킨 규칙」의 「지도는 남겼다」 단락은 **더 이상 맞지 않다** — 지도는 Platform · Page 에서만 켜고 Proposal · Plan 은 지도 없는 전체 화면이다
> → docs/decision-step-pages-proposal-plan-2026-11-30.md
>
> ⚠ 2026-12-25 — Proposal 은 왼쪽 양식 + 오른쪽 무대이고, 무대의 지도는 다시 Platform · Page 와 같은 지도다 → docs/decision-proposal-map-2026-12-25.md

## 같은 날 뒤 — Plan 끝의 Proposal 버튼 삭제

> 사용자(배포 화면을 보고): 「plan 마지막에 이 자리로 입점 희망서 쓰기(Proposal) 삭제」

- Plan 「비용 비교 및 결정」 끝의 「이 자리로 입점 희망서 쓰기(Proposal) →」 버튼과 그 배선(`PostingConsole` 의 `onOpenProposal`)을 뺐다.
  입점 희망서는 레일 「Proposal」 · 단계 머리 「3 Proposal」로 연다 — Page 에서 넘긴 자리(건물 · 층)는 그대로 이어진다.
- 화면 **안의** 버튼 하나를 사용자가 그 턴에 명시해 줄인 것이라 PPPP 화면 보존 규칙의 「제외」가 아니다(레일 · 진입로 · 랜딩 질문 · 네 화면 그대로).
- 가드: `pages/PostingConsole.guided.test.tsx` 「끝에는 희망서로 넘기는 버튼이 없다」.

## 정하지 않은 것

- 글꼴을 넣은(글자를 고를 수 있는) PDF — 서버 생성 또는 글꼴 부분 집합 내장.
- 영업 시작 시각 · 신고 · 허가 칸의 출처(흐름 · Plan 에서 묻지 않는다).
- 「입점 희망서 제출」(`BriefSubmit`)을 Proposal 에 되살릴지 · 코드를 지울지.

## 가드

`ppppScreens.test.tsx`(네 트랙 · 네 구현 모듈 · 진입로 · 랜딩 네 질문) · `pages/ProposalConsole.test.tsx` · `components/proposal/BriefForm.test.tsx` ·
`lib/briefPdf.test.ts` · `lib/planSummary.test.ts` · `pages/PostingConsole.guided.test.tsx`(Plan 쪽 순서 · 끝에 희망서 버튼 없음) · 실화면 `scripts/pppp_screens_check.py`.
