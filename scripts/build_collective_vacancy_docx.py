"""서울 집합상가 공실 · 실내 구성 확보 방식 — 브레인스토밍 · 분석 · 검증 보고서(.docx) 생성기. 2026-11-30.

- 수치는 `reports/collective_vacancy_probe_2026-11-30.json`(scripts/probe_collective_vacancy.py 산출)에서만 읽는다.
- 법 · 약관 · 외부 통계는 확인한 출처를 표에 같이 적는다(원문 / 2차 구분). 원자료로 대조하지 못한 값은 그렇게 적는다.
- 한글 폰트는 build_business_plan_docx 의 임베딩(Noto Sans KR subset → odttf)을 그대로 쓴다.

실행:
    python scripts/probe_collective_vacancy.py
    python scripts/build_collective_vacancy_docx.py -o <출력.docx> [--fonts 폰트캐시]
필요: python-docx · fontTools · matplotlib(그림 — 없으면 그림 없이 표만)
"""
from __future__ import annotations

import argparse
import json
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_business_plan_docx import (  # noqa: E402  — 같은 디렉터리의 helper 재사용
    ACCENT,
    MUTED,
    NAVY,
    C,
    L,
    R,
    add_footer,
    body,
    bullets,
    caption,
    embed_fonts,
    fetch_fonts,
    h1,
    h2,
    make_table,
    note_box,
    para,
    run,
    setup,
    table_title,
    verify_embedding,
)
from docx import Document  # noqa: E402
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK  # noqa: E402
from docx.shared import Cm  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
PROBE = ROOT / "reports" / "collective_vacancy_probe_2026-11-30.json"
SEOUL_STORES_TOTAL = 554_086  # 소상공인 상가정보 API total — docs/decision-goyang-paju-corridor-2026-10-26.md
BANDS = ["1~4", "5~19", "20~99", "100~499", "500~"]
BAND_LABEL = {"1~4": "1~4호", "5~19": "5~19호", "20~99": "20~99호", "100~499": "100~499호", "500~": "500호~"}

num = lambda n: f"{n:,}"  # noqa: E731
pct = lambda x: f"{x:.1f}%"  # noqa: E731
shr = lambda x: f"{100 * x:.1f}%"  # noqa: E731


# ── 그림 ────────────────────────────────────────────────────────────────────
def render_chart(fm_rows: dict, fonts: dict, out_png: Path) -> bool:
    """규모 띠별 ① 단순 공실률(필지 단위) ② 10㎡ 미만 호실 비중 — 같은 모집단(호실 목록 필지) 두 칸. 축 하나씩."""
    try:
        import matplotlib
        matplotlib.use("Agg")
        import matplotlib.pyplot as plt
        from matplotlib import font_manager as fm
        from matplotlib.patches import FancyBboxPatch, Rectangle
    except ImportError:
        print("  · matplotlib 없음 — 그림 없이 표만 넣는다")
        return False
    reg, bold = fm.FontProperties(fname=str(fonts["regular"])), fm.FontProperties(fname=str(fonts["bold"]))
    BLUE, T1, T2, BASE = "#257de0", "#191919", "#666666", "#c8c8c8"  # dataviz 기본 팔레트 slot 1 · 텍스트 토큰
    DPI, W_IN = 220, 6.4
    scale = (16.2 / 2.54 * 96) / (W_IN * DPI)   # 문서에 16.2cm 로 놓일 때 화면 px / 그림 px
    r_img, bar_img = 4 / scale, 24 / scale      # 둥근 끝 4px · 막대 굵기 상한 24px(화면 기준)
    vac = [fm_rows[b]["naive_vacancy_lot_pct"] for b in BANDS]
    booth = [100 * fm_rows[b]["units_lt10m2"] for b in BANDS]
    lots = [fm_rows[b]["lots"] for b in BANDS]
    fig = plt.figure(figsize=(W_IN, 2.8), dpi=DPI)
    panels = [
        (fig.add_axes([0.035, 0.25, 0.43, 0.5]), vac, "단순 공실률 — 필지 단위",
         "점선 = R-ONE 서울 집합상가 공실률 9.3%(2025년 4분기 · 보도)", 9.3),
        (fig.add_axes([0.555, 0.25, 0.43, 0.5]), booth, "10㎡ 미만 호실 비중",
         "부스형 구분점포 — 호실 수가 점포 칸 수보다 많다", None),
    ]
    for ax, vals, title, sub, ref in panels:
        ax.set_xlim(-0.6, len(BANDS) - 0.4)
        ax.set_ylim(0, 108)
        for s in ("top", "right", "left"):
            ax.spines[s].set_visible(False)
        ax.spines["bottom"].set_color(BASE)
        ax.spines["bottom"].set_linewidth(0.8)
        ax.set_xticks([])
        ax.set_yticks([])
        fig.canvas.draw()
        (x0, y0), (x1, y1) = ax.transData.transform([(0, 0), (1, 1)])
        ppx, ppy = x1 - x0, y1 - y0
        w = min(0.55, bar_img / ppx)
        for i, v in enumerate(vals):
            x = i - w / 2
            if v * ppy > 2 * r_img:   # 둥근 끝 + 바닥은 직각(아래 절반을 사각형으로 덮는다)
                ax.add_patch(FancyBboxPatch((x, 0), w, v, boxstyle=f"round,pad=0,rounding_size={r_img / ppx}",
                                            mutation_aspect=ppx / ppy, color=BLUE, lw=0, zorder=2))
                ax.add_patch(Rectangle((x, 0), w, min(v, 2 * r_img / ppy), color=BLUE, lw=0, zorder=2))
            else:
                ax.add_patch(Rectangle((x, 0), w, v, color=BLUE, lw=0, zorder=2))
            ax.text(i, v + 2.5, f"{v:.1f}%", ha="center", va="bottom", fontproperties=reg, fontsize=7, color=T1)
            ax.text(i, -6, BAND_LABEL[BANDS[i]], ha="center", va="top", fontproperties=reg, fontsize=6.8,
                    color=T1, clip_on=False)
            ax.text(i, -19, f"{lots[i]:,}필지", ha="center", va="top", fontproperties=reg, fontsize=6.2,
                    color=T2, clip_on=False)
        if ref is not None:
            ax.axhline(ref, color=T2, lw=0.9, ls=(0, (3, 2)), zorder=3)
        bb = ax.get_position()
        fig.text(bb.x0, 0.955, title, fontproperties=bold, fontsize=8.6, color=T1, ha="left", va="top")
        fig.text(bb.x0, 0.875, sub, fontproperties=reg, fontsize=6.6, color=T2, ha="left", va="top")
    fig.savefig(out_png, dpi=DPI, facecolor="white")
    plt.close(fig)
    return True


