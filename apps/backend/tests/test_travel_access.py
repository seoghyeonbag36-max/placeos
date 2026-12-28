"""공실 인근 교통 접근성 계약 — 외부 호출은 HTTP 경계만 목킹하고 합성 응답만 쓴다."""
import asyncio
import json
from copy import deepcopy

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.main import app
from app.schemas.travel import AccessGroup, AccessRequest, WalkTime
from app.services import bus_stops, subway_exits, travel

# 테스트 전용 합성 좌표·응답. TODO: 실제 응답 검증은 PLACEOS_LIVE_TRAVEL=1 인 test_travel_access_live.py.
DEST = {"lat": 37.52082, "lng": 127.02312}
REQUEST = {"destination": DEST}


def doc(name, lat, lng, **extra):
    return {"place_name": name, "y": str(lat), "x": str(lng), "distance": "0",
            "address_name": "서울 강남구 신사동 1", "road_address_name": "", **extra}


SUBWAY = {"documents": [
    doc("신사역 3호선", 37.51638, 127.02021, place_url="http://place.map.kakao.com/1"),
    doc("신사역 신분당선", 37.51650, 127.02050, place_url="http://place.map.kakao.com/2"),
    doc("압구정역 3호선", 37.52630, 127.02850),
    doc("학동역 7호선", 37.51450, 127.03190),
    doc("논현역 7호선", 37.51110, 127.02150),
]}
PARKING = {"documents": [
    doc("먼 주차장", 37.5230, 127.0260, road_address_name="서울 강남구 압구정로 10"),
    doc("가까운 공영주차장", 37.5210, 127.0233, road_address_name="서울 강남구 가로수길 3",
        place_url="http://place.map.kakao.com/9"),
    doc("   ", 37.5215, 127.0231),
]}
WALK = {"type": "FeatureCollection", "features": [
    {"type": "Feature", "properties": {"totalDistance": 640, "totalTime": 520}}]}


def write_gold(path, rows):
    fields = ["stop_id", "name", "lat", "lng", "daily_total", "daily_boardings", "daily_alightings", "routes"]
    path.write_text(json.dumps({
        "fields": fields, "window": {"start": "2026-10-04", "end": "2026-10-10", "days": 7},
        "stops": [list(r) for r in rows]}, ensure_ascii=False), encoding="utf-8")


BUS_ROWS = [
    ("1", "조용한 정류장", 37.5209, 127.0231, 150, 80, 70, 2),     # 아주 가깝지만 이용량 적음
    ("2", "큰 정류장", 37.5170, 127.0210, 4200, 2100, 2100, 9),    # ~470m
    ("3", "중간 정류장", 37.5230, 127.0260, 1800, 900, 900, 5),
    ("4", "범위 밖 큰 정류장", 37.5000, 127.0500, 90000, 1, 1, 30),
    ("5", "다음 정류장", 37.5190, 127.0250, 900, 450, 450, 3),
]


@pytest.fixture(autouse=True)
def isolated(monkeypatch, tmp_path):
    monkeypatch.setattr(settings, "kakao_rest_api_key", "test-local-key")
    monkeypatch.setattr(settings, "kakao_mobility_api_key", "")
    monkeypatch.setattr(settings, "tmap_app_key", "test-tmap-key")
    monkeypatch.setattr(settings, "travel_daily_cap_per_instance", 1000)
    monkeypatch.setattr(travel, "_calls", 0)
    monkeypatch.setattr(travel, "_started", 0.0)
    # OSM 보행 경로(OSRM) — 테스트 주소 · 간격 0 · 빈 캐시(테스트끼리 결과가 새지 않게)
    monkeypatch.setattr(settings, "walk_routing_url", "https://osrm.test/routed-foot")
    monkeypatch.setattr(travel, "_OSRM_MIN_INTERVAL_S", 0.0)
    monkeypatch.setattr(travel, "_osrm_next", 0.0)
    travel._walk_cache.clear()
    travel._guide_cache.clear()
    # 출구 Gold 는 테스트마다 없다 — 저장소의 실제 출구가 합성 좌표 둘레에 걸리지 않게
    monkeypatch.setattr(subway_exits, "_SRC", tmp_path / "page_subway_exits.json")
    subway_exits._load.cache_clear()
    gold = tmp_path / "page_bus_stops.json"
    write_gold(gold, BUS_ROWS)
    monkeypatch.setattr(bus_stops, "_SRC", gold)
    bus_stops._load.cache_clear()
    bus_stops.route_numbers.cache_clear()
    original = httpx.AsyncClient

    def install(handler):
        monkeypatch.setattr(travel.httpx, "AsyncClient", lambda **kw: original(
            **kw, transport=httpx.MockTransport(handler)))

    def blocked(_request):
        pytest.fail("교통 테스트가 실제 외부 API를 호출하려 했습니다.")

    install(blocked)
    yield install
    subway_exits._load.cache_clear()
    bus_stops._load.cache_clear()
    bus_stops.route_numbers.cache_clear()


