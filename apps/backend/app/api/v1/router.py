"""v1 API 라우터 집계."""
from fastapi import APIRouter, Depends

from app.api.deps import track_access
from app.api.v1 import (
    admin, ai, auth, benchmark, buildings, corridors, direct, districts, feedback, founder, heatmap, metrics,
    notices, qna, travel, use_check, visitor_feedback, visits,
)

# 분석 API 공통 — 자격증명이 오면 신원을 밝히고 사용량을 남긴다(익명은 그대로 통과).
# 여기 한 곳에 걸어야 새 엔드포인트가 계측에서 조용히 빠지지 않는다.
_tracked = [Depends(track_access)]

api_router = APIRouter()
# 2026-11-29: Program 라우터(/program/* · /program/campaigns · /marketing/*)를 지웠다 — 화면은 11-25 에 빠졌다(PR #276).
api_router.include_router(founder.router, prefix="/founder", tags=["founder"], dependencies=_tracked)
api_router.include_router(benchmark.router, prefix="/benchmark", tags=["benchmark"], dependencies=_tracked)
api_router.include_router(travel.router, prefix="/travel", tags=["travel"], dependencies=_tracked)
api_router.include_router(auth.router, prefix="/auth", tags=["auth"])
api_router.include_router(buildings.router, prefix="/buildings", tags=["buildings"],
                          dependencies=_tracked)
# 입점 점검(2026-11-15) — 대장 용도코드 × 토지이음 행위제한. 같은 /buildings 아래 · 같은 계측.
api_router.include_router(use_check.router, prefix="/buildings", tags=["buildings"],
                          dependencies=_tracked)
api_router.include_router(districts.router, prefix="/commercial-districts", tags=["districts"],
                          dependencies=_tracked)
# 상권 흐름(파주-고양-서울) — 출발→도착 집계와 그 위에서 고른 짝(2026-10-26)
api_router.include_router(corridors.router, prefix="/corridors", tags=["corridors"],
                          dependencies=_tracked)
api_router.include_router(heatmap.router, prefix="/heatmap", tags=["heatmap"],
                          dependencies=_tracked)
api_router.include_router(ai.router, prefix="/ai", tags=["ai"], dependencies=_tracked)
# 관리자 전용 — X-Admin-Token 헤더 필수. 공개 지도에 노출하지 않는 운영 지표.
api_router.include_router(admin.router, prefix="/admin", tags=["admin"])
# 클라이언트 타이밍 비콘 — 공개 앱이 보내므로 인증이 없다. 받는 이름이 고정 목록이고
# 저장 키에 `client:` 가 붙어 서버 실측과 구분된다(metrics.py 독스트링 §신뢰 경계).
# 사용량 계측(_tracked)은 걸지 않는다 — 비콘은 분석 API 사용이 아니다.
api_router.include_router(metrics.router, prefix="/metrics", tags=["metrics"])
# 파일럿 피드백 — KPI③ 입력. 인증 필수라 익명 데모 트래픽이 PMF 로 새지 않는다.
# 사용량 계측(_tracked)은 걸지 않는다(2026-10-19) — 피드백 제출은 분석 사용이 아니다. 걸려 있던
# 동안에는 4주차 설문 제출이 W4 「활성 주」로 세졌다(services/usage.NON_ANALYSIS_PREFIXES).
api_router.include_router(feedback.router, prefix="/feedback", tags=["feedback"])

# 직거래 연결 층(2026-11-18) — 공개 열람(목록·상세·조건·신호·상품)은 계측을 걸고, 등록·문의·방문·신청은 걸지 않는다.
# 건물주 활동이 창업자 파일럿 KPI③ W4 「분석 접근」으로 세지면 판정이 오염된다 → docs/decision-owner-direct-matching-2026-11-18.md
api_router.include_router(direct.public_router, prefix="/direct", tags=["direct"], dependencies=_tracked)
api_router.include_router(direct.account_router, prefix="/direct", tags=["direct"])

# 공지사항(2026-12-11) — 읽기는 누구나(계측 없음 · 분석 사용이 아니다), 쓰기는 관리자 · 운영자만(/admin/notices · require_admin).
api_router.include_router(notices.router, prefix="/notices", tags=["notices"])
api_router.include_router(notices.admin_router, prefix="/admin/notices", tags=["admin"])
# Q&A 게시판(2026-12-11) — 읽기는 누구나 · 질문은 로그인한 사람(계측 없음 · 분석 사용이 아니다),
# 답변 · 전체 목록 · 지우기는 관리자 · 운영자만(/admin/qna · require_admin).
api_router.include_router(qna.router, prefix="/qna", tags=["qna"])
api_router.include_router(qna.admin_router, prefix="/admin/qna", tags=["admin"])

# 방문자 현장 확인(2026-12-27) — 빈 층을 가 본 사람이 셋 중 하나를 누른다. 계측을 걸지 않는다(계정과 잇지 않고, 분석 사용이 아니다).
api_router.include_router(visits.router, prefix="/visits", tags=["visits"])

# 방문자 의견은 분석 사용량과 별도로 접수한다.
api_router.include_router(visitor_feedback.router, prefix="/visitor-feedback", tags=["visitor-feedback"])