# ── 본문 ────────────────────────────────────────────────────────────────────
def cover(doc, P):
    s, b = P["stock"], P["expos_bands_by_capacity"]
    fm_all = P["floor_match_by_unit_count"]["전체"]
    p = para(doc, before=70, after=0, line=1.1)
    run(p, "PlaceOS · Page 데이터 전략", size=12, bold=True, color=ACCENT)
    p = para(doc, before=6, after=0, line=1.15)
    run(p, "서울 집합상가 공실 · 실내 구성", size=27, bold=True, color=NAVY)
    p = para(doc, before=4, after=0, line=1.3)
    run(p, "어떤 방식으로 정확히 알 수 있나 — 브레인스토밍 · 분석 · 검증", size=14, color=MUTED)
    p = para(doc, before=18, after=0, line=1.2)
    from build_business_plan_docx import para_border
    para_border(p, ("top",), color=ACCENT, sz=18, space=12)
    note_box(doc, [
        ("공공데이터 조합(상가정보 + 건축물대장 + 인허가)만으로는 집합상가의 호실 단위 공실을 정확히 알 수 없다 — "
         "서울 82개 거점을 다시 재서 확인했다. 정확한 값은 호실 명부를 가진 쪽(건물주 · 관리단 · 제휴 중개사)과 "
         "현장 표본에서 오고, 공공데이터는 서울 전역의 「추정층」과 변화 감지를 맡는다.", False),
        ("실내 구성은 법이 경로를 정한다 — 평면도는 소유자 동의 · 임차인 · 중개를 의뢰받은 자 등에게만 발급된다"
         "(건축물대장 규칙 제11조 제3항). 계약 전에는 건물주를, 계약 뒤(Plan)에는 창업자 본인을 통한다.", False),
    ])
    rows = [
        ["실측(2026-11-30 · Gold)", "값"],
        ["범위", f"서울 {P['seoul_hubs']}거점 · 건물 {num(P['seoul_buildings'])} · 점포 {num(P['seoul_stores_dedup'])}"
                 f"(서울 전체 {num(SEOUL_STORES_TOTAL)}의 약 {100 * P['seoul_stores_dedup'] / SEOUL_STORES_TOTAL:.0f}%)"],
        ["집합건물 몫", f"상업 분모의 {shr(P['expos_share_of_commercial_denominator'])}"
                      f"({num(s['expos_units_by_lot']['capacity'])}호)"],
        ["단순 공실", f"일반 {pct(s['floor_ouln']['naive_vacancy_pct'])}(층 단위) · 집합 "
                    f"{pct(s['expos_units_by_lot']['naive_vacancy_pct'])}(필지 단위) — 집합은 규모 따라 "
                    f"{pct(b['1~4']['naive_vacancy_pct'])} → {pct(b['500~']['naive_vacancy_pct'])}"],
        ["대형 집합(100호 이상)", f"{num(P['expos_ge100']['lots'])}필지 · {num(P['expos_ge100']['units'])}호 = 집합 분모의 "
                             f"{shr(P['expos_ge100']['share_of_expos_units'])}"],
        ["부스형 호실", f"500호 이상 필지는 호실의 {shr(P['floor_match_by_unit_count']['500~']['units_lt10m2'])}가 10㎡ 미만"
                     f"(중앙 {P['floor_match_by_unit_count']['500~']['unit_area_median_m2']}㎡)"],
        ["층 단위 대조", f"공실 {pct(fm_all['naive_vacancy_lot_pct'])} → {pct(fm_all['naive_vacancy_floor_pct'])}로 더 부푼다"
                      f"(점포 층 기재 {shr(fm_all['store_floor_recorded'])})"],
        ["검증 앵커", "R-ONE 집합상가 상권 공실률(별도 계열 · 지금 미수집) · 1층 공실률(2026년 1분기부터)"],
    ]
    make_table(doc, rows, [4.2, 12.0], sizes=[9.0, 9.0], aligns=[L, L], bold_first_col=True)
    p = para(doc, before=20, after=0, line=1.5)
    run(p, "2026년 11월 30일 · 재현: python scripts/probe_collective_vacancy.py", size=9, color=MUTED)
    p = para(doc, before=0, after=0)
    run(p, "").add_break(WD_BREAK.PAGE)


def sec0(doc, P):
    h1(doc, "0", "한눈에 — 결론 다섯")
    b = P["expos_bands_by_capacity"]
    bullets(doc, [
        ("공공 조합만으로는 호실 정답이 안 나온다. ",
         "분모(전유부 호실)가 「점포 칸」이 아니고(대형 상가는 10㎡ 미만 부스가 대부분), 점포 자료의 층 칸이 집합건물에서 "
         f"{shr(P['floor_match_by_unit_count']['전체']['store_floor_recorded'])}만 채워져 있으며, 공실 정답 라벨이 0이다. "
         "층 단위로 좁히면 오히려 공실이 더 부푼다."),
        ("정답은 호실 명부를 가진 쪽에서 온다. ",
         "건물주(이미 있는 확인 매물) · 관리단 · 관리인 · 대규모점포관리자(집합상가 호실별 관리비 명부) · 정액 제휴 중개사 · "
         "층화 현장 표본. 공공데이터는 서울 전역 추정과 변화 감지(개업 · 폐업)를 맡는다."),
        ("집합상가는 규모별로 다르게 다룬다. ",
         f"19호 이하(필지 {num(b['1~4']['n'] + b['5~19']['n'])})는 범위로 추정 표시가 가능하고, 100호 이상"
         f"({num(P['expos_ge100']['lots'])}필지 · 집합 분모의 {shr(P['expos_ge100']['share_of_expos_units'])})은 "
         "숫자를 내지 않고 「관리단 확인 전」으로 둔다(근거 없는 값을 만들지 않는 원칙)."),
        ("실내 구성은 평면도 발급 경로를 그대로 쓴다. ",
         "계약 전: 건물주 동의 · 건물주 업로드(이미 있는 층 배치도 사진) · 중개 의뢰받은 제휴 중개사. 계약 뒤(Plan): "
         "창업자가 임차인으로서 평면도를 직접 발급받아 올린다 → 3D 트윈이 개략 배치에서 실측 도면으로 바뀐다."),
        ("검증 앵커가 있다 — 아직 받지 않았을 뿐이다. ",
         "R-ONE은 집합상가 공실률을 상권 단위 별도 계열로 공표한다(2025년 2분기 서울 9.27% · 용산역 37.53% 등, 보도). "
         "이 저장소는 소규모 · 중대형 계열만 받아 왔다. 1층 공실률도 2026년 1분기부터 새로 나온다."),
    ])
    note_box(doc, [
        ("그래서 — 세 층 구조", True),
        ("추정층(서울 전역 · 자동) + 확인층(일부 · 정답) + 검증층(R-ONE 앵커 · 현장 표본으로 추정층의 실력을 잰다). "
         "실내는 「계약 전 = 건물주 경로 · 계약 뒤 = 임차인 경로」. 0단계(2주 · 비용 0)는 앵커 수집과 로컬 PC 프로브 두 가지다(6장).", False),
    ], fill="F1F5F9", border=NAVY)


