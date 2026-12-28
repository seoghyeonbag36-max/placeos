"""상권 소개 쪽 — `/seoul/{상권}` 81개와 robots.txt · sitemap.xml (2026-12-27 · 서비스 비교 보고서 개선 6).

앱은 화면 주소가 # 뒤에 붙는다. # 뒤는 서버로 오지 않아 검색엔진도 메신저도 첫 화면 하나만 알고, 어느 상권을 공유해도 제목과 그림이 같았다.
상권마다 제 주소와 제목이 있는 쪽만 서버가 보내고, 그 쪽에서 앱으로 잇는다. 앱 화면은 그대로다.

파일로 구워 두지 않고 요청 때 만든다 — 자료가 바뀌면 저절로 따라간다. 수는 모두 앱이 쓰는 함수에서 온다: 빈 층과 업종별 답
`use_check.answers`(층 목록과 같은 층) · 월세 `rent_layer` · 상권 이름과 구 `district_match`(유형이 있는 서울 상권).
빈 층은 대장과 상가정보로 센 수이지 나온 매물이 아니고 월세는 통계에 층 계수를 곱한 추정이다 — 쪽마다 그렇게 적는다.
색은 앱의 styles/refTheme.css 값을 옮겨 적었다(번들 밖이라 var 를 못 쓴다 · privacy.html 과 같은 까닭).
→ docs/decision-service-report-order-2026-12-26.md
"""
from __future__ import annotations

from collections import Counter
from functools import lru_cache
from html import escape
from math import hypot

from app.services import business_fit, district_match, districts, floor_vacancy, rent_layer, use_check

SITE = "https://placeos.co.kr"
# 공유 그림 — scripts/build_pwa_icons.py 가 그린다. 상권마다 다르지 않다(이름과 수는 제목이 말한다)
IMAGE = f"{SITE}/icons/share-district.png"

# 화면의 말은 프론트 flow/useCheckLabels.ts 와 같다 — 「입점 가능」「허가됨」이라 쓰지 않는다
_ANSWERS = (("ledger_ok", "대장상 가능"), ("needs_check", "확인 필요"), ("use_change_needed", "용도 변경 필요"),
            ("zoning_prohibited", "용도지역상 금지"), ("missing_inputs", "자료 부족"))
_FLOORS = (("B1", "지하"), ("1F", "1층"), ("2F", "2층"), ("3F", "3층"), ("4F+", "4층 이상"))

_STYLE = """
*{box-sizing:border-box}
body{margin:0;background:#f7f8f4;color:#17231f;font:16px/1.7 "Pretendard",-apple-system,"Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;word-break:keep-all;overflow-wrap:break-word}
header,main,footer{max-width:760px;margin:0 auto;padding:0 20px}
header{padding-top:20px}
.logo{font-weight:700;font-size:18px;color:#1d3b31;text-decoration:none}
h1{margin:36px 0 12px;font-size:clamp(28px,6.4vw,40px);line-height:1.25;letter-spacing:-.035em;text-wrap:balance}
h2{margin:48px 0 8px;font-size:21px;line-height:1.4;letter-spacing:-.025em}
p{margin:0 0 12px}
a{color:#1d3b31;text-underline-offset:3px}
a:focus-visible{outline:2px solid #17231f;outline-offset:3px}
.sub,caption,footer{color:#56625c;font-size:14px}
table+.sub{margin-top:10px}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:24px 0}
.facts div{padding:14px 16px;background:#fff;border:1px solid #dfe3dc;border-radius:10px}
.facts div:last-child:nth-child(odd){grid-column:1/-1}
.facts dt{color:#56625c;font-size:14px}
.facts dd{margin:0;font-size:24px;font-weight:700;letter-spacing:-.03em}
.go{display:flex;flex-wrap:wrap;gap:10px;margin:0 0 12px}
.go a{display:flex;align-items:center;justify-content:center;flex:1 1 220px;min-height:52px;padding:0 20px;border:1px solid #1d3b31;border-radius:6px;font-weight:600;text-decoration:none}
.go a:first-child{background:#1d3b31;color:#fff}
table{width:100%;border-collapse:collapse;background:#fff;font-variant-numeric:tabular-nums}
caption{padding:0 0 10px;text-align:left}
th,td{padding:10px 8px;border-block:1px solid #dfe3dc;text-align:right;font-weight:400}
thead th{color:#56625c;font-size:13px;line-height:1.4;vertical-align:bottom}
th:first-child{text-align:left}
tbody th{font-weight:600;white-space:nowrap}
.bar{width:50%;text-align:left}
.bar i{display:inline-block;height:12px;margin-right:8px;background:#bce04f;border:1px solid #17231f}
.uses{table-layout:fixed;font-size:15px}
.uses th:first-child{width:27%}
.near{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0 0;padding:0;list-style:none}
.near a{display:block;height:100%;padding:12px 16px;background:#fff;border:1px solid #dfe3dc;border-radius:10px;font-weight:600;text-decoration:none}
.near span{display:block;color:#56625c;font-size:14px;font-weight:400}
footer{margin-top:56px;padding-top:20px;padding-bottom:48px;border-top:1px solid #dfe3dc}
@media(min-width:560px){.facts,.near{grid-template-columns:repeat(3,1fr)}.facts div:last-child:nth-child(odd){grid-column:auto}}
@media(max-width:420px){th,td{padding-inline:5px}.uses{font-size:14px}thead th{font-size:12px}}
"""