def respond(request):
    if request.url.host == "dapi.kakao.com":
        code = request.url.params["category_group_code"]
        return httpx.Response(200, json=SUBWAY if code == "SW8" else PARKING)
    return httpx.Response(200, json=WALK)


def run(**_):
    return asyncio.run(travel.get_transit_access(AccessRequest(**REQUEST)))


def test_groups_provenance_and_provider_requests(isolated):
    calls = []

    def handler(request):
        calls.append(request)
        return respond(request)

    isolated(handler)
    response = TestClient(app).post("/api/v1/travel/access", json=REQUEST)
    assert response.status_code == 200
    body = response.json()
    assert body["destination"] == DEST and body["queried_at"].endswith("Z")

    subway = body["subway"]["items"]
    # 같은 역은 노선을 합쳐 한 줄이고, 직선거리 가까운 3개 역만 나온다(신사 ≈0.6km · 압구정 ≈0.7km ·
    # 학동 ≈1.0km · 논현 ≈1.1km 는 밀려난다).
    assert [s["name"] for s in subway] == ["신사역", "압구정역", "학동역"]
    assert [s["straight_meters"] for s in subway] == sorted(s["straight_meters"] for s in subway)
    assert subway[0]["detail"] == "3호선, 신분당선"
    # 노선을 합칠 때 좌표·링크는 공실에 더 가까운 쪽(신분당선 문서)을 따른다. http 는 https 로 올린다.
    assert subway[0]["place_url"] == "https://place.map.kakao.com/2"
    assert all(s["walk"]["duration_seconds"] == 520 and s["walk"]["distance_meters"] == 640 for s in subway)
    assert all(s["source"] == "kakao_local" for s in subway)

    bus = body["bus_stops"]["items"]
    # 반경 500m 안에서 이용량 큰 순 — 범위 밖 큰 정류장은 빠지고 가까운 한산한 정류장은 뒤로 간다.
    assert [b["name"] for b in bus] == ["큰 정류장", "중간 정류장", "다음 정류장"]
    assert bus[0]["daily_riders"] == 4200 and bus[0]["route_count"] == 9
    assert all(b["source"] == "seoul_open_data" and b["walk"]["status"] == "ok" for b in bus)
    assert body["bus_window"] == {"start": "2026-10-04", "end": "2026-10-10", "days": 7}

    parking = body["parking"]["items"]
    assert [p["name"] for p in parking] == ["가까운 공영주차장", "먼 주차장"]   # 이름 없는 항목 제외
    assert parking[0]["detail"] == "서울 강남구 가로수길 3"
    assert all(p["walk"] is None for p in parking)
    assert parking[0]["straight_meters"] < parking[1]["straight_meters"]

    local = [r for r in calls if r.url.host == "dapi.kakao.com"]
    walks = [r for r in calls if r.url.host == "apis.openapi.sk.com"]
    assert sorted(r.url.params["category_group_code"] for r in local) == ["PK6", "SW8"]
    assert all(r.headers["Authorization"] == "KakaoAK test-local-key" for r in local)
    assert all(r.url.params["x"] == "127.02312" and r.url.params["y"] == "37.52082" for r in local)
    assert len(walks) == 6          # 지하철 3 + 버스 3. 주차장은 도보시간을 묻지 않는다.
    sent = json.loads(walks[0].content)
    assert walks[0].headers["appKey"] == "test-tmap-key"
    assert sent["endX"] == DEST["lng"] and sent["endY"] == DEST["lat"]
    assert sent["reqCoordType"] == "WGS84GEO"
    assert "test-local-key" not in response.text and "test-tmap-key" not in response.text


