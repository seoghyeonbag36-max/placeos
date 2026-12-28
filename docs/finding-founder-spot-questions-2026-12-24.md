# 발견 — 창업자에게 「층 · 대로변 · 같은 업종 폐업 이력」을 물어도 되나 (2026-12-24)

> 사용자 요청(12-24): 창업자 경로에 선호하는 건물 조건 세 가지를 더해도 되는지 **검증**.
> 같은 날 뒤에 구현 지시가 나와 만들었다 → [결정 문서](decision-founder-spot-conditions-2026-12-24.md). 이 문서는 만들기 전에 잰 것이다.
> 대상은 창업자 경로가 견주는 서울 81곳이다. 숫자는 낡는다 — 인용하기 전에 부록 스크립트를 다시 돌린다.

## 0. 판정

| 항목 | 판정 | 결정적인 근거 |
|---|---|---|
| 층 (1층 / 2층 이상) | **물어도 된다** | 81곳 모두 층 자료가 있고, 품목 73개 중 34개는 1층 비율이 25~75%라 답이 실제로 갈린다 |
| 대로변 여부 | **조건부로 된다** | 빈 층의 99.9%에 도로 접면이 붙는다. 다만 자료가 Bronze 에만 있고, 월세 추정은 대로변을 반영하지 않는다 |
| 같은 업종 폐업 이력 | **질문으로는 넣지 않는다** | 품목 33개는 폐업 자료가 없고, 지번 단위로 보면 약 80%가 다른 층의 폐업이다. 자리 상세에 사실로 보여 준다 |

셋 다 **상권의 순서에는 넣지 않는다**(§4). 거르는 조건으로도 쓰지 않고, 맞는 자리를 앞에 세운다(§5).

## 1. 층

- 고유 빈 층 12,896곳은 1층 2,223 · 2층 이상 10,673 · **지하 0** 이다. 지하는 자료에 없으므로 「1층 아님」이 아니라 「2층 이상」으로 묻는다. 지하 비율이 20%를 넘는 품목은 노래방(28%)뿐이다.
- 1층은 확정이 1,070곳(48%)이고 나머지는 추정이다. 2층 이상은 9,260곳(87%)이 확정이다. 빈 층 판정의 현장 라벨은 아직 0/458 이다.
- 품목별 1층 비율은 1%(정신과)에서 95%(편의점)까지 벌어진다. 커피 81% · 한식 80% · 미용실 58% · PC방 49% · 옷 37%.
- 같은 것을 이미 세 곳에서 따로 묻는다: 빈 자리 목록의 「1층」 칩(`flow/screens/Space.tsx`), Page 의 층 거르기(`pages/MapShell.tsx`), 입점 희망서의 「희망 층」(`flow/screens/Brief.tsx` · 키 `first` / `upper` / `basement`). 새 답은 이 키를 쓰고 세 곳에 이어 준다.

## 2. 대로변

- 「대로변」 = 필지의 도로 접면이 `광대*`(광대로한면 · 광대소각 · 광대세각). 빈 층 12,896곳 중 대로변 3,433(27%) · 중로 2,385 · 그 밖 7,067 · 모름 11.
- 도로명주소로 대조했다: 대로변 필지 5,643곳 중 주소가 「…길」인 것은 4.2%, 그 밖 필지는 92.4%다. 중로는 46.8%라 어느 쪽이라고 부르기 어렵다 → 「대로변」에 넣지 않는다.
- 업종마다 답이 갈린다(상가정보 가게 106,861곳의 대로변 비율): 술집 19% · 음식점 26% · 미용 32% · 카페 34% · 옷·잡화 54% · 약국 59% · 병·의원 75%. 품목으로는 11~90%.
- 같은 상권 안에서 대로변 필지의 공시지가 중앙값은 그 밖 필지의 **1.8배**다(77곳의 중앙값). 화면의 월세 추정은 상권 기준 임대료 × 층 계수라 이 차이가 들어 있지 않다 → 대로변을 고른 사람에게 「월세 추정은 대로변을 반영하지 않아요」를 같이 보인다.
- 한계: 접면은 **필지**의 성질이라 가게 문이 큰길 쪽인지는 모른다. 대로변 빈 층의 57%(1,963)는 모퉁이 필지이고 14%(479)는 한 지번에 건물이 둘 이상이다.

## 3. 같은 업종 폐업 이력

「그 자리에서 같은 업종이 닫은 적이 있나」로 읽었다. (창업자 본인의 폐업 경험이라는 뜻이면 자리 추천과 이어지지 않고, 창업자 평가를 금지한 직거래 규칙과 부딪힌다.)

