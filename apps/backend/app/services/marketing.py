"""상권 컨텍스트(Gold program_content_context) 읽기 — Platform(`platform_profile`)과 `business_fit` 이 쓰는 공용 헬퍼.

2026-11-29: Program 코드를 지웠다(화면은 11-25 에 이미 빠졌다 · PR #276) — `GET /marketing/*` 라우터와 그 LLM 온라인 콘텐츠 생성
(`get_district_marketing` · `_call_district_llm` · 실패 캐시) · 행사 조회(`get_district_events`) · 생성 컨텍스트(`_district_context` ·
`_events_context` · `_demand_context` · `_trend_summary`) · 검사기(`ha_guard`)를 함께 지웠다 → docs/decision-program-post-opening-2026-11-22.md.
남은 것은 Platform 이 같은 파일을 한 벌의 파서로 읽기 위한 입구(`context_rows`)와, 시간대·트렌드 판정이 갈라지지 않게 두는 상수다.
(행사 서빙은 `services/events.py` 가 그대로 한다 — `district_report` 가 쓴다.)
"""
from __future__ import annotations

import csv
import re
from pathlib import Path


# 상권 컨텍스트 결합용 district_id → gold 슬러그 매핑.
# 2026-08-01: 거점 id 와 gold 슬러그가 같은 54거점이 build_program13_context 로 모두
# 생성돼(garosugil 만 전용 Bronze), 표 대신 **동명 슬러그 + 파일 존재 확인**으로 푼다.
# 여기에는 id 가 슬러그와 다른 예외(별칭)만 남긴다. 새 거점을 추가하려면
# `python -m data.pipelines.build_gold --platform13` 로 Gold 만 만들면 자동 반영된다.
_DISTRICT_ALIAS: dict[str, str] = {
    "gangnam-garosugil": "garosugil",
}

# district_id 는 요청 본문에서 오므로 경로로 쓰기 전에 형태를 제한한다(경로 이탈 방지).
_SLUG_RE = re.compile(r"^[a-z0-9-]{1,40}$")

_GOLD_DIR = Path(__file__).resolve().parents[4] / "data" / "gold"


def _context_path(slug: str) -> Path:
    """상권 컨텍스트 CSV 경로."""
    return _GOLD_DIR / slug / "program_content_context.csv"


def _load_context_rows(slug: str) -> list[tuple[str, str, float]] | None:
    """컨텍스트 CSV 를 (kind, key, value) 행 목록으로. 없거나 깨졌으면 None.

    **표준 라이브러리로만 읽는다 — pandas 를 쓰지 않는다.** 예전에는 파케이를
    `pd.read_parquet` 로 읽었는데, 배포에는 pandas 도 pyarrow 도
    없어서 `import pandas` 가 그대로 실패했다. 그 실패는 아래 호출부의 except 에
    잡혀 컨텍스트가 **항상 None** 이 됐고, 결과적으로 상권 단위 LLM 경로가
    프로덕션에서 한 번도 돈 적이 없다(2026-08-06 발견). 화면은 시드 카피를
    보여주고 있었으므로 눈으로는 알 수 없었다.

    파케이를 되살리는 대신 산출물을 CSV 로 옮겼다 — 3열 80행짜리 표에 파케이는
    이득이 없고(실측 174KB → 116KB 로 **작아졌다**), 런타임에 읽히는 다른 Gold
    산출물은 이미 전부 JSON/GeoJSON 이라 이것만 예외였다.

    인코딩은 utf-8-sig 로 읽는다 — BOM 이 있으면 벗기고 없으면 그대로 읽으므로
    파이프라인이 어느 쪽으로 쓰든 안전하다.
    """
    path = _context_path(slug)
    if not path.exists():
        return None
    try:
        with path.open(encoding="utf-8-sig", newline="") as f:
            rows = []
            for r in csv.DictReader(f):
                try:
                    rows.append((r["kind"], r["key"], float(r["value"])))
                except (KeyError, TypeError, ValueError):
                    continue    # 값이 비거나 깨진 행은 건너뛴다 (전체를 버리지 않는다)
        return rows or None
    except OSError:
        return None


def context_rows(district_id: str | None) -> list[tuple[str, str, float]] | None:
    """상권 컨텍스트 CSV 를 (kind, key, value) 행으로 — **거점 id 로** 묻는 공개 입구.

    Platform(services/platform_profile)이 같은 파일을 읽되 파서를 두 벌 두지 않도록
    별칭 해석·슬러그 검증까지 여기서 한 번에 한다. 로더가 갈리면 인코딩·결측 규칙이
    조용히 달라져 두 화면이 같은 거점을 다르게 말하게 된다.
    """
    slug = _DISTRICT_ALIAS.get(district_id or "", district_id or "")
    if not _SLUG_RE.match(slug):
        return None
    return _load_context_rows(slug)


# 오프라인 제안이 겨냥할 수 있는 시간대 — 00~06 은 뺀다.
# 심야에 유동이 매출을 앞서는 건 상권의 빈틈이 아니라 가게가 닫혀 있어서다. 빼지 않으면
# 대다수 거점에서 00~06 이 '최대 격차'로 뽑히고 새벽 플리마켓 같은 제안이 나온다.
# data/pipelines/build_program_demand.ACTIONABLE_TMZONS 와 같은 값을 유지할 것.
_ACTIONABLE_TMZONS = ["06_11", "11_14", "14_17", "17_21", "21_24"]
_TMZON_LABEL = {"00_06": "0~6시", "06_11": "6~11시", "11_14": "11~14시",
                "14_17": "14~17시", "17_21": "17~21시", "21_24": "21~24시"}


def _gap_band(rows: list[tuple[str, str, float]]) -> str | None:
    """유동 대비 매출이 가장 빈 시간대(= 오프라인 유입 확대가 겨냥할 구간).

    매출이 결측인 거점은 격차를 만들 수 없으므로 None — 없는 근거를 지어내지 않는다.
    """
    d = {k: v for kd, k, v in rows if kd == "demand"}
    gaps = [(d[f"flpop_tmzon_{t}"] - d[f"selng_tmzon_{t}"], t) for t in _ACTIONABLE_TMZONS
            if f"flpop_tmzon_{t}" in d and f"selng_tmzon_{t}" in d]
    return max(gaps)[1] if gaps else None


# 트렌드 방향 판정 임계 — 최근 3개월 평균이 직전 3개월 평균 대비 이만큼 벗어나야 방향을 붙인다.
# 5%는 검색량의 월별 잡음(계절·요일 구성)을 방향으로 오독하지 않을 정도로 잡은 값이다.
_TREND_FLAT_BAND = 0.05