def test_without_any_walk_provider_keeps_places_and_never_fabricates_time(isolated, monkeypatch):
    monkeypatch.setattr(settings, "tmap_app_key", "")
    monkeypatch.setattr(settings, "walk_routing_url", "")
    seen = []
    isolated(lambda r: (seen.append(r), respond(r))[1])
    result = run()
    assert all(r.url.host == "dapi.kakao.com" for r in seen)       # TMAP · OSRM 을 부르지 않는다
    for item in result.subway.items + result.bus_stops.items:
        assert item.walk.status == "not_configured"
        assert item.walk.duration_seconds is None and item.walk.distance_meters is None
        assert item.straight_meters > 0                            # 직선거리는 좌표 계산값이라 남는다
    assert len(result.parking.items) == 2


def test_missing_local_key_only_drops_kakao_groups(isolated, monkeypatch):
    monkeypatch.setattr(settings, "kakao_rest_api_key", "")
    isolated(respond)
    result = run()
    assert result.subway.status == "not_configured" and result.parking.status == "not_configured"
    assert result.subway.items == [] and result.parking.items == []
    assert result.bus_stops.status == "ok" and len(result.bus_stops.items) == 3


def test_bus_route_numbers_preserve_source_and_missing_state(isolated):
    path = bus_stops._SRC.with_name("page_bus_routes.json")
    path.write_text(json.dumps({"as_of": "2026-10-10", "routes": {"2": ["171", "7016"]}}), encoding="utf-8")
    bus_stops.route_numbers.cache_clear()
    isolated(respond)
    items = run().bus_stops.items
    assert items[0].route_numbers == ["171", "7016"]
    assert items[0].routes_as_of == "2026-10-10"
    assert items[1].route_numbers == []


def test_legacy_kakao_key_name_is_used_when_rest_key_empty(isolated, monkeypatch):
    monkeypatch.setattr(settings, "kakao_rest_api_key", "")
    monkeypatch.setattr(settings, "kakao_mobility_api_key", "legacy-key")
    headers = []
    isolated(lambda r: (headers.append(r.headers.get("Authorization")), respond(r))[1])
    run()
    assert "KakaoAK legacy-key" in headers


def test_missing_bus_gold_is_unavailable_not_empty(isolated, monkeypatch, tmp_path):
    monkeypatch.setattr(bus_stops, "_SRC", tmp_path / "없는파일.json")
    bus_stops._load.cache_clear()
    isolated(respond)
    result = run()
    assert result.bus_stops.status == "unavailable" and result.bus_stops.items == []
    assert result.bus_window is None
    assert result.subway.status == "ok" and result.parking.status == "ok"


def test_no_busy_stop_in_radius_is_no_results(isolated, monkeypatch, tmp_path):
    far = tmp_path / "far.json"
    write_gold(far, [("9", "먼 정류장", 37.45, 127.10, 5000, 1, 1, 3)])
    monkeypatch.setattr(bus_stops, "_SRC", far)
    bus_stops._load.cache_clear()
    isolated(respond)
    assert run().bus_stops.status == "no_results"