- **자료가 없는 품목이 많다.** 폐업을 품목 단위로 알 수 있는 것은 31개, 더 넓은 업종으로만 아는 것이 9개, 자료가 없는 것이 33개다(가게 수로 59 / 7 / 34%). 옷·잡화와 전시·공연은 전 품목, 학원은 태권도 같은 도장만 빼고 전부 없다. 여기서 「이력 없음」은 거짓이 된다.
- **층이 맞지 않는다.** 인허가 이력은 지번 단위다. 5년 안에 같은 분야 폐업이 있는 지번의 빈 층 가운데, 바로 그 층의 폐업인 것은 음식점 18% · 카페 19% · 술집 20% · 미용 17%다(층을 다 아는 것만).
- **층까지 맞추면 거의 비어 있다.** 5년 안 같은 층 · 같은 분야 폐업이 있는 빈 층은 음식점 3.0% · 카페 1.3% · 미용 0.8%, 빈 1층만 보면 6.5% · 3.6% · 0.7%다. 「없는 곳」을 골라도 목록이 거의 달라지지 않는다.
- **폐업은 실패와 같지 않다.** 2016~2024년 6월에 닫은 음식점의 56%는 5년 넘게 영업했다. 층을 아는 음식점 폐업의 41%는 1년 안에 같은 층에 음식점이 다시 들어왔다.
- **건물주가 두 번째 사용자다.** 묻는 순간 그 건물에 「폐업 자리」라는 이름표가 붙는다.
- 이력은 지도의 건물 상세와 3D 트윈에 이미 「지번 단위 · 층 불명」으로 나온다(`components/twin/HistoryTimeline.tsx`). 흐름의 자리 상세에는 아직 없다 → 묻지 말고 거기에 **사실로** 보인다.
- 이력과 그 뒤 성과의 관계는 공개 저장소인 이곳에 적지 않는다.

## 4. 상권의 순서에는 넣지 않는다

층과 대로변은 자리의 성질이지 상권의 성질이 아니다. 2층 이상 빈 자리는 81곳 모두, 1층은 80곳에 있다. 조건 하나를 더 넣고 앞 10곳이 몇 곳 바뀌는지를 품목 × 손님 × 시간 150조합으로 쟀다.

| 더 넣은 값 | 상권 건물 수와 순위상관 | 앞 10곳 중 바뀐 수 |
|---|---|---|
| 무작위 값 12벌 | — | 3.69 (3.21~4.29) |
| 빈 1층 수 | +0.82 | 3.32 |
| 빈 2층 이상 수 | +0.82 | 3.51 |
| 빈 층 중 대로변 비율 | −0.08 | 3.59 |
| 빈 1층 · 대로변 수 | +0.65 | 3.45 |

빈 층 수는 「큰 상권인가」를 다시 재는 값이고, 어느 값이든 순서를 무작위 값만큼 흔든다.

## 5. 거르지 말고 앞에 세운다

| 조합 | 상권당 중앙 (전체 / 확정만) | 한 곳도 없는 상권 | 5곳이 안 되는 상권 |
|---|---|---|---|
| 1층 · 대로변 | 6 / 2 | 8 / 21 | 32 / 64 |
| 1층 · 안쪽 | 13 / 6 | 1 / 2 | 10 / 29 |
| 2층 이상 · 대로변 | 35 / 31 | 3 / 3 | 7 / 8 |
| 2층 이상 · 안쪽 | 70 / 62 | 0 / 0 | 0 / 0 |

## 6. 권하는 모양 (승인 전)

- 「상권 종류」 다음, 「맞춤 상권」 앞에 **한 화면** — 층(1층 / 2층 이상 / 상관없어요)과 대로변(대로변 / 안쪽 / 상관없어요). 첫 값은 둘 다 「상관없어요」. 고른 품목의 실제 1층 · 대로변 비율을 참고로 보인다.
- 맞춤 상권 줄마다 「조건에 맞는 빈 층 N곳(확정 M)」. 조합별 수를 응답에 늘 실으면 답을 서버로 보내지 않아도 된다.
- Page 와 빈 자리 목록은 맞는 자리를 먼저 세우고, 입점 희망서의 희망 층을 채운다.
- 폐업 이력은 자리 상세에 내 업종만 도드라지게 · 「지번 단위 · 층 모름」 · 자료 없는 품목은 「자료 없음」.
- 같이 고칠 것: 접도 Gold 와 `.gitignore` 예외 · `privacy.html`(브라우저에 두는 답 목록) · 결정 문서 · HISTORY. PPPP 화면 · 레일 · 진입로는 그대로다. 서울 밖은 접도가 없어 묻지 않는다.

## 7. 같이 찾은 것 — 「직전」 표시가 틀렸다