def sec1(doc):
    h1(doc, "1", "목표를 칸으로 쪼개기")
    body(doc, "「정확한 공실 정보」는 값 하나가 아니다. 창업자가 계약하기 전에 알아야 하는 칸으로 쪼개면, "
              "칸마다 정답을 가진 사람이 다르다. 이 표가 방식 선택의 기준이 된다.")
    rows = [
        ["칸", "뜻", "지금 PlaceOS", "정답을 가진 쪽"],
        ["공실 여부", "그 호실 · 층이 지금 비었나", "추정(층 단위 · 대표값은 일반건축물만)", "건물주 · 관리단"],
        ["공실 시작일", "언제부터 비었나", "없음(인허가 폐업일로 일부)", "건물주 · 관리단"],
        ["면적", "대장 전용면적과 계약 면적", "대장 전용(호실 균등분할)", "대장 + 건물주"],
        ["조건", "보증금 · 월세 · 관리비", "R-ONE 추정 월세 · Plan 계약 조건 칸", "건물주(권리금 칸은 직거래 규칙상 없음)"],
        ["들어갈 수 있나", "용도 · 행위제한 · 설비", "입점 점검(허가 판정 아님)", "대장 · 토지이음 · 건물주"],
        ["실내 구성", "벽 · 기둥 · 창 · 출입구 · 설비 위치", "규칙 배치(개략) + 건물주 사진(L3)", "평면도(현황도 · 등기 도면) · 스캔"],
    ]
    make_table(doc, rows, [2.4, 4.0, 5.0, 4.8], sizes=[8.8] * 4, aligns=[L] * 4, bold_first_col=True)