def _html(title: str, head: str, body: str) -> str:
    return (f'<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            f'<title>{escape(title)}</title>\n{head}\n<link rel="icon" type="image/svg+xml" href="/favicon.svg">\n'
            f'<script src="/canonical-host.js" async></script>\n<style>{_STYLE}</style>\n</head>\n<body>\n'
            f'<header><a class="logo" href="/">PlaceOS</a></header>\n{body}\n</body>\n</html>\n')


def _near(district_id: str) -> list[dict]:
    """가까운 서울 상권 여섯 — 중심끼리의 거리(경도는 서울의 위도 37.5° 에서 0.79 배로 줄인다)."""
    at = {p["id"]: p["center"] for p in districts.PAGES}
    lat, lng = at[district_id]
    others = [r for r in district_match._table() if r["id"] != district_id]
    return sorted(others, key=lambda r: hypot(at[r["id"]][0] - lat, (at[r["id"]][1] - lng) * 0.79))[:6]


def page(district_id: str) -> str | None:
    """그 상권의 소개 쪽. 서울 상권이 아니면 None(→ 404)."""
    row = next((r for r in district_match._table() if r["id"] == district_id), None)
    return _page(district_id, row["name"], row["gu"]) if row else None


@lru_cache(maxsize=100)
def _page(district_id: str, name: str, gu: str) -> str:
    units = use_check.answers(district_id) or []
    split = Counter(u["certainty"] for u in units)
    found = [(label, split[key]) for key, label in (("confirmed", "확정"), ("probable", "추정")) if split[key]]
    rent = rent_layer.rent_heatmap(district_id)
    per = {f["floor"]: f"{f['rent_per_pyeong']:g}만원" for f in rent["floors"]} if rent else {}
    heading = f"{name} 빈 상가 {len(units):,}곳"
    title = heading + (f", 1층 평당 월세 {per['1F']} 추정" if per else "")
    url = f"{SITE}/seoul/{district_id}"
    summary = (f"{', '.join(f'{label} {n:,}곳' for label, n in found)}. {gu} {name} 상권의 빈 층과 업종별 용도를 계약 전에 확인하세요.")
    head = "\n".join([f'<meta name="description" content="{escape(summary)}">', f'<link rel="canonical" href="{url}">']
                     + [f'<meta property="og:{key}" content="{escape(value)}">' for key, value in (
                         ("type", "website"), ("site_name", "PlaceOS"), ("locale", "ko_KR"), ("url", url), ("title", heading),
                         ("description", "PlaceOS에서 층과 월세 추정 보기"), ("image", IMAGE), ("image:width", "1200"), ("image:height", "630"))])

    facts = "".join(f"<div><dt>{label} 빈 층</dt><dd>{n:,}곳</dd></div>" for label, n in found)
    if per:
        facts += f"<div><dt>1층 평당 월세 추정</dt><dd>{per['1F']}</dd></div>"

    by_floor = Counter("B1" if u["floor"] < 0 else f"{u['floor']}F" if u["floor"] < 4 else "4F+" for u in units)
    longest = max(by_floor.values(), default=1)
    floors = "".join(f'<tr><th scope="row">{label}</th><td class="bar"><i style="width:{by_floor[key] / longest * 60:.0f}%"></i>{by_floor[key]:,}곳</td>'
                     + (f"<td>{per[key]}</td>" if per else "") + "</tr>" for key, label in _FLOORS if by_floor[key])
    rent_note = ""
    if rent:
        quarter = rent["quarter"]
        rent_note = (f"<p class=\"sub\">월세는 한국부동산원 소규모 상가 1층 임대료({quarter[:4]}년 {quarter[4]}분기)에 층별 계수를 곱한 추정이에요. "
                     "건물주가 부르는 값이 아니고 보증금, 권리금, 관리비는 들어 있지 않아요."
                     + (" 이 상권은 따로 조사한 값이 없어 가까운 상권의 임대료를 빌려 썼어요." if rent["rent_source"] == "rone-shared" else "") + "</p>")

    uses = {i["key"]: Counter(u["answers"][i["key"]]["status"] for u in units) for i in business_fit.INDUSTRIES}
    # 「금지」와 「자료 부족」은 몇 상권에만 있다 — 모두 0이면 칸을 만들지 않는다
    answers = [(key, label) for key, label in _ANSWERS
               if key not in ("zoning_prohibited", "missing_inputs") or any(n[key] for n in uses.values())]
    missing = ", 자료 부족은 땅의 규제 자료를 아직 받지 못한 층" if answers[-1][0] == "missing_inputs" else ""
    industries = "".join(f'<tr><th scope="row">{escape(i["label"])}</th>' + "".join(f"<td>{uses[i['key']][key]:,}</td>" for key, _ in answers) + "</tr>"
                         for i in business_fit.INDUSTRIES)

    near = "".join(f'<li><a href="/seoul/{r["id"]}">{escape(r["name"])}<span>빈 상가 {sum((floor_vacancy.counts(r["id"]) or {}).values()):,}곳</span></a></li>'
                   for r in _near(district_id))
    built = (floor_vacancy.load(district_id) or {}).get("built_at") or ""
    made = f" 빈 층은 {built[:4]}년 {int(built[5:7])}월 {int(built[8:10])}일에 센 수예요." if built else ""
    return _html(title, head, f"""<main>
<h1>{escape(heading)}</h1>
<p>{escape(gu)} {escape(name)} 상권에서 비어 있는 층을 건축물대장과 상가정보로 세었어요. 나와 있는 매물인지는 현장이나 건물주에게 확인해 주세요.</p>
<dl class="facts">{facts}</dl>
<p class="go"><a href="/#/explore?track=page&amp;district={district_id}">지도에서 빈 층 보기</a><a href="/#/district/{district_id}">상권 소개 보기</a></p>
<p class="sub">확정은 층마다 가게를 견줘 비어 있는 층, 추정은 층을 모르는 가게가 있어 비었을 수 있는 층이에요.</p>

<h2>몇 층이 비었나요</h2>
<table><thead><tr><th scope="col">층</th><th scope="col" class="bar">빈 층</th>{'<th scope="col">평당 월세 추정</th>' if per else ''}</tr></thead><tbody>{floors}</tbody></table>
{rent_note}

<h2>내 업종이 들어갈 수 있나요</h2>
<table class="uses"><caption>빈 층 {len(units):,}곳의 대장 용도와 토지이음 행위제한을 업종마다 맞춰 본 수예요. 허가 판정이 아니에요.</caption>
<thead><tr><th scope="col">업종</th>{''.join(f'<th scope="col">{label}</th>' for _, label in answers)}</tr></thead><tbody>{industries}</tbody></table>
<p class="sub">확인 필요는 구청에 물어볼 것이 남은 층, 용도 변경 필요는 대장 용도를 바꿔야 하는 층{missing}이에요. 층마다의 답과 물어볼 것은 지도에서 볼 수 있어요.</p>

<h2>가까운 상권</h2>
<ul class="near">{near}</ul>

<h2>다음에 할 일</h2>
<p><a href="/#/start">업종부터 고르기</a><br>업종과 손님을 고르면 조건이 닮은 상권을 보여 드려요.</p>
<p><a href="/#/owner">빈 층이 있는 건물주라면</a><br>층과 임대 조건을 직접 올리고 입점 희망서를 받을 수 있어요.</p>
</main>
<footer>
<p>자료: 건축물대장(국토교통부), 상가정보(소상공인시장진흥공단), 상업용 부동산 임대동향조사(한국부동산원), 토지이음.{made}</p>
<p>PlaceOS는 부동산 중개를 하지 않고 중개보수나 성사 수수료를 받지 않아요. <a href="/privacy.html">개인정보 처리방침</a></p>
</footer>""")


NOT_FOUND = _html("상권 쪽을 찾지 못했어요", '<meta name="robots" content="noindex">',
                  '<main><h1>이 주소의 상권을 찾지 못했어요</h1><p>주소가 바뀌었거나 잘못 적혔어요.</p>'
                  '<p class="go"><a href="/#/explore">지도에서 상권 찾기</a><a href="/">PlaceOS 처음으로</a></p></main>')

ROBOTS = f"User-agent: *\nAllow: /\n\nSitemap: {SITE}/sitemap.xml\n"


def sitemap() -> str:
    """검색엔진에 알리는 주소 82개 — 첫 화면과 상권 소개 쪽. `lastmod` 는 그 상권의 빈 층을 센 날이다."""
    rows = [f"<url><loc>{SITE}/</loc></url>"]
    for r in district_match._table():
        built = ((floor_vacancy.load(r["id"]) or {}).get("built_at") or "")[:10]
        rows.append(f"<url><loc>{SITE}/seoul/{r['id']}</loc>" + (f"<lastmod>{built}</lastmod>" if built else "") + "</url>")
    return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "\n".join(rows) + "\n</urlset>\n"
