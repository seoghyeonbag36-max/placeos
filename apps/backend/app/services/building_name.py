"""건물 이름 다듬기 — 상가정보 `bldNm` · 대장 `bld_nm` 에 이름이 아닌 주소 조각이 섞여 있다(2026-12-25).

「층」·「외」·「일부」·「좌측호」·「1~2층」·「.」 같은 값이 건물 이름으로 화면에 나왔다(서빙 거점 건물 5천여 동).
조각이면 이름이 없는 것으로 보고 지번 이름(「창천동 29-88」)을 낸다. 동 이름을 못 찾아 코드로 적힌 지번
(「11900 1-57」)과 **이웃 구의 동이 붙은 지번**(관악구 건물의 「구로동 432-12」)도 바로잡는다 — 빌더가 법정동코드
뒤 5자리만 봤다(2,736동 · build_page_master 는 같은 날 고침). Gold 파일은 고치지 않고 읽을 때 바꾼다.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from app.services import building_floors

# 법정동 10자리 → 동 이름. 대장 대지위치에서 만든다(data/pipelines/build_bdong_names.py).
_BDONG: dict[str, str] = json.loads(
    (Path(__file__).resolve().parents[1] / "data" / "bdong_names.json").read_text(encoding="utf-8"))
_DONG_NAMES = set(_BDONG.values())

# 이름 전체가 이 조각·숫자·기호만으로 되어 있으면 이름이 아니다. 「나동」·「D동」 은 동 구분이지 이름이 아니다.
_FRAGMENT = re.compile(
    r"(?:일부|전부|전체|좌측|우측|왼쪽|오른쪽|중간|코너|지상|지하|지층|반지하|옥상|점포|상가|건물"
    r"|내|외|및|제|층|호|동|칸|실|측|쪽|[가나다라A-Za-z](?=동|호)|[0-9\W_])+")
_GENERIC = {"빌딩", "타워", "TOWER"}
_JIBUN = re.compile(r"(\S*[동가리로]) (\d+)(?:-(\d+))?")
_CODE_JIBUN = re.compile(r"\d{5} \d+(?:-\d+)?")


def is_fragment(name: str) -> bool:
    s = name.strip()
    # 「다동 134-4」 의 다동은 棟 이 아니라 법정동이다
    if _CODE_JIBUN.fullmatch(s) or ((m := _JIBUN.fullmatch(s)) and m[1] in _DONG_NAMES):
        return False
    return len(s) <= 1 or s in _GENERIC or _FRAGMENT.fullmatch(s) is not None


def _lot(pnu: str) -> tuple[int, int] | None:
    return (int(pnu[11:15]), int(pnu[15:19])) if len(pnu) == 19 and pnu.isdigit() else None


def _wrong_dong(name: str, pnu: str) -> bool:
    """이 건물의 번지를 적은 지번 이름인데 동이 다른가. 번지까지 다르면 건물이 실제로 쓰는 이름으로 본다."""
    m = _JIBUN.fullmatch(name.strip())
    return (m is not None and _lot(pnu) == (int(m[2]), int(m[3] or 0))
            and _BDONG.get(pnu[:10], m[1]) != m[1])


def _needs_lot_name(name: str, pnu: str) -> bool:
    """지번 이름으로 바꿀 것인가. 코드 지번은 동 이름을 아는 때만 바꾼다(모르면 번지라도 남긴다)."""
    return (is_fragment(name) or _wrong_dong(name, pnu)
            or (_CODE_JIBUN.fullmatch(name.strip()) is not None and pnu[:10] in _BDONG))


def _dongs(features: list[dict]) -> dict[str, str]:
    """{법정동 10자리: 동 이름}. 표가 먼저고, 표에 없는 코드는 같은 파일의 지번 이름에서 가져온다."""
    out: dict[str, str] = {}
    for f in features:
        p = f.get("properties") or {}
        pnu = str(p.get("pnu") or "")
        m = _JIBUN.fullmatch(str(p.get("name") or ""))
        if m and _lot(pnu) == (int(m[2]), int(m[3] or 0)):
            out[pnu[:10]] = m[1]
    return {**out, **_BDONG}


def _jibun(pnu: str, dongs: dict[str, str]) -> str:
    dong, lot = dongs.get(pnu[:10]), _lot(pnu)
    if not dong or not lot:
        return "이름 없는 건물"
    return f"{dong} {lot[0]}-{lot[1]}" if lot[1] else f"{dong} {lot[0]}"


def clean_features(features: list[dict]) -> None:
    """건물 마스터 피처의 `name` 을 제자리에서 다듬는다."""
    dongs = _dongs(features)
    for f in features:
        p = f.get("properties") or {}
        pnu = str(p.get("pnu") or "")
        if _needs_lot_name(str(p.get("name") or ""), pnu):
            p["name"] = _jibun(pnu, dongs)


def clean_units(units: list[dict], features: list[dict]) -> None:
    """공실 유닛의 `n` 을 제자리에서 다듬는다. `features` 는 같은 거점의 건물 마스터."""
    dongs = _dongs(features)
    for u in units:
        pnu = str(u.get("pnu") or building_floors.pnu_of(str(u.get("id") or "")))
        if _needs_lot_name(str(u.get("n") or ""), pnu):
            u["n"] = _jibun(pnu, dongs)