def sec2(doc, P, chart: Path | None):
    s, b, fm_rows, ctl = P["stock"], P["expos_bands_by_capacity"], P["floor_match_by_unit_count"], P["control_general_buildings"]
    h1(doc, "2", "실측 — 지금 데이터로 어디까지 되나")
    body(doc, f"서울(지번 코드 11로 시작) 건물이 있는 Gold 거점 {P['seoul_hubs']}곳의 건물 마스터 · 층별/호실 대장 · 점포 자료를 "
              "다시 셌다. API는 한 번도 부르지 않았다(재현: scripts/probe_collective_vacancy.py).")

    h2(doc, "2.1", "재고 — 집합건물이 상업 분모의 절반 가까이")
    rows = [["구분", "건물/필지", "분모", "활성 점포", "인허가", "단순 공실", "공실≥50%"]]
    for key, name, unit in (("floor_ouln", "일반건축물(층 단위)", "층"), ("expos_units_by_lot", "집합건물(필지 단위)", "호"),
                            ("floor_approx", "참고: 층수 근사", "층")):
        v = s[key]
        rows.append([name, num(v["n"]), f"{num(v['capacity'])}{unit}", num(v["active"]), num(v["licensed"]),
                     pct(v["naive_vacancy_pct"]), shr(v["share_buildings_vac_ge50"])])
    make_table(doc, rows, [3.6, 1.9, 2.3, 2.0, 1.8, 2.0, 2.0], sizes=[8.6] * 7, aligns=[L, R, R, R, R, R, R],
               bold_first_col=True)
    caption(doc, "단순 공실 = 1 − min(활성 점포, 분모) ÷ 분모. 집합은 필지(PNU)당 한 번만 센다 — 전유부 분모가 필지 단위라 "
                 "한 필지의 동(폴리곤)마다 같은 값이 반복되기 때문이다. 일반은 점포가 1곳이라도 있는 층을 찬 층으로 보므로 "
                 "집합(호실)과 잣대가 다르다. 「층수 근사」는 층별개요가 없어 층수로 분모를 만든 건물이라 이 문서의 비교에서 뺐다.")

    h2(doc, "2.2", "규모가 커질수록 공실이 부푼다")
    rows = [["규모", "필지", "분모(호)", "활성 점포", "인허가", "단순 공실", "공실≥50% 필지"]]
    for k in BANDS:
        v = b[k]
        rows.append([BAND_LABEL[k], num(v["n"]), num(v["capacity"]), num(v["active"]), num(v["licensed"]),
                     pct(v["naive_vacancy_pct"]), shr(v["share_buildings_vac_ge50"])])
    make_table(doc, rows, [2.4, 1.8, 2.3, 2.3, 2.0, 2.3, 3.1], sizes=[8.8] * 7, aligns=[L, R, R, R, R, R, R],
               bold_first_col=True)
    caption(doc, f"100호 이상 {num(P['expos_ge100']['lots'])}필지가 집합 분모 {num(s['expos_units_by_lot']['capacity'])}호 중 "
                 f"{num(P['expos_ge100']['units'])}호({shr(P['expos_ge100']['share_of_expos_units'])})를 차지한다. "
                 "상위는 강남고속버스터미널 상가 · 동대문 패션몰(에이피엠플레이스 · 맥스타일 · 디오트 · 청평화시장) · 용산 선인상가 · "
                 "국제전자센터처럼 작은 구분점포가 수백~수천 개인 상가다.")

    h2(doc, "2.3", "층 단위로 맞대도 나아지지 않는다")
    body(doc, f"호실 목록(층 · 호 · 면적)이 Gold에 있는 집합 {num(fm_rows['전체']['lots'])}필지(마스터 집합 필지의 부분집합)에서 "
              "호실과 점포를 층마다 맞대 보았다. 대조군은 같은 방식으로 잰 일반건축물이다.")
    rows = [["규모", "필지", "호실", "점포", "점포 층\n기재", "기재 층에\n상업 호실", "10㎡ 미만\n호실", "호실 면적\n중앙", "공실\n필지 단위", "공실\n층 단위"]]
    for k in BANDS + ["전체"]:
        v = fm_rows[k]
        rows.append([BAND_LABEL.get(k, "전체"), num(v["lots"]), num(v["units"]), num(v["stores"]),
                     shr(v["store_floor_recorded"]), shr(v["recorded_floor_has_commercial_unit"]), shr(v["units_lt10m2"]),
                     f"{v['unit_area_median_m2']}㎡", pct(v["naive_vacancy_lot_pct"]), pct(v["naive_vacancy_floor_pct"])])
    rows.append(["대조군\n일반건축물", num(ctl["lots"]), "—", num(ctl["stores"]), shr(ctl["store_floor_recorded"]),
                 f"{shr(ctl['recorded_floor_on_ledger'])}\n(대장 층)", "—", "—", "—", "—"])
    make_table(doc, rows, [1.9, 1.3, 1.5, 1.5, 1.5, 1.8, 2.0, 1.5, 1.6, 1.6], sizes=[7.8] * 10,
               aligns=[L] + [R] * 9, bold_first_col=True)
    caption(doc, "대조군은 대장의 「아무 층」과, 집합은 「상업 전유부가 있는 층」과 맞대므로 잣대가 다르다 — 70.5% 대 99.7% 차이의 일부는 "
                 "정의 탓이다. 그래도 결론은 같다: 점포 층 칸이 비어 있거나 상업 호실 없는 층을 가리켜, 층 단위로 좁히면 공실이 "
                 f"{pct(fm_rows['전체']['naive_vacancy_lot_pct'])}에서 {pct(fm_rows['전체']['naive_vacancy_floor_pct'])}로 더 부푼다. "
                 "Gold 점포 자료는 호수를 빼고 저장해 호 단위 대조는 로컬 PC의 원본(bronze)으로만 잴 수 있다(7장).")
    if chart:
        doc.add_picture(str(chart), width=Cm(16.2))
        doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
        caption(doc, f"그림 1. 집합건물 규모별 단순 공실률(왼쪽)과 10㎡ 미만 호실 비중(오른쪽) — 호실 목록이 있는 서울 집합 "
                     f"{num(fm_rows['전체']['lots'])}필지 · {num(fm_rows['전체']['units'])}호 · 점포 {num(fm_rows['전체']['stores'])}. "
                     "두 값이 함께 오른다: 부스형 호실이 많은 대형 상가일수록 「호실 = 점포 칸」 가정이 무너진다. 막대 아래 수는 필지 수.")

    h2(doc, "2.4", "독립 원천 교차 — 분자는 집합에서 특별히 빠지지 않는다")
    r = P["licensed_to_active_median"]
    body(doc, f"인허가(지방행정 인허가) 영업 건수 ÷ 상가정보 활성 점포의 건물별 중앙값은 일반 {r['floor_ouln']:.2f}, "
              f"집합 {r['expos_units_by_lot']:.2f}로 비슷하다. 2026-08-26 조사(feature-posting §0-R)의 「조인 버그가 아니다」와 같은 "
              "결론이다. 문제는 분자보다 분모(호실 ≠ 점포 칸)와 정답 부재다.")

    h2(doc, "2.5", "앵커와 맞대기 — 세 거점 모두 우리 값이 높다")
    rows = [["거점", "집합 단순 공실(전체)", "100호 미만", "100호 이상", "R-ONE 집합상가 상권(보도)"]]
    for v in P["hubs_vs_rone_reported"].values():
        a = v["all"]
        rows.append([v["rone_area"], f"{pct(a['naive_vacancy_pct'])}\n({num(a['n'])}필지 · {num(a['capacity'])}호)",
                     pct(v["lt100"]["naive_vacancy_pct"]) if v["lt100"]["naive_vacancy_pct"] is not None else "—",
                     pct(v["ge100"]["naive_vacancy_pct"]) if v["ge100"]["naive_vacancy_pct"] is not None else "—",
                     f"{v['rone_area']} {v['rone_pct']}%\n{v['note']}"])
    make_table(doc, rows, [1.8, 3.6, 2.0, 2.0, 6.8], sizes=[8.4] * 5, aligns=[L, R, R, R, L], bold_first_col=True)
    caption(doc, "세 곳(n=3)만이고 모집단도 다르다 — R-ONE은 상권의 표본 건물을 조사원이 재는 값, 우리 값은 거점 반경의 모든 집합 필지다. "
                 "시점도 다르다(R-ONE 2025년 1~2분기 보도 · Gold 2026년 10~11월). 결론이 아니라 「계열을 받아 서울 전 상권으로 제대로 "
                 "맞대 볼 가치가 있다」는 신호다. R-ONE 수치는 원자료로 대조하지 못했다(분기 표기가 매체마다 다름).")


