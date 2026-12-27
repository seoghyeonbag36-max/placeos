"""공실 인근 교통 접근성 어댑터 — 지하철역·많이 이용하는 버스정류장까지의 도보시간, 인근 주차장.

- 지하철역·주차장: 카카오 Local 카테고리 검색(SW8·PK6). 좌표는 장소 대표점이며 출입구가 아니다.
- 버스정류장: 서울열린데이터 교통카드 승하차 Gold(`services/bus_stops`)에서 반경 안
  일평균 이용량 상위. 외부 호출 없음.
- 도보시간: TMAP 키가 있으면 TMAP 보행자 경로, 없으면 OpenStreetMap 보행 경로(FOSSGIS OSRM 도보 서버 ·
  2026-11-10 사용자 선택 · `WALK_ROUTING_URL`). 실패를 직선거리 환산으로 대체하지 않고 이유와 함께 null 로 둔다.
  OSRM 은 한 조회의 역 · 정류장(최대 6곳 · 역은 출구마다)을 `table` 한 번으로 묻고, 서버 이용 조건(초당 1회 이하)대로 간격을 둔다.
  같은 출발 · 도착은 24시간 메모리에 둔다(역 · 정류장 → 공실 좌표뿐 — 사용자 위치가 아니다).
- 지하철 출구(2026-12-27): `services/subway_exits`(OSM)의 출구 가운데 가장 빨리 걸어오는 곳에서 잰다(TMAP 은 곳마다 1회라
  직선거리가 가장 가까운 출구). 출구 자료가 없는 역은 역 대표 좌표 그대로다.
- 걸어오는 길(2026-12-27): 같은 OSM 보행 경로의 `route` 를 한 번 더 — `출발1;공실;출발2;공실;…` 로 묶어 0·2·4번 구간을 쓴다.
  실패하면 길 안내만 비고 도보시간은 남는다.

요청량 상한은 프로세스별 24시간 외부 호출 수이며 재시작하면 초기화된다. 좌표·경로는 디스크에 저장하지
않는다. 한 번의 조회는 최대 9회(카카오 2 + TMAP 6 + 길 안내 1 · OSRM 이면 카카오 2 + 2)를 쓰고 실패 호출도 센다.

출발지 → 목적지 소요(`/times` · 2026-11-02 되살림 · `/access` 와 공존): 차량 = 카카오모빌리티, 대중교통 = ODsay.
실패를 수치로 대체하지 않고 수단별로 돌려준다. ODsay 도시간 응답은 터미널 전후 구간이 빠지므로 총 이동시간으로 쓰지
않는다. 같은 상한을 함께 쓴다(수단당 1회 · 주소 검색 1회).
"""
from __future__ import annotations

import asyncio
import math
import threading
import time
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote, urlparse

import httpx

from app.core.config import settings
from app.schemas.travel import (
    AccessGroup, AccessPlace, AccessRequest, AccessResponse, AddressCandidate, AddressSearchResponse,
    TravelPoint, TravelRequest, TravelResponse, TravelResult, WalkStep, WalkTime,
)
from app.services import bus_stops, subway_exits

LOCAL_URL = "https://dapi.kakao.com/v2/local/search/category.json"
WALK_URL = "https://apis.openapi.sk.com/tmap/routes/pedestrian?version=1"
# FOSSGIS 이용 조건 — 앱을 밝히는 User-Agent(라이브러리 기본값은 안 된다) · Referer · 초당 1회 이하
OSRM_HEADERS = {"User-Agent": "PlaceOS/1.0 (+https://placeos.co.kr)", "Referer": "https://placeos.co.kr/"}
_OSRM_MIN_INTERVAL_S = 1.0
_OSRM_MAX_WAIT_S = 5.0        # 이보다 오래 줄 서야 하면 묻지 않고 「조회 한도」로 돌린다
_WALK_TTL_S = 24 * 3600.0
_WALK_CACHE_MAX = 4096
DRIVING_URL = "https://apis-navi.kakaomobility.com/v1/directions"
TRANSIT_URL = "https://api.odsay.com/v1/api/searchPubTransPathT"
ADDRESS_URL = "https://dapi.kakao.com/v2/local/search/address.json"