@pytest.mark.parametrize("failure", ["timeout", "http", "json", "missing", "negative", "null", "bool"])
def test_one_walk_failure_preserves_other_results(isolated, failure):
    first = {"count": 0}

    def handler(request):
        if request.url.host != "apis.openapi.sk.com":
            return respond(request)
        first["count"] += 1
        if first["count"] != 1:
            return httpx.Response(200, json=WALK)
        if failure == "timeout":
            raise httpx.ReadTimeout("비밀 키를 포함할 수 있는 메시지", request=request)
        if failure == "http":
            return httpx.Response(500)
        if failure == "json":
            return httpx.Response(200, text="깨진 JSON")
        data = deepcopy(WALK)
        props = data["features"][0]["properties"]
        if failure == "missing":
            del props["totalTime"]
        else:
            props["totalTime"] = {"negative": -1, "null": None, "bool": True}[failure]
        return httpx.Response(200, json=data)

    isolated(handler)
    result = run()
    walks = [i.walk for i in result.subway.items + result.bus_stops.items]
    assert sorted(w.status for w in walks) == ["ok"] * 5 + ["upstream_error"]
    failed = next(w for w in walks if w.status != "ok")
    assert failed.duration_seconds is None and failed.distance_meters is None
    assert len(result.parking.items) == 2


def test_walk_quota_and_no_route_statuses(isolated):
    def handler(request):
        if request.url.host == "dapi.kakao.com":
            return respond(request)
        return httpx.Response(429)

    isolated(handler)
    assert {i.walk.status for i in run().subway.items} == {"quota_exceeded"}
    isolated(lambda r: respond(r) if r.url.host == "dapi.kakao.com" else httpx.Response(200, json={"features": []}))
    assert {i.walk.status for i in run().subway.items} == {"no_route"}


@pytest.mark.parametrize("failure", ["http", "json", "documents", "bad_coordinate"])
def test_kakao_failure_hides_only_that_group(isolated, failure):
    def handler(request):
        if request.url.host != "dapi.kakao.com" or request.url.params["category_group_code"] != "PK6":
            return respond(request)
        if failure == "http":
            return httpx.Response(403)
        if failure == "json":
            return httpx.Response(200, text="깨진 JSON")
        if failure == "documents":
            return httpx.Response(200, json={"documents": {}})
        return httpx.Response(200, json={"documents": [doc("주차장", "nan", 127.0)]})

    isolated(handler)
    result = run()
    assert result.parking.status == "upstream_error" and result.parking.items == []
    assert result.subway.status == "ok" and result.bus_stops.status == "ok"


def test_daily_cap_counts_every_external_call_and_resets(isolated, monkeypatch):
    monkeypatch.setattr(settings, "travel_daily_cap_per_instance", 3)
    clock = [100000.0]
    monkeypatch.setattr(travel.time, "monotonic", lambda: clock[0])
    calls = []
    isolated(lambda r: (calls.append(r), respond(r))[1])
    first = run()
    assert len(calls) == 3                       # 상한을 넘어 외부로 나가지 않는다
    statuses = [first.subway.status, first.parking.status]
    statuses += [i.walk.status for i in first.subway.items + first.bus_stops.items]
    assert "quota_exceeded" in statuses
    assert all(i.walk.duration_seconds is None for i in first.bus_stops.items
               if i.walk.status == "quota_exceeded")
    clock[0] += 86400
    calls.clear()
    run()
    assert len(calls) == 3                       # 24시간 뒤 다시 센다


@pytest.mark.parametrize("point", [{"lat": 91, "lng": 127}, {"lat": 37, "lng": -181},
                                  {"lat": 37}, {"lat": True, "lng": 127}])
def test_invalid_destination_rejected_before_lookup(point):
    response = TestClient(app).post("/api/v1/travel/access", json={"destination": point})
    assert response.status_code == 422
    assert travel._calls == 0


def test_origin_based_endpoints_coexist_with_access():
    """2026-11-02 출발지 소요를 되살렸다(메모 1-4). `/access` 를 대신하지 않고 나란히 있다."""
    client = TestClient(app)
    assert client.post("/api/v1/travel/times", json={}).status_code == 422
    assert client.post("/api/v1/travel/addresses", json={}).status_code == 422
    assert client.post("/api/v1/travel/access", json={}).status_code == 422


def test_response_models_reject_numbers_on_failed_states():
    with pytest.raises(ValidationError):
        WalkTime(status="no_route", duration_seconds=0)
    with pytest.raises(ValidationError):
        WalkTime(status="ok")
    with pytest.raises(ValidationError):
        AccessGroup(status="upstream_error", radius_meters=500, items=[{
            "kind": "parking", "name": "x", "point": DEST, "straight_meters": 1, "source": "kakao_local"}])