GROUPS = [
    ("A", "분모 — 어떤 호실이 있나", [
        ("A1", "건축물대장 전유부 · 층별개요(전수)", "호실 · 층 · 면적 · 용도", "호실 ≠ 점포 칸(부스) · 용도 필터 불일치 · 수집 쿼터"),
        ("A2", "분모 보정 규칙(비점포 용도 제외 · 부스 병합)", "「점포 칸」 추정", "정답 라벨로 검증하기 전엔 가설"),
        ("A3", "도로명주소 상세주소(동 · 층 · 호)", "일반건축물 호실 주소", "부여된 건물만 · 범위 미확인"),
        ("A4", "관리단 · 관리사무소 호실 명부(관리비 부과 단위)", "실제 점포 칸 · 합친 부스", "제휴가 있어야 · 개인정보 최소화"),
        ("A5", "층별 안내도 · 분양 도면 디지털화", "호실 배치 · 번호", "관리단 허락 · 갱신이 드묾"),
    ]),
    ("B", "상태 신호 — 전수지만 잡음", [
        ("B1", "소상공인 상가정보(분기 · 층 · 호 칸)", "건물 · 층 단위 영업 흔적", "집합 점포 층 기재 63.8% · 호 기재율은 미측정"),
        ("B2", "지방행정 인허가(영업상태 · 폐업 · 소재지면적)", "개업 · 폐업 사건(변화 감지)", "허가 업종만 · 2026년 공공데이터포털로 통합"),
        ("B3", "업종 명부(NEIS 학원 — 주소에 층 · 호 62.4%)", "상층부 학원의 층 · 호", "그 업종만"),
        ("B4", "국세청 사업자 상태조회", "휴 · 폐업 여부", "사업자번호가 있어야"),
        ("B5", "카드 · POS 매출 흔적(데이터 제휴)", "영업 중 여부", "유료 · 계약 · 가명 처리"),
        ("B6", "전력 · 수도 사용량(지자체 협력)", "미사용 = 공실 후보", "빈집 사례 정밀도 51% · 개인정보 · 결합 절차"),
        ("B7", "자체 거리 촬영 + 「임대」 현수막 인식", "1층 · 외부 노출 호실의 변화", "실내 호실은 안 보임 · 얼굴 · 번호판 가림"),
        ("B8", "공공 임대 공고(온비드 · 지하도상가 · 지하상가 · SH · LH)", "그 재고의 공실 · 입찰", "민간 집합상가와 모집단 다름"),
    ]),
    ("C", "정답 공급 — 일부지만 확인", [
        ("C1", "건물주 직접 등록(확인 매물 · 이미 있음)", "상태 · 조건 · 사진 · 층 배치도", "참여한 건물주만 · 1층 밖이 몰림"),
        ("C2", "관리단 · 관리인 · 대규모점포관리자 제휴", "호실별 공실 명부", "정액 제휴만(건별 보수 금지)"),
        ("C3", "정액 제휴 공인중개사", "공실 · 조건 · 평면도(중개 의뢰 시)", "정액만 · 「중개」 명칭은 부정문만"),
        ("C4", "층화 현장 표본조사", "호실 정답 라벨", "인력 · 비용 · 표본만"),
        ("C5", "창업자 제보(사진)", "변화 신호", "허위 · 오용 — 확인 전엔 비공개"),
    ]),
    ("D", "실내 구성", [
        ("D1", "전유부 호실 면적 · 층(이미 있음)", "넓이 · 층", "모양 없음"),
        ("D2", "건축물현황도 평면도", "각 층 평면도", "소유자 동의 · 임차인 · 중개 의뢰 등만(규칙 11조 ③)"),
        ("D3", "등기 도면(구분건물 각 층 · 전유부분 평면도)", "호실 평면", "부속서류는 이해관계 있는 부분만(등기법 19조 ①)"),
        ("D4", "건물주 업로드 도면 사진 → 벡터화", "벽 · 문 선", "공개 학습셋(CubiCasa5K)은 비상업 — 사람 보정 먼저"),
        ("D5", "LiDAR 스캔(RoomPlan 등)", "실측 3D(벽 · 문 · 창)", "iOS 네이티브 · LiDAR 기기 — 빈 호실일 때 쉬움"),
        ("D6", "360 사진 → 방 배치 추정", "개략 배치", "정확도 · 모델 라이선스 확인 필요"),
        ("D7", "규칙 배치(planLayout · 이미 있음)", "개략 3D", "실측 아님 — 표기 유지"),
    ]),
    ("E", "검증 — 맞는지 아는 법", [
        ("E1", "R-ONE 집합상가 공실률(상권 · 별도 계열)", "상권 단위 앵커", "표본 조사 · 2026년 3분기 표본 개편"),
        ("E2", "R-ONE 1층 공실률(2026년 1분기~)", "1층 추정의 앵커", "시계열이 짧다"),
        ("E3", "층화 현장 표본(C4)", "호실 단위 정밀도 · 재현율", "n · 신뢰구간 필수"),
        ("E4", "공공 임대 상가 재고(B8)", "점검용 라벨", "모집단 다름 — 성능 보고에 쓰지 않음"),
    ]),
]

# 평가: (호실 정확도, 서울 전역, 갱신, 비용, 법·약관, 집합상가 적합, 판정)
VERDICT = {
    "A1": ("◐", "●", "월", "무료", "●", "◐", "채택 — 분모의 바탕"),
    "A2": ("◐", "●", "—", "낮음", "●", "●", "시험 → 라벨로 검증 뒤 채택"),
    "A3": ("◐", "?", "수시", "무료", "●", "○", "프로브 먼저"),
    "A4": ("●", "○", "월", "제휴", "●", "●", "대형 집합상가의 핵심"),
    "A5": ("◐", "○", "연", "낮음", "◐", "●", "A4 와 묶음"),
    "B1": ("○", "●", "분기", "무료", "●", "○", "채택 — 신호"),
    "B2": ("◐", "●", "일", "무료", "●", "◐", "채택 — 변화 감지"),
    "B3": ("◐", "◐", "수시", "무료", "●", "◐", "보조(이미 일부)"),
    "B4": ("●", "○", "실시간", "무료", "◐", "◐", "보조 — 확인 매물 점검"),
    "B5": ("●", "●", "월", "높음", "◐", "◐", "보류 — 매출 검증 단계에"),
    "B6": ("◐", "●", "월", "협력", "○", "●", "장기 — 서울시 협력"),
    "B7": ("◐", "◐", "분기", "중간", "◐", "○", "1층 보조"),
    "B8": ("●", "○", "수시", "무료", "●", "◐", "검증용 · 보조"),
    "C1": ("●", "◐", "실시간", "낮음", "●", "◐", "채택(이미) — 넓힌다"),
    "C2": ("●", "◐", "월", "제휴", "●", "●", "최우선 확장"),
    "C3": ("●", "◐", "수시", "정액", "●", "◐", "채택"),
    "C4": ("●", "○", "반기", "중간", "●", "●", "검증에 필수"),
    "C5": ("◐", "◐", "수시", "낮음", "◐", "◐", "보조 — 확인 전 비공개"),
    "D1": ("◐", "●", "월", "무료", "●", "●", "채택(이미)"),
    "D2": ("●", "○", "수시", "수수료", "●", "●", "채택 — 두 경로(6.3)"),
    "D3": ("●", "○", "—", "수수료", "●", "●", "건물주 경로 보조"),
    "D4": ("◐", "◐", "수시", "개발", "◐", "●", "사람 보정 도구 먼저"),
    "D5": ("●", "○", "건별", "기기", "●", "◐", "파일 업로드부터(USDZ)"),
    "D6": ("◐", "○", "건별", "낮음", "◐", "◐", "보류"),
    "D7": ("○", "●", "—", "낮음", "●", "◐", "대체용(표기 유지)"),
    "E1": ("—", "◐", "분기", "무료", "●", "●", "즉시 수집"),
    "E2": ("—", "◐", "분기", "무료", "●", "◐", "즉시 수집"),
    "E3": ("●", "○", "반기", "중간", "●", "●", "필수"),
    "E4": ("●", "○", "수시", "무료", "●", "○", "점검용만"),
}