SUBWAY_RADIUS_M, SUBWAY_LIMIT = 1000, 3
BUS_RADIUS_M, BUS_LIMIT = 500, 3
PARKING_RADIUS_M, PARKING_LIMIT = 500, 5
EXIT_RADIUS_M, EXIT_LIMIT = 300, 10      # 역 대표 좌표에서 이 안의 출구를 그 역의 것으로 본다

_lock = threading.Lock()
_started = 0.0
_calls = 0
_osrm_lock = threading.Lock()
_osrm_next = 0.0
_walk_cache: dict[tuple[float, float, float, float], tuple[float, WalkTime]] = {}
_guide_cache: dict[tuple[float, float, float, float], tuple[float, list[WalkStep]]] = {}


def _reserve_call() -> bool:
    global _started, _calls
    with _lock:
        now = time.monotonic()
        if now - _started >= 86400:
            _started, _calls = now, 0
        if _calls >= settings.travel_daily_cap_per_instance:
            return False
        _calls += 1
        return True


def _number(value: Any) -> float:
    # bool·문자열·null은 암묵 변환하지 않는다 — 깨진 응답은 실패로 처리한다.
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("교통 수치가 아닙니다.")
    if not math.isfinite(value) or value < 0:
        raise ValueError("교통 수치 범위 오류입니다.")
    return float(value)


def _coordinate(value: Any, low: float, high: float) -> float:
    # 카카오 Local 은 좌표를 문자열로 준다. 숫자로 바꿀 수 없거나 범위 밖이면 실패다.
    number = float(value)
    if not math.isfinite(number) or not low <= number <= high:
        raise ValueError("좌표 범위 오류입니다.")
    return number


def _local_key() -> str:
    # 카카오 REST 키는 한 앱의 키다. Platform 벤치마킹용(KAKAO_REST_API_KEY)을 먼저 보고,
    # 없으면 기존 길찾기용 이름(KAKAO_MOBILITY_API_KEY)을 쓴다.
    return settings.kakao_rest_api_key.strip() or settings.kakao_mobility_api_key.strip()