def test_bus_stops_corrupt_file_returns_none_not_empty(monkeypatch, tmp_path):
    broken = tmp_path / "broken.json"
    broken.write_text("{ 깨짐", encoding="utf-8")
    monkeypatch.setattr(bus_stops, "_SRC", broken)
    bus_stops._load.cache_clear()
    assert bus_stops.busiest_within(37.5, 127.0, 500, 3) is None
    assert bus_stops.available() is False
    bus_stops._load.cache_clear()


# ── OSM 보행 경로(FOSSGIS OSRM 도보 서버 · TMAP 키가 없을 때 · 2026-11-10) ─────────────────────────
def osrm_table(n, durations=None, distances=None, code="Ok"):
    return {"code": code, "durations": [[d] for d in (durations or [300.0 + 60 * k for k in range(n)])],
            "distances": [[m] for m in (distances or [400.0 + 80 * k for k in range(n)])]}


def test_without_tmap_key_asks_osrm_once_for_all_stations_and_stops(isolated, monkeypatch):
    monkeypatch.setattr(settings, "tmap_app_key", "")
    calls = []

    def handler(request):
        calls.append(request)
        if request.url.host == "osrm.test":
            n = len(request.url.params["sources"].split(";"))
            return httpx.Response(200, json=osrm_table(n))
        return respond(request)

    isolated(handler)
    result = run()
    walks = [r for r in calls if r.url.host == "osrm.test" and "/table/" in r.url.path]
    assert len(walks) == 1                                       # 지하철 3 + 버스 3 을 table 한 번으로(초당 1회 이용 조건)
    req = walks[0]
    assert req.url.path.startswith("/routed-foot/table/v1/foot/")
    coords = req.url.path.rsplit("/", 1)[1].split(";")
    assert len(coords) == 7 and coords[-1] == f"{DEST['lng']:.6f},{DEST['lat']:.6f}"   # 마지막이 공실(경도,위도)
    assert req.url.params["sources"] == "0;1;2;3;4;5" and req.url.params["destinations"] == "6"
    assert req.headers["User-Agent"].startswith("PlaceOS/") and req.headers["Referer"] == "https://placeos.co.kr/"
    places = result.subway.items + result.bus_stops.items
    assert [p.walk.duration_seconds for p in places] == [300.0, 360.0, 420.0, 480.0, 540.0, 600.0]   # 순서대로 붙는다
    assert all(p.walk.source == "osrm_foot" and p.walk.status == "ok" for p in places)
    assert all(p.walk is None for p in result.parking.items)
    assert not [r for r in calls if r.url.host == "apis.openapi.sk.com"]   # 키가 없으면 TMAP 을 부르지 않는다


def test_osrm_results_are_cached_so_a_repeat_lookup_does_not_ask_again(isolated, monkeypatch):
    monkeypatch.setattr(settings, "tmap_app_key", "")
    calls = []

    def handler(request):
        calls.append(request)
        if request.url.host == "osrm.test":
            return httpx.Response(200, json=osrm_table(len(request.url.params["sources"].split(";"))))
        return respond(request)

    isolated(handler)
    first = run()
    second = run()
    assert len([r for r in calls if r.url.host == "osrm.test" and "/table/" in r.url.path]) == 1
    assert [p.walk for p in second.subway.items] == [p.walk for p in first.subway.items]


@pytest.mark.parametrize("failure,status", [("http", "upstream_error"), ("code", "upstream_error"), ("json", "upstream_error"),
                                            ("negative", "upstream_error"), ("429", "quota_exceeded")])
