# 발견 — 창업자에게 더 물을 것 · 자리 상세에 더 보일 것 (2026-12-24)

> 사용자 요청(12-24): 층 · 대로변 질문과 폐업 이력 표시 말고 **더할 만한 항목이 있는지 검증**.
> 같은 날 뒤에 구현 지시가 나와 만들었다 → [결정 문서](decision-founder-spot-conditions-2026-12-24.md). 이 문서는 만들기 전에 잰 것이라 §4 의 오류는 이미 고쳤다.
> 앞 문서: [층 · 대로변 · 같은 업종 폐업 이력](finding-founder-spot-questions-2026-12-24.md). 대상은 같은 서울 81곳, 빈 층 12,896곳이다.
> 숫자는 낡는다 — 인용하기 전에 부록 스크립트를 다시 돌린다.

## 0. 판정

| 항목 | 어디에 | 판정 | 결정적인 근거 |
|---|---|---|---|
| 필요 면적 | 질문 | **더한다** | 업종을 알아도 면적의 10%만 설명된다. 물어야만 안다 |
| 월세 상한 | 질문 | **되살린다** (면적과 같이) | 옛 경로에 있던 질문인데 새 경로에서 빠졌다. 면적과 묶으면 상권이 갈린다 |
| 승강기 | 질문 (「2층 이상」을 고른 사람만) | **조건부** | 대로변만큼 답이 갈리지만 자료가 Bronze 에만 있다 |
| 업종별 법적 제한 넷 | 자리 상세의 입점 점검 | **더한다** | 빈 층의 45%가 학교 보호구역 안인데 지금 점검은 이것을 보지 못한다(§4) |
| 층 전체 면적과 내 면적 | 자리 상세 | **더한다** | 빈 층 면적은 층 전체다. 빈 1층의 25~59%가 커피 · 분식 가게 대부분보다 크다 |
| 건물 종류 · 모퉁이 · 역 거리 · 준공 연도 · 주차 등 | — | **넣지 않는다** | 갈리지 않거나, 이미 보이거나, 다른 항목과 겹친다(§5) |

## 1. 필요 면적과 월세 상한

- **면적은 업종으로 못 맞힌다.** 상권 안 건물에서 영업 중인 가게 45,234곳의 소재지면적을 보면 업종이 설명하는 몫은 10%다. 같은 업종 안에서도 면적의 90% 지점이 10% 지점의 5~11배다.

| 업종 | 중앙 (평) | 10~90% | 빈 1층(층 전체)이 이 업종 90%보다 큰 비율 |
|---|---|---|---|
| 분식 | 11.2 | 4.8~28.4 | 59% |
| 미용실 | 13.6 | 5.5~49.3 | 28% |
| 커피 | 14.5 | 4.7~52.6 | 25% |
| 치킨 | 16.4 | 7.0~34.3 | 47% |
| 한식 | 20.6 | 7.5~56.2 | 22% |
| 헬스장 | 70.2 | 31.0~215.5 | 0% |

- **빈 층 면적은 층 전체다.** 1층 중앙 33평(10~90% 13~84), 2층 이상 38평. 15평이 필요한 사람에게는 「나눠 쓸 수 있나」가 먼저다.
- **월세 상한만 물으면 「작은 층 고르기」가 된다.** 같은 상권 · 같은 층 구분 안에서 추정 월세와 면적의 순위상관이 0.96 이다. 300만원까지로 걸면 빈 1층은 17%만 남는데, 15평만 쓴다고 보면 58%다.
- **둘을 묶으면 상권이 갈린다.** 층 · 대로변은 어느 상권에나 있어 상권을 못 가르지만(앞 문서 §4) 이것은 가른다. 1층 평당 추정 월세는 상권에 따라 8.1~50.3만원이라 20평이면 162~1,006만원이다.

| 1층 필요 면적 | 300만원 안에 드는 상권 | 500만원 안 | 1,000만원 안 |
|---|---|---|---|
| 10평 | 77 / 81 | 80 | 81 |
| 20평 | 36 / 81 | 75 | 80 |
| 30평 | 3 / 81 | 40 | 80 |