def sec3(doc):
    h1(doc, "3", "브레인스토밍 — 쓸 수 있는 방식 29가지")
    body(doc, "다섯 갈래로 펼쳤다. A 분모(어떤 호실이 있나) · B 상태 신호(전수지만 잡음) · C 정답 공급(일부지만 확인) · "
              "D 실내 구성 · E 검증. 하면 안 되는 것은 따로 적었다.")
    for g, title, items in GROUPS:
        table_title(doc, f"{g}. {title}")
        rows = [["", "방식", "얻는 것", "핵심 제약"]] + [[k, m, got, lim] for k, m, got, lim in items]
        make_table(doc, rows, [1.0, 6.0, 4.0, 5.2], sizes=[8.6] * 4, aligns=[L] * 4, bold_first_col=True)
    note_box(doc, [
        ("하지 않는 것", True),
        ("포털 매물 크롤링(2026년 1월 항소심이 네이버 부동산 DB 복제에 8천만 원 배상 명령 · 보도) · 지도 서비스의 거리뷰 · 로드뷰 "
         "이미지 수집 · 분석(카카오는 캡처 · AI 활용 불가 답변, 구글 타일은 이미지 분석 금지, 네이버 API 약관은 목적 밖 저장 금지) · "
         "비상업 학습셋으로 상업 모델 학습 · 창업자 신용 점수 · 문의 · 계약 건별 보수(직거래 규칙).", False),
    ])


def sec4(doc):
    h1(doc, "4", "분석 — 평가표")
    body(doc, "● 높음 · 안전 / ◐ 중간 · 조건부 / ○ 낮음 · 제한 / ? 미측정. 「호실 정확도」는 그 방식만으로 호실 하나의 상태를 "
              "맞힐 수 있는 정도, 「집합상가」는 부스형 · 구분소유 상가에서 쓸 수 있는 정도다.")
    head = ["", "방식", "호실\n정확도", "서울\n전역", "갱신", "비용", "법 ·\n약관", "집합\n상가", "판정"]
    for g, title, items in GROUPS:
        table_title(doc, f"{g}. {title}")
        rows = [head] + [[k, m, *VERDICT[k]] for k, m, _, _ in items]
        make_table(doc, rows, [0.9, 4.9, 1.2, 1.1, 1.1, 1.2, 1.1, 1.1, 3.6], sizes=[8.0] * 9,
                   aligns=[L, L, C, C, C, C, C, C, L], bold_first_col=True)
    body(doc, "읽는 법: 「서울 전역」과 「호실 정확도」를 둘 다 ●로 가진 방식은 없다(B5 카드 매출은 유료 · 계약 단계라 보류). "
              "그래서 한 방식을 고르는 문제가 아니라, 전역 신호(A1 · B1 · B2)와 정답 공급(C1 · C2 · C3)을 겹치고 E로 재는 구조가 답이다.",
         before=6)


def sec5(doc):
    h1(doc, "5", "검증 — 확인한 사실과 근거")
    rows = [
        ["확인한 것", "결과", "근거", "PlaceOS 에 주는 뜻"],
        ["평면도 발급", "소유자 동의 또는 배우자 · 국가 · 경매 · 설계/시공/중개 의뢰받은 자 · 점검 의뢰받은 자 · 임차인 · "
                     "감정평가법인 · 다중이용 건축물 공익 목적만", "원문 — 건축물대장 규칙 제11조 ③(시행 2025-07-31)",
         "계약 전 = 건물주 동의 · 제휴 중개사, 계약 뒤 = 창업자(임차인) 직접"],
        ["등기 도면", "등기기록은 누구나 열람, 부속서류(도면)는 이해관계 있는 부분만", "원문 — 부동산등기법 제19조 ①(시행 2025-01-31)",
         "집합건물 전유부분 평면도는 소유자 경로로만"],
        ["관리인 신고", "전유부분 50개 이상 집합건물 관리인은 선임 사실을 구청에 신고(대규모점포 등 제외) · 2023-09-29부터 회계장부 의무 · "
                     "소관청 감독", "2차 — 집합건물법 제24조 ⑥ · 시행령 제5조의5 해설(원문 재확인 필요)",
         "대형 집합상가 관리 주체 목록을 구청 · 서울시와 함께 만들 수 있다"],
        ["대규모점포관리자", "대규모점포는 관리자가 구청에 신고 · 관리비 부과 권한", "2차 — 유통산업발전법 해설 기사",
         "테마 · 도매상가(동대문 등)의 제휴 창구"],
        ["R-ONE 집합상가", "상권 단위 공실률을 별도 계열로 공표(서울 2025년 2분기 9.27% · 4분기 9.3%) · 1층 공실률 2026년 1분기 신설 · "
                          "2026년 3분기 표본 개편(385 상권)", "2차 — 보도 3곳 교차(원자료 미대조)",
         "이 저장소는 소규모 · 중대형만 수집 — 집합 계열 추가가 0단계"],
        ["매물 포털 수집", "네이버 부동산 DB 복제에 항소심 8천만 원 배상(2026년 1월)", "2차 — 보도", "포털 수집 금지 유지"],
        ["지도 이미지", "카카오 로드뷰 캡처 · AI 활용 불가 답변 · 구글 타일 이미지 분석 금지", "2차 — 개발자 포럼 · 정책 문서",
         "거리 촬영은 자체 장비로만"],
        ["도면 학습셋", "CubiCasa5K = CC BY-NC 4.0(비상업)", "원문 — 저장소 LICENSE 파일", "상업 모델 학습에 쓰지 않는다"],
        ["LiDAR 스캔", "RoomPlan = LiDAR 아이폰 · 아이패드 · Swift · USDZ(파라메트릭) 내보내기 · 실내 전용",
         "Apple 개발자 문서", "PWA 원칙 — 먼저 스캔 파일 업로드만 받는다"],
        ["인허가 원천", "localdata.go.kr → 공공데이터포털 통합(2026년 1월 발표) · 영업상태 · 소재지면적 칸",
         "2차 — 보도 · 저장소 기록(2026-04-16 폐쇄)", "수집기는 이미 반영"],
        ["전기 · 수도 추정", "빈집 추정의 실제 빈집 판정률 평균 51%(2022~2024) → 집배원 확인 시범", "2차 — 보도",
         "B6 는 후보 생성용 · 현장 확인 필요"],
        ["지하도상가", "서울시설공단 25곳 2,788점포 · 공실은 입찰(온비드) · 점포 면적 · 업종 파일(연 1회)", "공단 FAQ · 공공데이터포털",
         "E4 점검용 라벨"],
    ]
    make_table(doc, rows, [2.4, 6.0, 3.9, 3.9], sizes=[8.0] * 4, aligns=[L] * 4, bold_first_col=True)
    caption(doc, "「원문」은 법령 · 라이선스 원본을 직접 받아 읽은 것, 「2차」는 보도 · 해설 · 포럼으로 확인한 것이다. "
                 "공공데이터포털 · R-ONE · 서울 열린데이터는 이 작업 환경의 네트워크 정책이 막아 원자료를 직접 받지 못했다.")