def _kakao_place_url(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    parsed = urlparse(value)
    if parsed.hostname != "place.map.kakao.com":
        return None
    return parsed._replace(scheme="https").geturl()


async def _kakao_category(client: httpx.AsyncClient, code: str, destination: TravelPoint,
                          radius: int, size: int) -> tuple[str, list[dict[str, Any]]]:
    """(status, documents). status 가 ok 가 아니면 documents 는 비어 있다."""
    key = _local_key()
    if not key:
        return "not_configured", []
    if not _reserve_call():
        return "quota_exceeded", []
    try:
        response = await client.get(LOCAL_URL, headers={"Authorization": f"KakaoAK {key}"}, params={
            "category_group_code": code, "x": destination.lng, "y": destination.lat,
            "radius": radius, "sort": "distance", "size": size,
        })
        response.raise_for_status()
        documents = response.json()["documents"]
        if not isinstance(documents, list):
            raise ValueError("장소 응답 형식 오류")
        return "ok", documents
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        # 예외 원문에는 API 키·좌표가 들어 있을 수 있다. 응답·로그에 싣지 않는다.
        return "upstream_error", []


async def _walk(client: httpx.AsyncClient, origin: TravelPoint, destination: TravelPoint) -> WalkTime:
    key = settings.tmap_app_key.strip()
    if not key:
        return WalkTime(status="not_configured")
    if not _reserve_call():
        return WalkTime(status="quota_exceeded")
    try:
        response = await client.post(WALK_URL, headers={"appKey": key, "Accept": "application/json"}, json={
            "startX": origin.lng, "startY": origin.lat, "endX": destination.lng, "endY": destination.lat,
            "reqCoordType": "WGS84GEO", "resCoordType": "WGS84GEO", "searchOption": "0",
            # TMAP 은 이름 필드를 필수로 받는다. 실제 이름이 아니라 자리표시이며 URL 인코딩한다.
            "startName": quote("출발"), "endName": quote("도착"),
        })
        if response.status_code == 429:
            return WalkTime(status="quota_exceeded")
        response.raise_for_status()
        features = response.json()["features"]
        if not features:
            return WalkTime(status="no_route")
        props = features[0]["properties"]
        return WalkTime(status="ok", duration_seconds=_number(props["totalTime"]),
                        distance_meters=_number(props["totalDistance"]))
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return WalkTime(status="upstream_error")


def _walk_key(origin: TravelPoint, destination: TravelPoint) -> tuple[float, float, float, float]:
    return (round(origin.lat, 5), round(origin.lng, 5), round(destination.lat, 5), round(destination.lng, 5))


async def _osrm_slot() -> str | None:
    """OSRM 을 한 번 부를 차례를 받는다(초당 1회 이용 조건 · 24시간 상한). 못 받으면 이유, 받으면 None."""
    global _osrm_next
    with _osrm_lock:
        now = time.monotonic()
        wait = max(0.0, _osrm_next - now)
        if wait > _OSRM_MAX_WAIT_S:
            return "quota_exceeded"
        _osrm_next = max(now, _osrm_next) + _OSRM_MIN_INTERVAL_S
    if not _reserve_call():
        return "quota_exceeded"
    if wait:
        await asyncio.sleep(wait)
    return None


async def _osrm_walks(client: httpx.AsyncClient, origins: list[TravelPoint], destination: TravelPoint) -> list[WalkTime]:
    """OpenStreetMap 보행 경로(OSRM `table`) — 여러 출발점 → 공실 한 곳을 한 번에 묻는다. 예외를 내지 않는다."""
    base = settings.walk_routing_url.strip().rstrip("/")
    out: list[WalkTime | None] = []
    now = time.monotonic()
    with _lock:
        for origin in origins:
            hit = _walk_cache.get(_walk_key(origin, destination))
            out.append(hit[1] if hit and now - hit[0] < _WALK_TTL_S else None)
    missing = [i for i, w in enumerate(out) if w is None]
    if not missing:
        return [w for w in out if w is not None]

    def fill(status: str) -> list[WalkTime]:
        return [w if w is not None else WalkTime(status=status, source="osrm_foot") for w in out]

    refused = await _osrm_slot()
    if refused:
        return fill(refused)
    coords =";".join(f"{origins[i].lng:.6f},{origins[i].lat:.6f}" for i in missing)
    n = len(missing)
    url = (f"{base}/table/v1/foot/{coords};{destination.lng:.6f},{destination.lat:.6f}"
           f"?sources={';'.join(str(k) for k in range(n))}&destinations={n}&annotations=duration,distance")
    try:
        response = await client.get(url, headers=OSRM_HEADERS)
        if response.status_code == 429:
            return fill("quota_exceeded")
        response.raise_for_status()
        body = response.json()
        if body.get("code") != "Ok":
            raise ValueError("OSRM 응답 코드")
        durations, distances = body["durations"], body["distances"]
        fresh: list[WalkTime] = []
        for k in range(n):
            seconds, meters = durations[k][0], distances[k][0]
            fresh.append(WalkTime(status="no_route", source="osrm_foot") if seconds is None or meters is None
                         else WalkTime(status="ok", source="osrm_foot", duration_seconds=_number(seconds),
                                       distance_meters=_number(meters)))
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        # 예외 원문은 응답 · 로그에 싣지 않는다. 캐시에서 온 값은 그대로 두고 이번에 물은 곳만 실패다
        return fill("upstream_error")
    stamp = time.monotonic()
    with _lock:
        for i, walk in zip(missing, fresh):
            out[i] = walk
            if len(_walk_cache) >= _WALK_CACHE_MAX:
                _walk_cache.pop(next(iter(_walk_cache)))
            _walk_cache[_walk_key(origins[i], destination)] = (stamp, walk)
    return fill("upstream_error")


async def _walks(client: httpx.AsyncClient, origins: list[TravelPoint], destination: TravelPoint) -> list[WalkTime]:
    """도보시간 공급자 — TMAP 키가 있으면 TMAP(곳마다 1회), 없으면 OSM 보행 경로(한 번에), 둘 다 없으면 「준비 중」."""
    if not origins:
        return []
    if settings.tmap_app_key.strip():
        return list(await asyncio.gather(*(_walk(client, origin, destination) for origin in origins)))
    if settings.walk_routing_url.strip():
        return await _osrm_walks(client, origins, destination)
    return [WalkTime(status="not_configured") for _ in origins]


def _turn(before: float, after: float) -> str:
    """앞 토막의 방위에서 다음 토막의 방위로 — 어느 쪽으로 꺾었나."""
    diff = (after - before + 540) % 360 - 180
    if abs(diff) < 35:
        return "straight"
    if abs(diff) > 150:
        return "uturn"
    return "right" if diff > 0 else "left"


def _simplify(steps: list[dict[str, Any]]) -> list[WalkStep]:
    """OSRM 걸음 → 최대 4토막. 짧은 토막(20m 미만 — 횡단보도 · 모퉁이)은 앞에 붙이고, 꺾는 쪽은 남긴 토막끼리의 방위 차이로 정한다."""
    parts: list[list[Any]] = []          # [길 이름, m, 방위]
    for step in steps:
        maneuver = step["maneuver"]
        if maneuver["type"] == "arrive":
            continue
        name, meters, bearing = str(step.get("name") or ""), _number(step["distance"]), _number(maneuver["bearing_after"])
        last = parts[-1] if parts else None
        if last and (meters < 20 or (_turn(last[2], bearing) == "straight" and (not name or not last[0] or name == last[0]))):
            last[0] = last[0] or (name if meters >= 20 else "")
            last[1] += meters
        else:
            parts.append([name, meters, bearing])
    if len(parts) > 1 and parts[0][1] < 20:      # 첫 토막이 짧으면 다음 토막의 시작이다
        parts[1][1] += parts.pop(0)[1]
    while len(parts) > 4:
        i = min(range(1, len(parts)), key=lambda k: parts[k][1])
        parts[i - 1][1] += parts.pop(i)[1]
    return [WalkStep(turn="start" if i == 0 else _turn(parts[i - 1][2], bearing), name=name, meters=meters)
            for i, (name, meters, bearing) in enumerate(parts)]


async def _guides(client: httpx.AsyncClient, origins: list[TravelPoint], destination: TravelPoint) -> list[list[WalkStep]]:
    """출발점마다 걸어오는 길 — `route` 한 번에 `o1;d;o2;d;…` 를 넣어 0·2·4번 구간을 쓴다. 못 받은 곳은 빈 목록. 예외를 내지 않는다."""
    base = settings.walk_routing_url.strip().rstrip("/")
    now = time.monotonic()
    with _lock:
        hits = [_guide_cache.get(_walk_key(origin, destination)) for origin in origins]
    out: list[list[WalkStep]] = [hit[1] if hit and now - hit[0] < _WALK_TTL_S else [] for hit in hits]
    missing = [i for i, guide in enumerate(out) if not guide]
    if not base or not missing or await _osrm_slot():
        return out
    end = f"{destination.lng:.6f},{destination.lat:.6f}"
    coords = ";".join(f"{origins[i].lng:.6f},{origins[i].lat:.6f};{end}" for i in missing)
    try:
        response = await client.get(f"{base}/route/v1/foot/{coords}?steps=true&overview=false&continue_straight=false",
                                    headers=OSRM_HEADERS)
        response.raise_for_status()
        body = response.json()
        legs = body["routes"][0]["legs"] if body.get("code") == "Ok" else []
        if len(legs) != 2 * len(missing) - 1:
            return out
        fresh = [_simplify(leg["steps"]) for leg in legs[::2]]
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        return out
    stamp = time.monotonic()
    with _lock:
        for i, guide in zip(missing, fresh):
            out[i] = guide
            if len(_guide_cache) >= _WALK_CACHE_MAX:
                _guide_cache.pop(next(iter(_guide_cache)))
            _guide_cache[_walk_key(origins[i], destination)] = (stamp, guide)
    return out


def _exits_of(stations: list[AccessPlace]) -> list[list[tuple[str, TravelPoint]]]:
    """역마다 (출구 번호, 좌표) 후보. 옆 역에 더 가까운 출구는 그 역의 것이다."""
    out: list[list[tuple[str, TravelPoint]]] = []
    for station in stations:
        mine = []
        for lat, lng, ref in subway_exits.around(station.point.lat, station.point.lng, EXIT_RADIUS_M):
            nearest = min(stations, key=lambda s: bus_stops.haversine_m(s.point.lat, s.point.lng, lat, lng))
            if nearest is station:
                mine.append((ref, TravelPoint(lat=lat, lng=lng)))
        out.append(mine)
    return out


async def _walk_places(client: httpx.AsyncClient, stations: list[AccessPlace], stops: list[AccessPlace],
                       destination: TravelPoint) -> None:
    """역 · 정류장에 도보시간과 걸어오는 길을 붙인다. 역은 가장 빨리 걸어오는 출구에서 잰다."""
    def away(point: TravelPoint) -> float:
        return bus_stops.haversine_m(destination.lat, destination.lng, point.lat, point.lng)

    # TMAP 은 곳마다 1회라 직선거리가 가장 가까운 출구 하나만 묻는다. OSRM 은 table 한 번이라 다 묻고, 끝에 역 대표 좌표도 둔다
    one_each = bool(settings.tmap_app_key.strip())
    choices: list[list[tuple[str | None, TravelPoint]]] = []
    for station, exits in zip(stations, _exits_of(stations)):
        near: list[tuple[str | None, TravelPoint]] = sorted(exits, key=lambda e: away(e[1]))[:1 if one_each else EXIT_LIMIT]
        choices.append(near if one_each and near else [*near, (None, station.point)])
    choices += [[(None, stop.point)] for stop in stops]
    walks = iter(await _walks(client, [point for options in choices for _, point in options], destination))
    chosen: list[tuple[AccessPlace, TravelPoint]] = []
    for place, options in zip([*stations, *stops], choices):
        tried = [(ref, point, next(walks)) for ref, point in options]
        exits = [t for t in tried if t[0] and t[2].status == "ok"]
        ref, point, walk = min(exits, key=lambda t: t[2].duration_seconds) if exits else tried[-1]
        place.walk = walk
        if ref and walk.status == "ok":
            place.exit_ref, place.straight_meters = ref, away(point)
        if walk.status == "ok":
            chosen.append((place, point))
    if chosen:
        for (place, _), guide in zip(chosen, await _guides(client, [point for _, point in chosen], destination)):
            place.guide = guide


def _group(status: str, radius: int, items: list[AccessPlace] | None = None) -> AccessGroup:
    if status == "ok" and not items:
        status = "no_results"
    return AccessGroup(status=status, radius_meters=radius, items=(items or []) if status == "ok" else [])


async def _subway(client: httpx.AsyncClient, destination: TravelPoint) -> AccessGroup:
    status, documents = await _kakao_category(client, "SW8", destination, SUBWAY_RADIUS_M, 15)
    if status != "ok":
        return _group(status, SUBWAY_RADIUS_M)
    try:
        # 같은 역이 노선마다 따로 온다("신사역 3호선" · "신사역 신분당선") — 역 이름으로 합친다.
        stations: dict[str, dict[str, Any]] = {}
        for doc in documents:
            parts = str(doc["place_name"]).split()
            if not parts:
                continue
            lat, lng = _coordinate(doc["y"], -90, 90), _coordinate(doc["x"], -180, 180)
            distance = bus_stops.haversine_m(destination.lat, destination.lng, lat, lng)
            line = " ".join(parts[1:])
            entry = stations.get(parts[0])
            if entry is None:
                stations[parts[0]] = entry = {"name": parts[0], "lat": lat, "lng": lng,
                                              "distance": distance, "lines": [],
                                              "url": _kakao_place_url(doc.get("place_url"))}
            elif distance < entry["distance"]:
                entry.update(lat=lat, lng=lng, distance=distance, url=_kakao_place_url(doc.get("place_url")))
            if line and line not in entry["lines"]:
                entry["lines"].append(line)
        nearest = sorted(stations.values(), key=lambda s: s["distance"])[:SUBWAY_LIMIT]
        points = [TravelPoint(lat=s["lat"], lng=s["lng"]) for s in nearest]
    except (ValueError, KeyError, TypeError, AttributeError):
        return _group("upstream_error", SUBWAY_RADIUS_M)
    items = [
        AccessPlace(kind="subway", name=s["name"], detail=", ".join(s["lines"]) or None, point=point,
                    straight_meters=s["distance"], source="kakao_local", place_url=s["url"])
        for s, point in zip(nearest, points)
    ]
    return _group("ok", SUBWAY_RADIUS_M, items)


async def _bus(client: httpx.AsyncClient, destination: TravelPoint) -> AccessGroup:
    stops = bus_stops.busiest_within(destination.lat, destination.lng, BUS_RADIUS_M, BUS_LIMIT)
    if stops is None:
        # 산출물이 없다 — "주변에 정류장이 없다"와 다른 상태다.
        return _group("unavailable", BUS_RADIUS_M)
    points = [TravelPoint(lat=s["lat"], lng=s["lng"]) for s in stops]
    items = [
        AccessPlace(kind="bus_stop", name=s["name"] or "이름 없는 정류장", point=point,
                    straight_meters=s["straight_meters"], daily_riders=s["daily_total"],
                    route_count=s["routes"], route_numbers=s.get("route_numbers", []),
                    routes_as_of=s.get("routes_as_of"), source="seoul_open_data")
        for s, point in zip(stops, points)
    ]
    return _group("ok", BUS_RADIUS_M, items)


async def _parking(client: httpx.AsyncClient, destination: TravelPoint) -> AccessGroup:
    status, documents = await _kakao_category(client, "PK6", destination, PARKING_RADIUS_M, PARKING_LIMIT)
    if status != "ok":
        return _group(status, PARKING_RADIUS_M)
    try:
        items = []
        for doc in documents:
            name = str(doc["place_name"]).strip()
            if not name:
                continue
            point = TravelPoint(lat=_coordinate(doc["y"], -90, 90), lng=_coordinate(doc["x"], -180, 180))
            address = str(doc.get("road_address_name") or doc.get("address_name") or "").strip()
            items.append(AccessPlace(
                kind="parking", name=name, detail=address or None, point=point,
                straight_meters=bus_stops.haversine_m(destination.lat, destination.lng, point.lat, point.lng),
                source="kakao_local", place_url=_kakao_place_url(doc.get("place_url"))))
    except (ValueError, KeyError, TypeError, AttributeError):
        return _group("upstream_error", PARKING_RADIUS_M)
    items.sort(key=lambda item: item.straight_meters)
    return _group("ok", PARKING_RADIUS_M, items[:PARKING_LIMIT])


async def get_transit_access(request: AccessRequest) -> AccessResponse:
    queried_at = datetime.now(timezone.utc)
    destination = request.destination
    async with httpx.AsyncClient(timeout=httpx.Timeout(3.0), follow_redirects=False) as client:
        # 한 종류의 지연·실패가 다른 종류의 결과를 바꾸지 않는다.
        subway, bus, parking = await asyncio.gather(
            _subway(client, destination), _bus(client, destination), _parking(client, destination))
        # 역 · 정류장 도보시간은 모아서 묻는다 — OSRM 은 한 번의 table 요청(초당 1회 이용 조건), TMAP 은 곳마다
        await _walk_places(client, subway.items, bus.items, destination)
    return AccessResponse(destination=destination, queried_at=queried_at, subway=subway,
                          bus_stops=bus, parking=parking, bus_window=bus_stops.window())


async def _lookup(mode: str, request: TravelRequest, client: httpx.AsyncClient) -> TravelResult:
    driving = mode == "driving"
    base = {
        "mode": mode, "provider": "kakao_mobility" if driving else "odsay",
        "time_basis": "current_departure" if driving else "standard_route",
    }
    key = settings.kakao_mobility_api_key if driving else settings.odsay_api_key
    if not key.strip():
        return TravelResult(**base, status="not_configured")
    if not _reserve_call():
        return TravelResult(**base, status="quota_exceeded")
    origin, destination = request.origin, request.destination
    try:
        if driving:
            response = await client.get(DRIVING_URL, headers={"Authorization": f"KakaoAK {key}"}, params={
                "origin": f"{origin.lng},{origin.lat}",
                "destination": f"{destination.lng},{destination.lat}",
                "priority": "RECOMMEND", "summary": "true", "alternatives": "false",
            })
        else:
            response = await client.get(TRANSIT_URL, params={
                "apiKey": key, "SX": origin.lng, "SY": origin.lat,
                "EX": destination.lng, "EY": destination.lat,
                "SearchType": 0, "SearchPathType": 0, "output": "json",
            })
        response.raise_for_status()
        payload = response.json()
        if driving:
            routes = payload["routes"]
            if not routes:
                return TravelResult(**base, status="no_route")
            route = routes[0]
            if route["result_code"] != 0:
                return TravelResult(**base, status="upstream_error")
            summary = route["summary"]
            return TravelResult(**base, status="ok", duration_seconds=_number(summary["duration"]),
                                distance_meters=_number(summary["distance"]))
        if "error" in payload:
            error = payload["error"]
            if isinstance(error, list):
                error = error[0]
            code = str(error.get("code"))
            status = "no_route" if code in {"3", "4", "5", "-98", "-99"} else (
                "unsupported_route" if code == "6" else "upstream_error")
            return TravelResult(**base, status=status)
        result = payload["result"]
        if result["searchType"] != 0:
            return TravelResult(**base, status="unsupported_route")
        paths = result["path"]
        if not paths:
            return TravelResult(**base, status="no_route")
        # 제공사가 돌려준 도시내 경로 중 총 소요시간이 가장 짧은 것을 고른다.
        path = min(paths, key=lambda item: _number(item["info"]["totalTime"]))
        info = path["info"]
        # 도보(3)를 뺀 지하철(1)·버스(2) 탑승 구간에서 환승 횟수를 구한다.
        boardings = sum(1 for leg in path["subPath"] if leg["trafficType"] in (1, 2))
        if boardings < 1:
            raise ValueError("교통 탑승 구간이 없습니다.")
        values: dict[str, float | int] = {
            "duration_seconds": _number(info["totalTime"]) * 60,
            "transfers": boardings - 1,
        }
        for external, internal in (("totalDistance", "distance_meters"), ("payment", "fare_won")):
            if info.get(external) is not None:
                values[internal] = _number(info[external])
        # totalWalkTime 은 공식 응답 계약에 없고 실호출에서 -1 도 온다 — 도보시간은 null 로 둔다.
        return TravelResult(**base, status="ok", **values)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, IndexError, AttributeError):
        # 예외 원문에는 API 키·좌표가 들어 있을 수 있다. 응답·로그에 싣지 않는다.
        return TravelResult(**base, status="upstream_error")