- 지금 새 경로(`#/start` → … → `#/matched`)는 둘 다 묻지 않고, 지도 Page 의 거르기에도 없다. 옛 경로의 `#/rent-cap`(300 · 500 · 1,000만원)은 `flow/screens/Space.tsx` 에 남아 있어 다시 쓸 수 있다. 입점 희망서는 층 · 면적 · 월세 상한을 필수로 묻는다.
- 한계: 평당 월세는 이웃 상권이 같은 통계를 나눠 써서 81곳 중 서로 다른 값이 48개다. 대로변 차이도 들어 있지 않다.

## 2. 승강기

- 2층 이상 빈 층 가운데 승강기가 있는 곳은 2층 28% · 3층 34% · 4층 이상 59%, 상권마다 중앙 42곳 있음 / 65곳 없음이다. 건축물대장 표제부는 빈 층 전부에 붙는다.
- 품목마다 답이 갈리는 정도(Cramér V)는 0.34 로 대로변(0.32)과 같다. 2층 이상 가게 가운데 승강기 건물에 있는 비율은 병·의원 64% · 학원 41% · 미용 38% · 음식점 32% · 술집 24%다.
- 주차 5대 이상(φ 0.55), 1997년 이후 준공(φ 0.55)과 겹친다. 셋 중 하나만 묻는다면 창업자가 바로 답할 수 있는 승강기다.

## 3. 업종별 법적 제한 — 자리 상세의 입점 점검에

모두 「계약한 뒤에 알면 늦는」 것이다. 지금 점검은 건축물대장 용도와 용도지역만 보고, 개별 법령은 없다고 적어 둔다.

| 제한 | 걸리는 품목 | 빈 층에서 얼마나 | 자료 |
|---|---|---|---|
| 학교 보호구역 | 유흥주점 · 노래방 · PC방 · 오락실 · 모텔 · 호텔 | 45% (5,792곳) · 상권마다 0~100% | 이미 Gold 에 있다 |
| 소방 완비증명 | 음식점 · 카페 · 술집 | 2층 이상의 63%가 층 전체 100㎡ 이상 | 계산만 하면 된다 |
| 담배소매인 거리 | 편의점 | 빈 1층의 50%가 기존 소매인 50m 안, 90%가 100m 안 | Bronze 에 있다 |
| 유해업소와 같은 건물 | 학생을 가르치는 학원 | 6.9% | 이미 Gold 에 있다 |