def sec6(doc, P):
    b = P["expos_bands_by_capacity"]
    h1(doc, "6", "권장안")
    h2(doc, "6.1", "세 층 구조")
    rows = [
        ["층", "무엇을", "원천", "화면 표기"],
        ["추정층\n(서울 전역 · 자동)", "호실 · 층 공실을 범위(하한~상한)로", "A1 분모 + A2 보정 · B1 · B2 · B3 신호", "「추정」 · 대형 집합은 숫자 없음"],
        ["확인층\n(일부 · 정답)", "호실 상태 · 조건 · 사진 · 도면", "C1 건물주 · C2 관리단 · C3 제휴 중개사", "「확인」(지금 배지 구분 그대로)"],
        ["검증층\n(화면 밖)", "추정층의 실력을 잰다", "E1 · E2 R-ONE 앵커 · E3 현장 표본", "KPI — 무정보 기준 대비 · n · 구간"],
    ]
    make_table(doc, rows, [3.0, 4.2, 5.0, 4.0], sizes=[8.6] * 4, aligns=[L] * 4, bold_first_col=True)

    h2(doc, "6.2", "집합상가 규모별 처리 규칙")
    small_n = b["1~4"]["n"] + b["5~19"]["n"]
    small_cap = b["1~4"]["capacity"] + b["5~19"]["capacity"]
    rows = [
        ["규모", "필지 · 분모", "단순 공실", "표시", "확인 경로"],
        ["19호 이하(근생형)", f"{num(small_n)} · {num(small_cap)}호",
         f"{pct(b['1~4']['naive_vacancy_pct'])}~{pct(b['5~19']['naive_vacancy_pct'])}", "추정 범위 표시 가능(R-ONE 보정 뒤)", "건물주 · 중개사"],
        ["20~99호", f"{num(b['20~99']['n'])} · {num(b['20~99']['capacity'])}호", pct(b["20~99"]["naive_vacancy_pct"]),
         "추정 + 「확인 전」 경고", "관리단 2순위"],
        ["100호 이상(테마 · 도매)", f"{num(P['expos_ge100']['lots'])} · {num(P['expos_ge100']['units'])}호",
         f"{pct(b['100~499']['naive_vacancy_pct'])}~{pct(b['500~']['naive_vacancy_pct'])}", "숫자 없음 — 「관리단 확인 전」",
         "관리단 · 대규모점포관리자 1순위"],
    ]
    make_table(doc, rows, [3.6, 3.2, 2.4, 4.0, 3.0], sizes=[8.6] * 5, aligns=[L, R, R, L, L], bold_first_col=True)
    caption(doc, "100호 이상을 숫자 없이 두는 것은 근거 없는 값을 만들지 않는 원칙(fail-closed)이다 — 지금도 대표 공실률은 "
                 "일반건축물만 센다. 이 규칙을 화면에 반영할지는 사용자 결정이다(7장).")

    h2(doc, "6.3", "실내 구성 — 두 경로")
    rows = [
        ["시점", "경로", "법적 근거", "PlaceOS 화면"],
        ["계약 전\n(Page · Proposal)", "건물주가 평면도를 직접 발급해 올리거나 발급에 동의 · 제휴 중개사가 중개 의뢰를 받아 발급",
         "규칙 11조 ③ 본문(동의) · 4호 가목(중개 의뢰)", "이미 있는 「층 배치도 사진」(L3)에 평면도 칸"],
        ["계약 뒤\n(Plan)", "창업자가 임차인으로서 평면도를 직접 발급 → 「상권 맞춤 인테리어」에 올림 · 빈 호실 스캔 파일(USDZ)",
         "규칙 11조 ③ 5호(임차인)", "3D 트윈이 개략 배치 → 실측 도면 기반으로"],
        ["대체", "규칙 배치(외곽선 · 대장 면적)", "—", "「실측 도면 아님」 표기 유지"],
    ]
    make_table(doc, rows, [2.6, 6.2, 3.6, 3.8], sizes=[8.4] * 4, aligns=[L] * 4, bold_first_col=True)

    h2(doc, "6.4", "단계별 로드맵 · 통과 기준")
    rows = [
        ["단계", "기간 · 비용", "할 일", "통과 기준(KPI 네 규칙)"],
        ["0", "2주 · 0원", "① R-ONE 집합상가 · 1층 공실률 계열 수집(통계표 ID 확인 · 로컬 키) ② 원본 점포 자료의 호수 채움률 · 전유부 "
                         "호 매칭률 프로브(로컬 PC) ③ 100호 이상 집합 목록 + 관리 주체(대규모점포 여부) ④ 분모 보정 규칙 후보",
         "R-ONE 상권 ↔ 거점 매핑표 · 호수 채움률 수치 · 대형 집합 목록"],
        ["1", "1~2개월", "시범 상권 1곳 층화 현장조사(호실 라벨 약 400개 — ±5%p 수준, 건물 묶음 효과면 더) · 관리단 제휴 시범 2~3곳",
         "추정층 vs 무정보 기준(서울 집합 평균)의 차이 · n · 95% 구간 — 구간이 기준을 품으면 「구분불가」"],
        ["2", "3~6개월", "건물주 흐름에 「평면도 발급 동의 · 올리기」 · Plan 에 「임차인 평면도 · 스캔 파일 올리기」 · 서울 전역 대장 · 점포 일괄",
         "확인 매물 비율 · 도면 있는 공실 비율(계측기부터)"],
        ["3", "6개월~", "서울시 협력(전력 · 수도 가명결합 후보 · 관리인 선임 신고 명부) · 자체 1층 촬영 주기화",
         "후보 정밀도가 빈집 사례 51%를 넘는가"],
    ]
    make_table(doc, rows, [1.0, 2.2, 8.0, 5.0], sizes=[8.4] * 4, aligns=[C, L, L, L], bold_first_col=True)