def test_osrm_failure_keeps_places_and_never_fabricates_time(isolated, monkeypatch, failure, status):
    monkeypatch.setattr(settings, "tmap_app_key", "")

    def handler(request):
        if request.url.host != "osrm.test":
            return respond(request)
        n = len(request.url.params["sources"].split(";"))
        if failure == "http":
            return httpx.Response(502)
        if failure == "429":
            return httpx.Response(429)
        if failure == "json":
            return httpx.Response(200, text="깨진 JSON")
        if failure == "code":
            return httpx.Response(200, json=osrm_table(n, code="NoTable"))
        return httpx.Response(200, json=osrm_table(n, durations=[-1.0] * n))

    isolated(handler)
    result = run()
    places = result.subway.items + result.bus_stops.items
    assert {p.walk.status for p in places} == {status}
    assert all(p.walk.duration_seconds is None and p.walk.distance_meters is None for p in places)
    assert all(p.straight_meters > 0 for p in places) and len(result.parking.items) == 2
    assert not travel._walk_cache                                 # 실패는 캐시에 남기지 않는다


def test_osrm_unreachable_pair_is_no_route_not_zero(isolated, monkeypatch):
    monkeypatch.setattr(settings, "tmap_app_key", "")

    def handler(request):
        if request.url.host != "osrm.test":
            return respond(request)
        n = len(request.url.params["sources"].split(";"))
        return httpx.Response(200, json=osrm_table(n, durations=[None] + [300.0] * (n - 1),
                                                   distances=[None] + [400.0] * (n - 1)))

    isolated(handler)
    walks = [p.walk for p in run().subway.items]
    assert walks[0].status == "no_route" and walks[0].duration_seconds is None
    assert {w.status for w in walks[1:]} == {"ok"}


def test_osrm_rate_limit_backs_off_instead_of_queueing_long(isolated, monkeypatch):
    monkeypatch.setattr(settings, "tmap_app_key", "")
    monkeypatch.setattr(travel, "_osrm_next", travel.time.monotonic() + 60)   # 이미 1분 줄이 섰다
    seen = []
    isolated(lambda r: (seen.append(r), respond(r))[1])
    places = run().subway.items
    assert {p.walk.status for p in places} == {"quota_exceeded"}
    assert not [r for r in seen if r.url.host == "osrm.test"]      # 이용 조건(초당 1회)을 넘겨 부르지 않는다


# ── 출구와 걸어오는 길(2026-12-27) ──

def write_exits(rows):
    subway_exits._SRC.write_text(json.dumps({"fields": ["lat", "lng", "ref"], "exits": rows}), encoding="utf-8")
    subway_exits._load.cache_clear()


EXITS = [[37.5170, 127.0207, "5"], [37.5162, 127.0210, "8"],   # 신사역 둘레
         [37.5262, 127.0284, "2"]]                               # 압구정역 둘레 · 학동역은 출구 자료 없음


def leg(*steps):
    return {"steps": [{"name": name, "distance": meters, "maneuver": {"type": kind, "bearing_after": bearing}}
                      for kind, name, meters, bearing in steps]}


LEG = leg(("depart", "월드컵로", 22, 144), ("continue", "월드컵로13길", 221, 254), ("turn", "월드컵로17길", 94, 198),
          ("arrive", "월드컵로17길", 0, 0))


def osrm(request, seconds=lambda lng_lat: 300.0, route_status=200):
    """table 은 출발 좌표마다 seconds 를, route 는 출발지마다 LEG(돌아가는 구간 포함 2n-1)를 돌려준다."""
    coords = request.url.path.rsplit("/", 1)[1].split(";")
    if "/route/" in request.url.path:
        if route_status != 200:
            return httpx.Response(route_status)
        return httpx.Response(200, json={"code": "Ok", "routes": [{"legs": [LEG] * (len(coords) - 1)}]})
    times = [seconds(c) for c in coords[:-1]]
    return httpx.Response(200, json=osrm_table(len(times), durations=times, distances=times))


def osrm_only(monkeypatch, isolated, **kw):
    monkeypatch.setattr(settings, "tmap_app_key", "")
    calls = []
    isolated(lambda r: (calls.append(r), osrm(r, **kw) if r.url.host == "osrm.test" else respond(r))[1])
    return calls