- **학교 보호구역.** 학교 출입문 50m(절대), 학교 경계 200m(상대) 안에서는 유흥 · 단란주점, 노래연습장, PC방 · 게임장, 숙박업(가족호텔 등 일부 제외)을 할 수 없다. 상대보호구역은 교육청 심의를 거쳐 풀릴 수 있고, 노래연습장과 PC방은 유치원 · 대학 때문에 정한 구역이면 빠진다([교육환경 보호에 관한 법률 제8조 · 제9조 · 제16조](https://www.nepla.ai/law/%EA%B5%90%EC%9C%A1%ED%99%98%EA%B2%BD-%EB%B3%B4%ED%98%B8%EC%97%90-%EA%B4%80%ED%95%9C-%EB%B2%95%EB%A5%A0) · [법제처 생활법령 표](https://www.easylaw.go.kr/CSA/template/hwp/csm/1138/4-1-2-10/parsed/content.view.html)). 빈 층은 상대 4,523 · 절대 423 · 구분 없이 「교육환경보호구역」 846곳이다. 이 여섯 품목으로 지금 영업 중인 가게도 33%는 구역 안에 있다(전체 가게는 45%). 그래서 「금지」가 아니라 「교육지원청에 확인」으로 적는다.
- **소방 완비증명.** 음식점 · 카페 · 제과점은 영업장이 100㎡(지하 66㎡) 이상이면 다중이용업이고, 1층처럼 바깥 지면과 바로 이어지는 곳은 빠진다([시행령 제2조를 인용한 법제처 해석례](https://www.law.go.kr/LSW/expcInfoP.do?expcSeq=338067&mode=2)). 대상이면 안전시설을 갖추고 [소방서의 현장 확인을 거쳐 완비증명](http://fire.seoul.go.kr/jungbu/pages/cnts.do?id=862)을 받아야 한다. 지금 2층 이상에서 영업하는 음식점류 6,804곳의 43%가 100㎡ 이상이다. 필요 면적을 물으면 이 줄을 자리마다 계산할 수 있다.
- **담배소매인 거리.** 소매인 사이는 50m 이상이고 구체적인 거리는 구청장이 정한다. 서초구는 100m 다([법제처 생활법령](https://www.easylaw.go.kr/CSA/template/hwp/csm/908/3-2-4-11/parsed/content.view.html)). 서울시는 2018년에 100m 를 권고하면서 담배가 편의점 매출의 40% 이상이라고 밝혔다([서울시](https://news.seoul.go.kr/economy/archives/500839)).
- **유해업소와 같은 건물.** 학교교과교습학원은 유흥주점 · 노래방 · 숙박업소 등과 같은 건물에 둘 수 없다. PC방은 제외됐다. 연면적 1,650㎡ 이상 건물은 같은 층 20m, 바로 위아래 층 6m 안만 막는다([학원법 제5조](https://www.nepla.ai/law/학원의-설립ㆍ운영-및-과외교습에-관한-법률)). 그런 업소가 있는 건물의 빈 층은 6.9%이고, 그중 80%가 1,650㎡ 미만이다.

## 4. 지금 입점 점검이 잘못 말하는 곳

`services/use_check.py` 를 구역 안 3,017필지에 그대로 돌렸다.

- **유흥주점**을 골라도 「술집 = 일반음식점」 기준으로 답한다. 층의 대장 용도가 일반음식점이면 구역 안 956필지에서 「대장상 가능」이 나온다. 「단란주점 · 유흥주점은 이 점검 밖」이라는 말은 접힌 「점검 항목 전부 · 출처」 안에만 있다.
- **노래방 · PC방**은 헬스장(체력단련장) 기준으로 답한다. 노래연습장과 단란주점의 행위제한은 이미 Gold 에 받아 두고 쓰지 않는다.
- **모텔 · 호텔**은 구역 안 1,001필지에서 「이 행위를 막거나 조건을 다는 행이 없습니다」라고 적는다(접힌 상세).
- 원인은 둘이다. 토지이음은 세 구역에 대해 행을 하나도 돌려주지 않는데 코드는 빈 목록을 「규정 없음」으로 센다. 그리고 새 경로는 품목 73개를 묻지만 점검은 업종 12개로만 받는다.

## 5. 넣지 않는 것

| 후보 | 이유 |
|---|---|
| 건물 종류 | 빈 층의 92%가 근린생활시설이라 고를 것이 없다 |
| 모퉁이 | 빈 층의 66%가 모퉁이 필지이고, 품목이 답을 거의 못 가른다(V 0.08) |
| 역 거리 | V 0.17. 건물 상세에 이미 역 · 정류장 도보 시간이 있다 |
| 준공 연도 | V 0.16. 승강기와 겹치고, 3D 트윈에 사용승인일이 있다 |
| 주차 | 승강기와 겹친다. 대장의 대수는 건물 전체라 내 몫을 모른다 |
| 같은 건물의 같은 품목 | 한식 14% · 커피 12% · 미용실 7%. 건물 상세의 「주변 같은 업종」이 이미 덮는다 |
| 지하 | 빈 자리 자료가 0 이다 |
| 배기 · 급배수 · 전력 · 보증금 · 희망 시기 | 입점 희망서에 이미 있고, 추정 빈 층에는 견줄 자료가 없다 |
| 권리금 | 직거래 규칙이 칸을 막는다 |
| 위반건축물 | 표제부에 표시 칸이 없다. 「건축물대장에서 확인」 한 줄만 가능하다 |
| 정화조 용량 | [건축물대장 API](https://www.data.go.kr/data/15134735/openapi.do) 에 있지만 받은 적이 없다. 음식점에 중요하므로 다음에 1콜로 확인한다 |

## 6. 권하는 모양 (승인 전)

- **질문은 한 화면.** 「상권 종류」와 「맞춤 상권」 사이에 층 · 대로변 · 필요 면적(10평 미만 / 10~20 / 20~40 / 40평 이상) · 월세 상한(300 / 500 / 1,000만원)을 네 줄로 둔다. 「2층 이상」을 고르면 승강기 줄이 나온다. 첫 값은 모두 「상관없어요 · 아직 몰라요」다.
- **맞춤 상권**의 순서는 그대로 두고, 줄마다 「20평이면 1층 월 약 340만원(추정) · 상한 안」을 보인다.
- **자리는 거르지 않고** 맞는 조건이 많은 순으로 세운다. 커피 · 1층 · 대로변 · 10~20평 · 500만원까지를 모두 걸면 81곳 중 51곳에 한 자리도 없다. 대로변을 빼면 12곳이다.
- **자리 상세**에는 층 전체 월세와 내 면적만큼의 월세를 같이 보이고, 층이 더 크면 「나눠 쓸 수 있는지 건물주에게 확인」을 적는다.
- **입점 점검**은 업종이 아니라 품목으로 묻고 §3 의 네 줄을 더한다. 걸리는 자리는 「대장상 가능」으로 끝내지 않고 「확인 필요」와 물어볼 곳을 적는다.
- 같이 고칠 것: 접도 · 승강기 · 담배소매인 거리의 새 Gold 와 `.gitignore` 예외, `privacy.html` 의 브라우저에 두는 답 목록, 결정 문서, HISTORY. PPPP 화면 · 레일 · 진입로는 그대로다. 서울 밖은 자료가 없어 묻지 않는다.

## 7. 확인하지 못한 것

- 법 조문은 위 링크의 현행본과 법제처 자료로 확인했다. 국가법령정보센터의 조문 화면은 열리지 않았다. 서초구 밖 자치구의 담배소매인 거리 규칙은 보지 않았다.
- 보호구역이 초 · 중 · 고 때문인지 유치원 · 대학 때문인지는 자료에 없다.
- 인허가의 「영업 중」에는 실제로 닫은 곳이 섞일 수 있다. 담배소매인 거리는 직선거리다.
- 빈 층 판정의 현장 라벨은 0/458 이다. 질문이 늘어 얼마나 떠나는지는 재지 않는다(퍼널 계측 없음).
- 면적 · 승강기와 그 뒤 성과의 관계는 공개 저장소인 이곳에 적지 않는다.

## 부록 — 재현

저장소 루트에서 `PYTHONIOENCODING=utf-8 python extra1.py`(약 30~50초 · §1 · §2 · §5 · §6) · `extra2.py`(약 40초 · §3 · §4). 읽기만 하고 외부 호출은 없다.

`extra1.py`

```python
import collections as C, glob, gzip, json, mmap, re, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
sys.path[:0] = [".", "apps/backend"]
from data.pipelines.build_building_history import address_codes, address_pnu
J = lambda p: json.loads(Path(p).read_text(encoding="utf-8")); last = lambda h, n: Path(sorted(glob.glob(f"data/bronze/{h}/*/{n}"))[-1]).read_text(encoding="utf-8")
num = lambda v: float(v or 0)
FOOD = {"커피숍": "커피", "까페": "커피", "한식": "한식", "분식": "분식", "일식": "일식", "중국식": "중식", "경양식": "양식", "통닭(치킨)": "치킨", "호프/통닭": "호프"}
SITE = re.compile(r'"MGTNO": "([^"]+)"(?:(?!"MGTNO").)*?"UPTAENM": (?:"([^"]*)"|null),\s+"TRDSTATEGBN": "01"(?:(?!"MGTNO").)*?"SITEWHLADDR": "([^"]*)",\s+"RDNWHLADDR": (?:"([^"]*)"|null),\s+"SITEAREA": "([^"]+)"(?:(?!"MGTNO").)*?"svc": "([^"]*)"', re.S)
def licences(h):                             # 상권 안 건물에서 영업 중인 가게 — 업종 · 소재지면적(㎡) · 주소에 적힌 층
    pn = {f["properties"].get("pnu") for f in J(f"data/gold/{h}/page_building_master.geojson")["features"]}
    codes = address_codes([dict(lnoCd=a, lnoAdr=b) for a, b in set(re.findall(r'"lnoCd": "(\d{19})".*?"lnoAdr": "([^"]*)"', last(h, "stores_raw.json"), re.S))]); out = {}
    for k, upt, addr, road, area, svc in SITE.findall(last(h, "licensing_biz.json")):
        nail = any(w in (upt or "") for w in ("피부", "네일", "손톱")); kind = FOOD.get((upt or "").strip()) if "음식점" in svc else {"제과점영업": "빵집", "체력단련장업": "헬스장", "미용업": "피부·네일" if nail else "미용실"}.get(svc)
        try: a = float(area.replace(",", ""))
        except ValueError: continue
        if kind and 3 <= a <= 3000 and address_pnu(addr, codes) in pn:
            t = road if "층" in (road or "") else addr; out[k] = (kind, a, [int(x) for x in re.findall(r"(\d{1,2})층", t)] if "지하" not in t else [])
    return out
def titles(h):                               # 건축물대장 표제부 — 지번마다 연면적이 가장 큰 주건축물
    best = {}
    for path in sorted(glob.glob(f"data/bronze/{h}/*/bldg_ledger_raw.json")):
        with open(path, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as m:
            i = m.find(b'"title": [')
            while i >= 0:
                j = i + 10 if m[i + 10:i + 11] == b"]" else m.find(b"\n    ]", i) + 5
                for r in json.loads(m[i + 9:j + 1]):
                    p = f'{r["sigunguCd"]}{r["bjdongCd"]}{int(r["platGbCd"]) + 1}{r["bun"]}{r["ji"]}'; k = (path, "부속" not in str(r.get("mainAtchGbCdNm")), num(r.get("totArea")))
                    if p not in best or k > best[p][0]: best[p] = (k, num(r.get("rideUseElvtCnt")) > 0, sum(num(r.get(x)) for x in ("indrMechUtcnt", "oudrMechUtcnt", "indrAutoUtcnt", "oudrAutoUtcnt")) >= 5, str(r.get("mainPurpsCdNm") or ""), str(r.get("useAprDay") or "")[:4])
                i = m.find(b'"title": [', j)
    return {p: v[1:] for p, v in best.items()}
if __name__ == "__main__":
    from app.services import district_match as dm, rent_layer
    from data.collectors.vworld_landchar import road_group
    tb = dm._table(); H = [h["id"] for h in tb]; L, T = {}, {}
    with ProcessPoolExecutor(4) as ex:
        a, b = ex.map(licences, H), ex.map(titles, H)
        for x in b: T.update(x)
        for x in a: L.update(x)
    face = {p: r[-1] for p, v in J("data/bronze/landchar/landchar_seoul.json")["parcels"].items() if (r := [x[1] for x in (v["v"]["y"] if "v" in v else []) if x[1]]) and r[-1] != "지정되지않음"}
    big = lambda p: road_group(face[p]) == "대로변"; corner = lambda p: not face[p].endswith("한면") and face[p] != "맹지"
    per = {h: J(f"data/gold/{h}/vacant_floor_units.json")["units"] for h in H}; U = list({u["id"]: u for us in per.values() for u in us}.values()); one = [u for u in U if u["floor"] == 1]; up = [u for u in U if u["floor"] > 1]
    q = lambda v: [round(float(x), 1) for x in np.percentile(v, [10, 50, 90])]; share = lambda v: f"{np.mean(list(v)):.0%}"
    phi = lambda us, f, g: round(float(np.corrcoef([f(u) for u in us], [g(u) for u in us])[0, 1]), 2)
    # 면적
    g = C.defaultdict(list); [g[k].append(a / 3.305785) for k, a, _ in L.values()]; f1 = np.array([u["area"] for u in one])
    lg = np.log(np.concatenate(list(g.values()))); print("면적: 가게", len(lg), "· 업종이 설명하는 몫", f"{sum(len(v) * (np.log(v).mean() - lg.mean()) ** 2 for v in g.values()) / ((lg - lg.mean()) ** 2).sum():.0%}", "· 빈 1층(층 전체)", q(f1), "· 빈 2층 이상", q([u["area"] for u in up]))
    for k, v in sorted(g.items(), key=lambda x: np.median(x[1])): print("  ", k, len(v), q(v), f"{q(v)[2] / q(v)[0]:.1f}배 · 빈 1층이 이 업종 90%보다 큼", share(f1 > q(v)[2]))
    for n, lo, hi in (("10평 미만", 0, 10), ("10~20평", 10, 20), ("20~40평", 20, 40), ("40평 이상", 40, 1e9)):
        v = [sum(lo <= u["area"] < hi for u in us) for us in per.values()]; print("  ", n, "상권당 중앙", np.median(v), "· 5곳 미만", sum(x < 5 for x in v))
    # 월세
    R = {l["id"]: l["monthly_rent"] for h in H for l in rent_layer.rent_heatmap(h)["listings"]}; r = np.array([x["rent"] for x in tb], float)
    print("1층 평당 월세(만원) 최저/중앙/최고", r.min(), np.median(r), r.max(), "· 서로 다른 값", len(set(r)))
    for a in (10, 15, 20, 30): print("  ", a, "평 1층", f"{a * r.min():.0f}~{a * r.max():.0f}만원 · 상한 안에 드는 상권", {c: int((a * r <= c).sum()) for c in (300, 500, 1000)})
    print("   300만원까지: 1층 층 전체로 보면", share(R[u["id"]] <= 300 for u in one), "· 15평만 쓴다고 보면", share(R[u["id"]] / u["area"] * min(15, u["area"]) <= 300 for u in one), "| 2층 이상 층 전체", share(R[u["id"]] <= 300 for u in up))
    rk = lambda v: np.argsort(np.argsort(v)); c = [np.corrcoef(rk([R[u["id"]] for u in g]), rk([u["area"] for u in g]))[0, 1] for us in per.values() for g in ([u for u in us if u["floor"] == 1], [u for u in us if u["floor"] > 1]) if len(g) >= 15]
    print("   같은 상권 · 같은 층 구분 안에서 월세와 면적의 순위상관 중앙", round(float(np.median(c)), 2))
    # 건물 쪽 후보
    ok = [u for u in U if u["pnu"] in T]; up2 = [u for u in ok if u["floor"] > 1]; ev, pk, new = (lambda u: T[u["pnu"]][0]), (lambda u: T[u["pnu"]][1]), (lambda u: T[u["pnu"]][3] >= "1997")
    print("표제부가 붙는 빈 층", f"{len(ok) / len(U):.1%}", "· 승강기 있음 2층/3층/4층 이상", *[share(ev(u) for u in up2 if f(u["floor"])) for f in ((2).__eq__, (3).__eq__, (4).__le__)], "· 승강기와 φ: 주차 5대", phi(up2, ev, pk), "· 1997년 이후 준공", phi(up2, ev, new), "· 대로변", phi([u for u in up2 if u["pnu"] in face], ev, lambda u: big(u["pnu"])), "· 상권당 중앙 있음/없음", *[np.median([sum(u["floor"] > 1 and u["pnu"] in T and ev(u) == b for u in us) for us in per.values()]) for b in (True, False)])
    print("건물 종류", {k: f"{n / len(ok):.0%}" for k, n in C.Counter(next((w for w in ("근린생활", "업무", "판매") if w in T[u["pnu"]][2]), "그 밖") for u in ok).most_common()}, "· 모퉁이", share(corner(u["pnu"]) for u in U if u["pnu"] in face))
    cat = dm._catalog(); it = {c: k for k, i in cat.items() for c in i["codes"]}; seen, S, K, P, M, B, Y, G = set(), *(C.defaultdict(list) for _ in range(7)); lot = C.defaultdict(set)
    sub = np.array([[float(x["LAT"]), float(x["LOT"])] for x in J(sorted(glob.glob("data/bronze/platform13/*/seoul_subway_station_master.json"))[-1]) if x.get("LAT") and float(x["LAT"]) > 30]) * [110990, 88260]
    for h in H:
        d = json.load(gzip.open(f"data/gold/{h}/stores_lite.json.gz", "rt", encoding="utf-8")); ix = {k: i for i, k in enumerate(d["fields"])}
        for s in d["rows"]:
            p, k, f = str(s[ix["lno"]] or ""), it.get(s[ix["scls"]]), s[ix["floor"]]; key = (s[ix["name"]], p, s[ix["scls"]], f)
            if not k or key in seen: continue
            seen.add(key); lot[p].add(k)
            if p in face: M[k].append(corner(p)); B[k].append(big(p))
            if p in T and T[p][3].isdigit() and int(T[p][3]) > 1900: Y[k].append(int(T[p][3]) <= 1996)
            G[k].append((s[ix["lat"]] * 110990, s[ix["lng"]] * 88260))
            if p in T and f and f > 1: S[cat[k]["industry"]].append(T[p][0]); K[k].append(T[p][0]); P[k].append(T[p][1])
    for k, v in G.items(): v = np.array(v); G[k] = np.concatenate([((v[i:i + 4000, None] - sub[None]) ** 2).sum(2).min(1) for i in range(0, len(v), 4000)]) <= 250 ** 2
    def V(g): y = np.concatenate([np.array(v, float) for v in g.values()]); return round(float((sum(len(v) * (np.mean(v) - y.mean()) ** 2 for v in g.values()) / (y.var() * len(y))) ** .5), 2)
    print("품목이 답을 가르는 정도(Cramér V): 대로변", V(B), "· 모퉁이", V(M), "· 2층 이상 가게의 승강기", V(K), "· 2층 이상 가게의 주차", V(P), "· 역 250m 안", V(G), "· 준공 30년 이상", V(Y))
    print("2층 이상 가게의 승강기", {k: share(v) for k, v in sorted(S.items(), key=lambda x: -np.mean(x[1])) if len(v) >= 200})
    print("빈 층 건물에 같은 품목이 이미 있음", {cat[k]["label"]: share(k in lot[u["pnu"]] for u in U) for k in ("restaurant-korean", "cafe-coffee", "beauty-hair")})
    # 소방 — 음식점류는 1층 밖에서 영업장 100㎡ 이상이면 다중이용업(시행령 제2조)
    e = [a >= 100 for k, a, fl in L.values() if k in set(FOOD.values()) | {"빵집"} and fl and min(fl) > 1]
    print("빈 2층 이상 가운데 층 전체 100㎡ 이상", share(u["area_m2"] >= 100 for u in up), "· 지금 2층 이상에서 영업하는 음식점류 가운데 100㎡ 이상", share(e), len(e))
    # 조건을 함께
    at = lambda lo, hi, cap: (lambda u: lo <= u["area"] < hi and R[u["id"]] <= cap); wide = lambda u: u["pnu"] in face and big(u["pnu"])
    for n, f in (("커피 · 1층 · 대로변 · 10~20평 · 500만원까지", lambda u: u["floor"] == 1 and wide(u) and at(10, 20, 500)(u)), ("커피 · 1층 · 10~20평 · 500만원까지", lambda u: u["floor"] == 1 and at(10, 20, 500)(u)),
                 ("미용실 · 2층 이상 · 10~20평 · 300만원까지", lambda u: u["floor"] > 1 and at(10, 20, 300)(u)), ("의원 · 2층 이상 · 대로변 · 40평 이상 · 승강기", lambda u: u["floor"] > 1 and wide(u) and u["area"] >= 40 and u["pnu"] in T and ev(u))):
        v = [sum(map(f, us)) for us in per.values()]; print("  ", n, "· 상권당 중앙", np.median(v), "· 0곳", v.count(0), "· 5곳 미만", sum(x < 5 for x in v))
```

`extra2.py`

```python
import collections as C, glob, gzip, json, mmap, re, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np
sys.path[:0] = [".", "apps/backend"]
J = lambda p: json.loads(Path(p).read_text(encoding="utf-8"))
TOB = re.compile(r'"MGTNO": "([^"]+)"(?:(?!"MGTNO").)*?"TRDSTATEGBN": "01"(?:(?!"MGTNO").)*?"X": "([\d.]+)\s*",\s+"Y": "([\d.]+)\s*",\s+"svc": "담배소매업"', re.S)
def tobacco(h): return {k: (float(x), float(y)) for k, x, y in TOB.findall(Path(sorted(glob.glob(f"data/bronze/{h}/*/licensing_biz.json"))[-1]).read_text(encoding="utf-8"))}
def total(h):                                # 표제부 — 지번마다 가장 큰 주건축물의 연면적(㎡)
    out = {}
    for path in sorted(glob.glob(f"data/bronze/{h}/*/bldg_ledger_raw.json")):
        with open(path, "rb") as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as m:
            i = m.find(b'"title": [')
            while i >= 0:
                j = i + 10 if m[i + 10:i + 11] == b"]" else m.find(b"\n    ]", i) + 5
                for r in json.loads(m[i + 9:j + 1]):
                    p = f'{r["sigunguCd"]}{r["bjdongCd"]}{int(r["platGbCd"]) + 1}{r["bun"]}{r["ji"]}'; out[p] = max(out.get(p, 0), float(r.get("totArea") or 0))
                i = m.find(b'"title": [', j)
    return out
if __name__ == "__main__":
    import pyproj
    from app.services import district_match as dm, use_check
    H = [h["id"] for h in dm._table()]; X, A = {}, {}
    with ProcessPoolExecutor(4) as ex:
        a, b = ex.map(tobacco, H), ex.map(total, H)
        for o in b: A.update(o)
        for o in a: X.update(o)
    per = {h: J(f"data/gold/{h}/vacant_floor_units.json")["units"] for h in H}; U = list({u["id"]: u for us in per.values() for u in us}.values()); sh = lambda v: f"{np.mean(list(v)):.1%}"
    # ① 학교 보호구역
    d = J("data/gold/page_use_check_inputs.json"); P = d["parcels"]; Z = {c: n for c, n in d["zone_names"].items() if n in ("절대보호구역", "상대보호구역", "교육환경보호구역")}
    def school(p): z = {Z[c] for c, _ in P.get(p, []) if c in Z}; return next((n for n in ("절대보호구역", "상대보호구역", "교육환경보호구역") if n in z), None)
    print("구역 자료가 있는 빈 층", sh(u["pnu"] in P for u in U), "·", {k or "밖": f"{v} ({v / len(U):.1%})" for k, v in C.Counter(school(u["pnu"]) for u in U).most_common()})
    v = [np.mean([school(u["pnu"]) is not None for u in us]) for us in per.values()]; print("상권마다 구역 안 비율 최저/중앙/최고", [f"{x:.0%}" for x in (min(v), np.median(v), max(v))])
    lots = [p for p in P if school(p)]
    for k, purps, code in (("lodging", "일반숙박시설", "15101"), ("bar", "일반음식점", "04001")):    # 지금 점검에 그 업종과 같은 층 용도를 넣었을 때
        R = [use_check.check(p, k, parts=[dict(purps=purps, code=code, area_m2=100.0)], area_m2=100.0) for p in lots]; line = lambda x: next(c for c in x["checks"] if c["item"] == "다른 지역지구")
        print("  지금 점검", k, "· 구역 안 필지", len(R), dict(C.Counter(x["regulation_status"] for x in R)), "· 「막거나 조건을 다는 행이 없습니다」", sum(line(x)["status"] == "ok" for x in R))
    print("  토지이음이 세 구역에 돌려준 행", sum(len(g[a].get(c, [])) for g in d["acts"].values() for a in g for c in Z))
    # ② 가게와 품목
    cat = dm._catalog(); it = {c: k for k, i in cat.items() for c in i["codes"]}; seen, N, lot, L = set(), C.Counter(), C.defaultdict(set), C.defaultdict(list)
    for h in H:
        g = json.load(gzip.open(f"data/gold/{h}/stores_lite.json.gz", "rt", encoding="utf-8")); ix = {k: i for i, k in enumerate(g["fields"])}
        for s in g["rows"]:
            p, k = str(s[ix["lno"]] or ""), it.get(s[ix["scls"]]); key = (s[ix["name"]], p, s[ix["scls"]], s[ix["floor"]])
            if k and key not in seen: seen.add(key); N[k] += 1; lot[p].add(k); L[k].append(school(p) is not None) if p in P else None
    six = ("bar-nightlife", "fitness-karaoke", "fitness-pc", "fitness-arcade", "lodging-motel", "lodging-hotel")
    print("막히는 여섯 품목", {cat[k]["label"]: N[k] for k in six}, "· 전체 가게의", f"{sum(N[k] for k in six) / sum(N.values()):.1%}", "· 구역 자료가 있는 지번에서 영업 중인 곳이 구역 안인 비율", sh(x for k in six for x in L[k]), "전체 가게", sh(x for v in L.values() for x in v))
    # ③ 학원과 유해업소 — 같은 건물. 연면적 1,650㎡ 이상이면 같은 층 20m · 바로 위아래 6m 안만 막힌다
    bad = set(six) - {"fitness-pc"}; near = [u for u in U if lot[u["pnu"]] & bad]
    print("빈 층 가운데 건물에 유해업소가 있는 곳", sh(bool(lot[u["pnu"]] & bad) for u in U), "· 그중 연면적 1,650㎡ 미만", sh(A.get(u["pnu"], 0) < 1650 for u in near), "· 학생을 가르치는 학원 품목", {cat[k]["label"]: N[k] for k in ("education-academic", "education-music", "education-art", "education-arts")})
    # ④ 편의점과 담배소매인 거리(직선)
    T = np.array(sorted(set(X.values()))); one = [u for u in U if u["floor"] == 1]; xy = np.c_[pyproj.Transformer.from_crs(4326, 5174, always_xy=True).transform([u["lng"] for u in one], [u["lat"] for u in one])]
    D = np.array([np.sqrt(((T - p) ** 2).sum(1).min()) for p in xy]); print("영업 중 담배소매인", len(X), "· 빈 1층에서 가장 가까운 곳까지 중앙", round(float(np.median(D))), "m ·", {f"{m}m 안": f"{(D < m).mean():.0%}" for m in (50, 100)})
```