def lbullets(doc, items, *, size=10.5, after=4):
    """bullets 와 같되 왼쪽 정렬 — 긴 경로 · URL 이 양쪽 정렬로 벌어지지 않게."""
    from docx.shared import Cm as _Cm
    for it in items:
        p = para(doc, after=after, line=1.45, indent=0.5, align=L)
        p.paragraph_format.first_line_indent = _Cm(-0.5)
        run(p, "—  ", size=size, bold=True, color=ACCENT)
        if isinstance(it, tuple):
            run(p, it[0], size=size, bold=True, color=NAVY)
            run(p, it[1], size=size)
        else:
            run(p, it, size=size)


def sec7(doc):
    h1(doc, "7", "다음 프로브 · 정하지 않은 것")
    h2(doc, "7.1", "로컬 PC 에서 재야 하는 것(키 · 원본 자료가 거기 있다)")
    lbullets(doc, [
        ("호수 채움률 · 호 매칭률 — ", "bronze/<거점>/stores_raw.json 의 hoNo 가 집합 필지 점포에서 몇 %나 채워졌고, 그 값이 전유부 "
                                   "호(ho)와 몇 % 맞나. 절반을 넘으면 B1 이 호실 단위 신호로 올라간다."),
        ("R-ONE 집합상가 통계표 ID — ", "SttsApiTbl.do 목록에서 「집합」 표를 찾아 data/config/rone_districts.SERIES_TABLES 에 "
                                      "vac_mall 계열로 더한다 → 서울 상권 ↔ 거점 매핑."),
        ("상세주소(동 · 층 · 호) 범위 — ", "도로명주소 상세주소가 부여된 일반건축물 상가가 서울에 얼마나 되나."),
    ])
    h2(doc, "7.2", "사용자가 정할 것")
    bullets(doc, [
        "100호 이상 집합상가의 공실 숫자를 화면에서 내리고 「관리단 확인 전」으로 둘지",
        "관리단 제휴의 대가 구조 — 직거래 규칙상 정액 광고 · 구독만(건별 · 성사 보수 금지)",
        "시범 상권 1곳의 현장조사 인력 · 예산",
        "LiDAR 스캔용 네이티브 앱을 만들지(PWA 원칙 예외) — 아니면 스캔 파일 업로드만",
    ])


def appendix(doc):
    h1(doc, "부록", "프로브 명령 · 출처")
    lbullets(doc, [
        "python scripts/probe_collective_vacancy.py → reports/collective_vacancy_probe_2026-11-30.json(이 문서의 모든 수)",
        "법령 원문: law.go.kr LSW/lsInfoR.do?lsiSeq=273103(건축물대장 규칙 · 시행 2025-07-31) · lsiSeq=265377(부동산등기법 · 시행 2025-01-31)",
        "CubiCasa5K: raw.githubusercontent.com/CubiCasa/CubiCasa5k/master/LICENSE",
    ], size=8.8)
    table_title(doc, "출처(2차 포함)")
    srcs = [
        "R-ONE 집합상가 상권 공실률 보도 — fnnews.com/news/202508121847000087 · landvalueup.hankyung.com/issuecheck-20250520-0700 · news1.kr/realestate/general/5786465",
        "R-ONE 2025년 4분기 · 1층 공실률 — newsis.com/view/NISX20260128_0003493893 · newsis.com/view/NISX20260430_0003613114 · 2026년 3분기 표본 개편 biz.sbs.co.kr/amp/article/20000343101",
        "평면도 발급 범위 개정 — korea.kr/news/policyNewsView.do?newsId=148890076",
        "집합건물법 제24조 · 관리단 개정 해설 — korea.legal(제24조) · lawtalk.co.kr/posts/70553",
        "대규모점포관리자 — segye.com/newsView/20200612508229",
        "포털 DB 복제 판결 보도 — hankyung.com/article/202601040488i",
        "지도 이미지 약관 — devtalk.kakao.com/t/ai/151931 · developers.google.com/maps/documentation/tile/policies",
        "RoomPlan — developer.apple.com/augmented-reality/roomplan",
        "인허가 통합 — khan.co.kr/article/202601251400011",
        "빈집 추정 정확도 — dailian.co.kr/news/view/1585286",
        "지하도상가 — sisul.or.kr 지하도상가 FAQ · data.go.kr 15154302 · 15154343",
        "상가정보 파일(분기 · CSV) — data.go.kr/data/15083033/fileData.do · 상세주소 팝업 API data.go.kr/data/15056797",
    ]
    lbullets(doc, srcs, size=8.4, after=2)


def build_document(out_path: Path, P: dict, chart: Path | None) -> Path:
    doc = Document()
    sec = setup(doc)
    add_footer(sec, "PlaceOS · 서울 집합상가 공실 · 실내 구성 — 2026-11-30")
    cover(doc, P)
    sec0(doc, P)
    sec1(doc)
    sec2(doc, P, chart)
    sec3(doc)
    sec4(doc)
    sec5(doc)
    sec6(doc, P)
    sec7(doc)
    appendix(doc)
    doc.save(out_path)
    return out_path


def check_glyphs(docx_path: Path, font_path: Path) -> None:
    from build_business_plan_docx import used_chars
    from fontTools.ttLib import TTFont
    cmap = TTFont(str(font_path)).getBestCmap()
    missing = sorted(c for c in used_chars(docx_path) if c.strip() and ord(c) not in cmap)
    print(f"  · 폰트에 없는 글자: {''.join(missing) if missing else '없음'}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("-o", "--out", default="PlaceOS_서울집합상가_공실실내_2026-11-30.docx")
    ap.add_argument("--fonts", default=None, help="폰트 캐시 디렉터리(기본: 임시 디렉터리)")
    args = ap.parse_args()
    P = json.loads(PROBE.read_text(encoding="utf-8"))
    out = Path(args.out).resolve()
    with tempfile.TemporaryDirectory() as td:
        work = Path(td)
        fonts = fetch_fonts(Path(args.fonts).resolve() if args.fonts else work / "fonts")
        png = work / "fig1.png"
        chart = png if render_chart(P["floor_match_by_unit_count"], fonts, png) else None
        if chart:
            keep = out.with_suffix(".fig1.png")
            keep.write_bytes(png.read_bytes())
            print(f"  · 그림 사본: {keep}")
        build_document(out, P, chart)
        check_glyphs(out, fonts["regular"])
        embed_fonts(out, fonts, work)
        verify_embedding(out)
    print(f"완료: {out} ({out.stat().st_size:,}B)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