def test_subway_walks_from_the_fastest_exit_in_the_same_table_request(isolated, monkeypatch):
    write_exits(EXITS)
    # 8번 출구(127.021000)가 5번보다 빠르다 · 역 대표 좌표가 더 빨라도 출구를 안다면 출구에서 잰다
    times = {"127.021000,37.516200": 200.0, "127.020700,37.517000": 260.0, "127.020500,37.516500": 100.0}
    calls = osrm_only(monkeypatch, isolated, seconds=lambda c: times.get(c, 300.0))
    result = run()
    sinsa, apgujeong, hakdong = result.subway.items
    assert (sinsa.exit_ref, sinsa.walk.duration_seconds) == ("8", 200.0)
    assert sinsa.straight_meters == bus_stops.haversine_m(DEST["lat"], DEST["lng"], 37.5162, 127.0210)
    assert apgujeong.exit_ref == "2" and hakdong.exit_ref is None and hakdong.walk.status == "ok"
    assert all(p.exit_ref is None for p in result.bus_stops.items)
    assert len([r for r in calls if "/table/" in r.url.path]) == 1


def test_guides_come_from_one_route_request(isolated, monkeypatch):
    calls = osrm_only(monkeypatch, isolated)
    result = run()
    routes = [r for r in calls if "/route/" in r.url.path]
    assert len(routes) == 1
    coords = routes[0].url.path.rsplit("/", 1)[1].split(";")
    assert len(coords) == 12 and set(coords[1::2]) == {f"{DEST['lng']:.6f},{DEST['lat']:.6f}"}   # o1;d;o2;d;…
    assert routes[0].url.params["steps"] == "true" and routes[0].url.params["continue_straight"] == "false"
    for place in result.subway.items + result.bus_stops.items:
        assert [(s.turn, s.name, s.meters) for s in place.guide] == [
            ("start", "월드컵로", 22), ("right", "월드컵로13길", 221), ("left", "월드컵로17길", 94)]
    assert all(p.guide == [] for p in result.parking.items)
    run()
    assert len([r for r in calls if "/route/" in r.url.path]) == 1      # 24시간 캐시


@pytest.mark.parametrize("status", [429, 502])
def test_guide_failure_keeps_walk_times(isolated, monkeypatch, status):
    osrm_only(monkeypatch, isolated, route_status=status)
    places = run().subway.items
    assert all(p.walk.status == "ok" and p.guide == [] for p in places)
    assert not travel._guide_cache


def test_tmap_asks_only_the_nearest_exit(isolated):
    write_exits(EXITS)
    calls = []
    isolated(lambda r: (calls.append(r), respond(r))[1])
    sinsa = run().subway.items[0]
    tmap = [json.loads(r.content) for r in calls if r.url.host == "apis.openapi.sk.com"]
    assert len(tmap) == 6 and sinsa.exit_ref == "5"          # 5번이 직선으로 더 가깝다
    assert (tmap[0]["startY"], tmap[0]["startX"]) == (37.5170, 127.0207)


def test_guide_merges_short_pieces_and_keeps_at_most_four():
    # 첫 토막이 짧으면 다음에 붙고, 횡단보도 같은 짧은 토막은 앞에 붙는다
    steps = leg(("depart", "월드컵로", 8, 90), ("turn", "", 100, 0), ("turn", "", 6, 90), ("turn", "망원로", 50, 270),
                ("new name", "포은로", 40, 272), ("arrive", "", 0, 0))["steps"]
    assert [(s.turn, s.name, s.meters) for s in travel._simplify(steps)] == [
        ("start", "", 114), ("left", "망원로", 50), ("straight", "포은로", 40)]
    zigzag = leg(*[("turn", f"길{i}", 100 - i, 90 * (i % 2)) for i in range(7)])["steps"]
    short = travel._simplify(zigzag)
    assert len(short) == 4 and sum(s.meters for s in short) == sum(100 - i for i in range(7))
    assert short[0].turn == "start"


def test_exit_gold_missing_or_broken_is_empty(tmp_path, monkeypatch):
    monkeypatch.setattr(subway_exits, "_SRC", tmp_path / "broken.json")
    subway_exits._load.cache_clear()
    assert subway_exits.around(37.5, 127.0, 300) == []
    (tmp_path / "broken.json").write_text("{", encoding="utf-8")
    subway_exits._load.cache_clear()
    assert subway_exits.around(37.5, 127.0, 300) == []