async def get_travel_times(request: TravelRequest) -> TravelResponse:
    queried_at = datetime.now(timezone.utc)
    async with httpx.AsyncClient(timeout=httpx.Timeout(3.0), follow_redirects=False) as client:
        # 느린 한 수단이 다른 수단의 결과를 바꾸지 않는다.
        results = await asyncio.gather(*(_lookup(mode, request, client) for mode in ("driving", "transit")))
    return TravelResponse(origin=request.origin, destination=request.destination,
                          queried_at=queried_at, results=list(results))


async def search_addresses(query: str) -> AddressSearchResponse:
    """카카오 주소 검색의 실제 주소만 돌려준다. 주소·키는 기록하지 않는다."""
    key = _local_key()
    if not key:
        return AddressSearchResponse(status="not_configured")
    if not _reserve_call():
        return AddressSearchResponse(status="quota_exceeded")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(3.0), follow_redirects=False) as client:
            response = await client.get(ADDRESS_URL, headers={"Authorization": f"KakaoAK {key}"},
                                        params={"query": query.strip(), "size": 10})
            response.raise_for_status()
            documents = response.json()["documents"]
            if not isinstance(documents, list):
                raise ValueError("주소 응답 형식 오류")
            candidates = []
            for item in documents:
                # 동·도로 중심을 실제 건물 주소처럼 쓰지 않는다.
                if item["address_type"] not in {"REGION_ADDR", "ROAD_ADDR"}:
                    continue
                candidates.append(AddressCandidate(
                    address=item["address_name"], point=TravelPoint(lat=float(item["y"]), lng=float(item["x"]))))
            return AddressSearchResponse(status="ok" if candidates else "no_results", candidates=candidates)
    except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
        return AddressSearchResponse(status="upstream_error")