`vacant_floor_units.json` 의 `was` 는 그 층의 앞 가게가 아니라 **건물 주업종**이다(`build_page_master.py` 가 영업 중인 가게가 가장 많은 행의 업종을 싣는다). 지번 6,578곳 가운데 층마다 값이 다른 곳은 0 이다. 그런데 세 곳이 이것을 직전 업종이라고 적는다(`main` 기준): 창업자 빈 자리 목록 `flow/screens/Space.tsx:191` 「직전 …」 · 건물주 진단 `flow/screens/Owner.tsx:335` 「직전 업종」 · 지도 Page 의 유닛 카드 `pages/PageDashboard.tsx:709` 「前 …」. 3D 트윈과 후보 비교는 이미 「직전 업종이 아닙니다」라고 적고 있다.

## 8. 확인하지 못한 것

- `광대*` = 폭 25m 이상이라는 정의는 [비공식 위키](https://xn--989a00af8jnslv3dba.com/wiki/표준지)에서만 확인했다. 화면에 폭을 적으려면 국토교통부 조사 지침 원문을 먼저 본다.
- 창업자가 이 질문에 어떻게 답하고 어디서 떠나는지는 재지 않는다(퍼널 계측 없음).
- 접도는 2026-11-18 에 서울만 모은 것이다.

## 부록 — 재현

저장소 루트에서 `PYTHONIOENCODING=utf-8 python probe1.py`(약 13초 · §1 · §2 · §5 · §7) · `probe2.py`(약 12초 · §4). 읽기만 한다. §3 은 `data/bronze/<거점>/<날짜>/licensing_biz.json` 을 `build_building_history.address_codes` · `address_pnu` 로 지번에 붙이고 주소에 적힌 층을 읽어 셌다(기준일 2026-10-11).

`probe1.py`

```python
import collections as C, glob, json, re, statistics as st, sys
from pathlib import Path
sys.path[:0] = [".", "apps/backend"]
from app.services import district_match as dm
from data.collectors.vworld_landchar import road_group
J = lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
H = [h["id"] for h in dm._table()]          # 창업자 경로가 견주는 81곳
road, price = {}, {}
for p, v in J("data/bronze/landchar/landchar_seoul.json")["parcels"].items():
    y = v["v"]["y"] if "v" in v else []
    r, w = [x[1] for x in y if x[1]], [x[2] for x in y if x[2]]
    if r and r[-1] != "지정되지않음": road[p] = road_group(r[-1])
    if w: price[p] = w[-1]
per = {h: J(f"data/gold/{h}/vacant_floor_units.json")["units"] for h in H}
U = list({u["id"]: u for us in per.values() for u in us}.values())
big = lambda u: road.get(u["pnu"]) == "대로변"
sure = lambda u: u["certainty"] == "confirmed"
print("상권", len(H), "· 빈 층", len(U), "· 접도", dict(C.Counter(road.get(u["pnu"], "미상") for u in U)))
for n, f in (("1층", lambda u: u["floor"] == 1), ("2층 이상", lambda u: u["floor"] > 1), ("지하", lambda u: u["floor"] < 1)):
    s = [u for u in U if f(u)]; print(n, len(s), "· 확정", sum(map(sure, s)))
for n, f in (("1층 · 대로변", lambda u: u["floor"] == 1 and big(u)), ("1층 · 안쪽", lambda u: u["floor"] == 1 and not big(u)),
             ("2층 이상 · 대로변", lambda u: u["floor"] > 1 and big(u)), ("2층 이상 · 안쪽", lambda u: u["floor"] > 1 and not big(u))):
    for m, g in (("전체", lambda u: True), ("확정만", sure)):
        v = [sum(f(u) and g(u) for u in us) for us in per.values()]
        print(n, m, "· 상권당 중앙", st.median(v), "· 0곳", v.count(0), "· 5곳 미만", sum(x < 5 for x in v))
W = C.defaultdict(set)
for u in U: W[u["pnu"]].add(u["was"])
print("지번", len(W), "· 층마다 was 가 다른 지번", sum(len(x) > 1 for x in W.values()))
R = []                                      # 같은 상권 안 공시지가 중앙값 비
for h in H:
    g = C.defaultdict(list)
    for p in {f["properties"]["pnu"] for f in J(f"data/gold/{h}/page_building_master.geojson")["features"]}:
        if p in road and p in price: g[road[p]].append(price[p])
    if min(len(g["대로변"]), len(g["그외"])) >= 10: R.append(st.median(g["대로변"]) / st.median(g["그외"]))
print("공시지가 대로변/그외", len(R), "곳 · 중앙", round(st.median(R), 2))
A = {}                                      # 도로명주소의 도로 이름
for h in H:
    for f in glob.glob(f"data/bronze/{h}/*/bldg_flr_raw.json"):
        for p, rows in J(f).items():
            for r in rows if isinstance(rows, list) else []:
                if a := str(r.get("newPlatPlc") or "").strip(): A.setdefault(p, a); break
RD = re.compile(r"([가-힣A-Za-z0-9·]+?(?:대로|로|길))(?=\s|지하|$)")
T = C.Counter((road[p], m[-1].endswith("길")) for p, a in A.items() if p in road and (m := RD.findall(re.sub(r"\(.*?\)", "", a))))
for g in ("대로변", "중로", "그외"): print(g, "필지", T[g, True] + T[g, False], "· 주소가 「…길」", f"{T[g, True] / (T[g, True] + T[g, False]):.1%}")
cat = dm._catalog(); of = {c: k for k, i in cat.items() for c in i["codes"]}
seen, item, ind = set(), C.defaultdict(C.Counter), C.defaultdict(C.Counter)
import gzip
for h in H:
    d = json.load(gzip.open(f"data/gold/{h}/stores_lite.json.gz", "rt", encoding="utf-8")); ix = {k: i for i, k in enumerate(d["fields"])}
    for r in d["rows"]:
        p, k = str(r[ix["lno"]] or ""), of.get(r[ix["scls"]]); key = (r[ix["name"]], p, r[ix["scls"]], r[ix["floor"]])
        if k and p in road and key not in seen: seen.add(key); item[k][road[p] == "대로변"] += 1; ind[cat[k]["industry"]][road[p] == "대로변"] += 1
sh = lambda c: c[True] / (c[True] + c[False])
s = sorted(map(sh, item.values())); print("가게", len(seen), "· 품목별 대로변 비율 최저/최고", f"{s[0]:.0%} / {s[-1]:.0%}", {k: f"{sh(c):.0%}" for k, c in sorted(ind.items(), key=lambda x: sh(x[1]))})
F = sorted(v["floors"]["first"] / sum(v["floors"][x] for x in ("first", "upper", "basement")) for v in dm._counts()["items"].values())
print("품목별 1층 비율 최저/중앙/최고", f"{F[0]:.0%} / {F[len(F) // 2]:.0%} / {F[-1]:.0%}", "· 25~75%", sum(.25 <= x < .75 for x in F), "/", len(F))
```

`probe2.py`

```python
import itertools, json, random, statistics as st, sys
from pathlib import Path
sys.path[:0] = [".", "apps/backend"]
from app.schemas.founder import DistrictMatchIn
from app.services import district_match as dm
from data.collectors.vworld_landchar import road_group
J = lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
big = {p for p, v in J("data/bronze/landchar/landchar_seoul.json")["parcels"].items()
       if (r := [x[1] for x in (v["v"]["y"] if "v" in v else []) if x[1]]) and r[-1] != "지정되지않음" and road_group(r[-1]) == "대로변"}
ids = [h["id"] for h in dm._table()]; V = {k: {} for k in ("빈 1층 수", "빈 2층 이상 수", "빈 층 중 대로변 비율", "빈 1층 · 대로변 수")}; size = {}
for i in ids:
    U = J(f"data/gold/{i}/vacant_floor_units.json")["units"]; one = [u for u in U if u["floor"] == 1]
    size[i] = len(J(f"data/gold/{i}/page_building_master.geojson")["features"])
    V["빈 1층 수"][i], V["빈 2층 이상 수"][i] = len(one), len(U) - len(one)
    V["빈 층 중 대로변 비율"][i] = sum(u["pnu"] in big for u in U) / len(U); V["빈 1층 · 대로변 수"][i] = sum(u["pnu"] in big for u in one)
orig = dm._conditions
who = [dict(ages=a, gender=g, peaks=p) for a, g, p in itertools.product((["20", "30"], ["40", "50"], ["60"]), (None, "female"), (["11_14"], ["17_21"]))]
bodies = [DistrictMatchIn(item=k, visit="destination", **c) for k in list(dm._catalog())[::3] for c in who[::2]]
def tops(x=None):                            # x = 상권마다 값 하나 → 조건 하나를 더 넣고 다시 세운 순서
    dm._conditions = orig if x is None else lambda b: orig(b) + [({"key": "x", "label": "x", "unit": "pct", "want": "high", "band": None}, lambda r: x.get(r["id"]))]
    try: return [[d["id"] for d in dm.match(b)["districts"]] for b in bodies]
    finally: dm._conditions = orig
base = tops(); moved = lambda x: st.mean(10 - len(set(a[:10]) & set(b[:10])) for a, b in zip(base, tops(x)))
noise = [moved({i: r.random() for i in ids}) for r in map(random.Random, range(12))]
print("조합", len(bodies), "· 무작위 값을 넣으면 앞 10곳 중", round(st.mean(noise), 2), f"곳이 바뀐다({min(noise):.2f}~{max(noise):.2f})")
def rank(x): s = sorted(x.values()); return [s.index(x[i]) + s.count(x[i]) / 2 for i in ids]
for k, x in V.items(): print(k, "· 상권 건물 수와 순위상관", round(st.correlation(rank(x), rank(size)), 2), "· 앞 10곳 중", round(moved(x), 2), "곳")
```
