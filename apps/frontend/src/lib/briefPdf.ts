/**
 * 입점 희망서 PDF — Proposal 「입점 희망서 작성」의 양식(①~⑥)을 A4 쪽으로 그려 PDF 로 만든다(2026-11-29).
 *
 * 양식은 사용자가 한/글에서 다듬은 「PlaceOS 입점 희망서(최소 양식)」 그대로다 — 이름표 30mm + 36mm × 4칸 격자 · 문구 · ⑥ 기타 사항.
 * 화면(BriefForm)과 PDF 가 같은 선택지 문구를 쓰게 여기 한 곳에 둔다(문구가 어긋나면 고른 칸이 PDF 에서 □ 로 남는다 — 예시 HTML 에서 겪었다).
 *
 * - 라이브러리 없이 브라우저에서 만든다: 쪽마다 캔버스에 그리고(브라우저 글꼴이라 어떤 한글도 그대로) JPEG 로 바꿔 PDF 1.4 에 한 쪽씩 담는다.
 *   ⚠ 쪽이 그림이라 PDF 안의 글자를 고를 수 없다 — 글꼴을 넣은 PDF 는 서버 쪽 후속 과제다.
 * - 건물주에게 건네는 문서라 **건물주가 볼 칸만** 넣는다 — 출처 표시 · 나만 보는 칸(객단가 등) · 참고 값(L16)은 넣지 않는다.
 * - 비운 칸은 손으로 적을 수 있게 밑줄로 남기고, 고른 선택지는 ■ · 안 고른 것은 □ 로 그린다.
 */

export const BRIEF_TERMS = ["1년", "2년", "3년", "5년 이상"] as const;
export const BRIEF_VAT = ["별도", "포함"] as const;
export const BRIEF_FREE_YES = "공사 기간 무상 임대(렌트프리)";
export const BRIEF_FREE_NO = "필요 없어요";
export const BRIEF_OWN = ["개인 매장", "가맹점"] as const;
export const BRIEF_LATE = "밤 10시 넘어서도 영업";
export const BRIEF_NOISE = ["거의 없어요", "냄새·연기", "음악·소음", "진동(기계)"] as const;
export const BRIEF_UTIL = ["배기(후드·덕트)", "급수·배수", "가스", "전력 증설"] as const;
export const BRIEF_WORK = ["내부 마감만", "설비 공사", "간판 설치", "기타"] as const;
export const BRIEF_RESTORE = ["계약이 끝나면 원래대로 돌려놓을게요", "남길 시설은 건물주와 협의해요"] as const;
export const BRIEF_PARTY = ["예비 창업자", "개인사업자", "법인"] as const;
export const BRIEF_PATH = ["건물주와 직접 계약해요", "공인중개사를 통해 계약해요"] as const;
export const BRIEF_ETC_MAX = 300;

/** 양식 아래 「확인해 주세요」 — 네 번째 줄은 직거래 고지문(DIRECT_NOTICE)과 같은 글이다 */
export const BRIEF_NOTES = [
  "이 희망서는 계약 이야기를 시작하려는 문서이며 임대차 계약의 청약이나 계약이 아니에요. 임대 조건은 건물주와 창업자가 직접 정해요.",
  "꼭 필요한 정보만 적어요. 주민등록번호·자금·신용 정보는 적지 않고, 신원 확인은 계약서를 쓸 때 당사자끼리 해요.",
  "합의한 공사·간판·원상복구·무상 임대는 계약서 특약에 적어 두고, 업종에 맞는 건축물 용도와 신고·허가 요건은 계약 전에 확인하세요.",
  "PlaceOS는 부동산 중개를 하지 않으며 중개보수·성사 수수료를 받지 않습니다. 임대 조건은 건물주와 직접 정하고, 계약서 검토가 필요하면 변호사·법무사 등 전문가와 상의하세요.",
] as const;

/** 양식 칸 — 모두 문자열(빈 문자열 = 비움) · 여러 개 고르는 칸은 배열 */
export interface BriefValues {
  building: string; floor: string; unit: string; area: string;
  deposit: string; rent: string; maint: string; vat: string;
  term: string; year: string; month: string; day: string; bizMonth: string; bizDay: string;
  free: string; freeMonths: string;
  industry: string; sells: string; own: string; brand: string;
  open: string; close: string; off: string; late: boolean;
  noise: string[]; permit: string;
  weeks: string; util: string[]; work: string[]; restore: string;
  party: string; company: string; name: string; contact: string; path: string;
  etc: string;
}

export const emptyBrief = (): BriefValues => ({
  building: "", floor: "", unit: "", area: "", deposit: "", rent: "", maint: "", vat: "",
  term: "", year: "", month: "", day: "", bizMonth: "", bizDay: "", free: "", freeMonths: "",
  industry: "", sells: "", own: "", brand: "", open: "", close: "", off: "", late: false,
  noise: [], permit: "", weeks: "", util: [], work: [], restore: "",
  party: "", company: "", name: "", contact: "", path: "", etc: "",
});

/** 보내기 전에 꼭 있어야 하는 칸(화면의 빨간 점과 같다) */
export const BRIEF_REQUIRED: (keyof BriefValues)[] = ["building", "floor", "deposit", "rent", "term", "year", "month", "industry", "party", "path"];
export const briefMissing = (v: BriefValues) => BRIEF_REQUIRED.filter((k) => {
  const x = v[k];
  return Array.isArray(x) ? x.length === 0 : typeof x === "string" ? !x.trim() : !x;
});

/* ── PDF 내용 모델 ─────────────────────────────────────────────────────────── */
/** 칸: 글 하나면 1칸, [글, 칸 수] 면 그만큼 합친 칸 */
export type BriefCell = string | [string, number];
export interface BriefSection {
  title: string;
  sub: string;
  /** 머리 칸 오른쪽 글(④ 「공사 약 _ 주」) */
  right?: string;
  /** ⑥ 처럼 이름표 없는 한 칸(빈 문자열이면 손으로 쓸 빈 칸) */
  free?: string;
  /** [이름표, 값] — 값이 글이면 1~4칸을 합친 칸, 배열이면 칸마다 */
  rows: [string, string | BriefCell[]][];
}

export const blank = (s: string, n = 8) => (s.trim() ? s.trim() : "_".repeat(n));
export const money = (s: string) => {
  const n = Number(s.replace(/,/g, ""));
  return s.trim() && Number.isFinite(n) ? n.toLocaleString("ko-KR") : "________";
};
const mark = (on: boolean, label: string) => `${on ? "■" : "□"} ${label}`;

/** 화면의 칸 값 → PDF 에 그릴 줄(한/글 양식의 칸 나눔 그대로) */
export function briefPdfModel(v: BriefValues): BriefSection[] {
  const pick = (cur: string, label: string) => mark(cur === label, label);
  const many = (cur: string[], label: string) => mark(cur.includes(label), label);
  return [
    { title: "① 계약하고 싶은 자리", sub: "건물주가 어느 공실인지 바로 알 수 있게 적어요", rows: [
      ["건물·주소", blank(v.building, 44)],
      ["층·호실·면적", [`${blank(v.floor, 5)} 층`, `${blank(v.unit, 5)} 호`, [`전용 면적  ${blank(v.area, 5)} ㎡`, 2]]],
    ] },
    { title: "② 희망 임대 조건", sub: "창업자가 바라는 조건이에요 — 최종 조건은 건물주와 함께 정해요", rows: [
      ["보증금·월세", `보증금  ${money(v.deposit)} 만 원            월세  ${money(v.rent)} 만 원`],
      ["관리비·부가세", `관리비  ${money(v.maint)} 만 원            부가세(월세)  ${pick(v.vat, "별도")}   ${pick(v.vat, "포함")}`],
      ["계약 기간", BRIEF_TERMS.map((t) => pick(v.term, t))],
      ["입주 희망일", `${blank(v.year, 6)} 년  ${blank(v.month, 4)} 월  ${blank(v.day, 4)} 일부터          영업 시작 희망  ${blank(v.bizMonth, 4)} 월  ${blank(v.bizDay, 4)} 일`],
      ["무상 임대", `${pick(v.free, BRIEF_FREE_YES)}  ${blank(v.freeMonths, 4)} 개월 협의를 원해요          ${pick(v.free, BRIEF_FREE_NO)}`],
    ] },
    { title: "③ 들어올 가게", sub: "건물 용도와 이웃 입점사에 맞는지 보는 정보예요", rows: [
      ["업종", `${blank(v.industry, 14)}          주로 파는 것  ${blank(v.sells, 22)}`],
      ["운영 형태", [pick(v.own, "개인 매장"), pick(v.own, "가맹점"), [`브랜드(가맹점이면)  ${blank(v.brand, 14)}`, 2]]],
      ["영업 시간", `${blank(v.open, 4)} 시 ~ ${blank(v.close, 4)} 시        쉬는 날  ${blank(v.off, 10)}        ${mark(v.late, BRIEF_LATE)}`],
      ["냄새·소음", BRIEF_NOISE.map((t) => many(v.noise, t))],
      ["신고·허가", v.permit.trim() || "__________________________        예: 휴게음식점 영업신고 · 학원 등록"],
    ] },
    { title: "④ 설비·공사", sub: "건물에 손대는 범위예요 — 필요한 것만 표시해요", right: `공사  약 ${blank(v.weeks, 4)} 주`, rows: [
      ["필요 설비", BRIEF_UTIL.map((t) => many(v.util, t))],
      ["공사·간판", BRIEF_WORK.map((t) => many(v.work, t))],
      ["원상복구", BRIEF_RESTORE.map((t) => pick(v.restore, t)).join("      ")],
    ] },
    { title: "⑤ 계약하는 사람", sub: "연락과 계약서 작성에 필요한 최소한의 정보예요", rows: [
      ["계약 주체", [...BRIEF_PARTY.map((t) => pick(v.party, t)), `상호  ${blank(v.company, 10)}`]],
      ["이름·연락처", [`이름  ${blank(v.name, 10)}`, [`연락처  ${blank(v.contact, 20)}    (전화·이메일 중 하나)`, 3]]],
      ["계약 방법", BRIEF_PATH.map((t) => pick(v.path, t)).join("          ")],
    ] },
    { title: "⑥ 기타 사항", sub: "", free: v.etc.trim(), rows: [] },
  ];
}

/** 저장할 파일 이름 — 「입점희망서_{건물}_{층}층_{호}호_{YYYYMMDD}.pdf」(파일 이름에 못 쓰는 글자는 뺀다) */
export function briefPdfName(v: BriefValues, date = new Date()): string {
  const stamp = `${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}${String(date.getDate()).padStart(2, "0")}`;
  const bld = v.building.split("·")[0].replace(/\s+/g, "").replace(/[\\/:*?"<>|]/g, "").slice(0, 40);
  const where = [bld, v.floor.trim() && `${v.floor.trim()}층`, v.unit.trim() && `${v.unit.trim()}호`].filter(Boolean).join("_");
  return `입점희망서_${where ? `${where}_` : ""}${stamp}.pdf`;
}

/* ── 그리기(캔버스) ─────────────────────────────────────────────────────── */
const MMPX = 8;                                   // 1mm = 8px → A4 1680 × 2376(약 203dpi)
const PW = 210 * MMPX, PH = 297 * MMPX;
const ML = 18, MR = 18, MT = 12, MB = 16;
const PX = (mm: number) => mm * MMPX;
const PT = (pt: number) => (pt * 25.4 / 72) * MMPX;
const X0 = PX(ML), WIDTH = PX(210 - ML - MR), YMAX = PX(297 - MB);
const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", "맑은 고딕", "Noto Sans KR", "NanumGothic", sans-serif';
const INK = "#1F2937", MUTED = "#5B6470", TEAL = "#08626D", HEAD = "#E8F5F6", LABEL = "#F3F6F7", LINE = "#8A939B", FRAME = "#2B3138";

type Ctx = CanvasRenderingContext2D;
const font = (g: Ctx, size: number, bold = false) => { g.font = `${bold ? 700 : 400} ${PT(size)}px ${FONT}`; };

/** 띄어쓰기 단위로 줄을 나누고, 한 낱말이 칸보다 길면 글자 단위로 자른다 */
export function wrapText(measure: (s: string) => number, text: string, maxW: number): string[] {
  const out: string[] = [];
  let line = "";
  for (const part of text.split(/(\s+)/)) {
    if (measure(line + part) <= maxW) { line += part; continue; }
    if (line.trim()) out.push(line.trimEnd());
    line = part.trimStart();
    while (line && measure(line) > maxW) {
      let k = line.length;
      while (k > 1 && measure(line.slice(0, k)) > maxW) k--;
      out.push(line.slice(0, k));
      line = line.slice(k);
    }
  }
  if (line.trim()) out.push(line.trimEnd());
  return out.length ? out : [""];
}

function newPage(): { c: HTMLCanvasElement; g: Ctx } {
  const c = document.createElement("canvas");
  c.width = PW; c.height = PH;
  const g = c.getContext("2d");
  if (!g) throw new Error("이 브라우저는 캔버스를 그릴 수 없어요");
  g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, PW, PH);
  g.textBaseline = "middle";
  return { c, g };
}

/** 양식을 A4 쪽들로 그린다(넘치면 다음 쪽 · 한 칸 묶음은 쪽에서 자르지 않는다) */
export interface FormPagesOptions {
  date?: Date; signer?: string;
  /** 머리 제목 · 한 줄 설명 · 「확인해 주세요」 글 — 안 주면 입점 희망서 것 */
  title?: string; subtitle?: string; notes?: readonly string[];
  /** 맨 아래에 「건물주 확인 (서명)」 줄을 더한다 — 건물주가 읽었다는 표시(2026-11-29 Plan 사전 안내서) */
  ownerAck?: boolean;
}
export function drawBriefPages(model: BriefSection[], opt: FormPagesOptions = {}): HTMLCanvasElement[] {
  const date = opt.date ?? new Date();
  const pages = [newPage()];
  let cur = pages[0];
  let y = PX(MT);
  const next = () => { cur = newPage(); pages.push(cur); y = PX(MT); };
  let g = cur.g;
  g.textAlign = "center"; g.fillStyle = INK; font(g, 22, true);
  g.fillText(opt.title ?? "입 점 희 망 서", PW / 2, y + PT(22) * 0.6); y += PT(22) * 1.35;
  font(g, 9); g.fillStyle = MUTED;
  g.fillText(opt.subtitle ?? "공실 계약을 위해 창업자가 건물주에게 건네는 최소한의 정보예요   ·   PlaceOS 양식", PW / 2, y + PT(9) * 0.6);
  y += PT(9) * 1.6 + PX(2);
  g.textAlign = "left";

  const LAB = PX(30), COL = PX(36), padX = PX(2.4), padY = PX(1.1), lh = PT(10) * 1.35, headH = PX(7.4);
  for (const sec of model) {
    font(cur.g, 10);
    const measure = (s: string) => cur.g.measureText(s).width;
    const rows = sec.rows.map(([label, value]) => {
      const cells = (Array.isArray(value) ? value : [[value, 4] as [string, number]]).map((c) => {
        const [text, span] = Array.isArray(c) ? c : [c, 1];
        return { span, lines: wrapText(measure, text, COL * span - padX * 2) };
      });
      return { label, cells, h: Math.max(PX(7), Math.max(...cells.map((c) => c.lines.length)) * lh + padY * 2) };
    });
    const isFree = sec.free !== undefined;
    const freeLines = isFree && sec.free ? wrapText(measure, sec.free, WIDTH - padX * 2) : [];
    const freeH = isFree ? Math.max(PX(14), freeLines.length * lh + padY * 2) : 0;
    const total = headH + (isFree ? freeH : rows.reduce((t, r) => t + r.h, 0));
    if (y + total > YMAX && y > PX(MT) + 1) next();
    g = cur.g;
    const top = y;
    g.fillStyle = HEAD; g.fillRect(X0, y, WIDTH, headH);
    font(g, 10.5, true); g.fillStyle = TEAL; g.fillText(sec.title, X0 + padX, y + headH / 2);
    const tw = g.measureText(sec.title).width;
    if (sec.sub) { font(g, 9); g.fillStyle = MUTED; g.fillText(`·  ${sec.sub}`, X0 + padX + tw + PX(3), y + headH / 2); }
    if (sec.right) { font(g, 10, true); g.fillStyle = TEAL; g.textAlign = "right"; g.fillText(sec.right, X0 + WIDTH - padX, y + headH / 2); g.textAlign = "left"; }
    y += headH;
    g.strokeStyle = LINE; g.lineWidth = 1.3;
    if (isFree) {
      g.beginPath(); g.moveTo(X0, y); g.lineTo(X0 + WIDTH, y); g.stroke();
      font(g, 10); g.fillStyle = INK;
      freeLines.forEach((ln, i) => g.fillText(ln, X0 + padX, y + padY + lh / 2 + i * lh));
      y += freeH;
    }
    for (const r of rows) {
      g.fillStyle = LABEL; g.fillRect(X0, y, LAB, r.h);
      g.strokeStyle = LINE; g.lineWidth = 1.3;
      g.beginPath(); g.moveTo(X0, y); g.lineTo(X0 + WIDTH, y); g.moveTo(X0 + LAB, y); g.lineTo(X0 + LAB, y + r.h); g.stroke();
      font(g, 10, true); g.fillStyle = INK; g.textAlign = "center";
      g.fillText(r.label, X0 + LAB / 2, y + r.h / 2); g.textAlign = "left";
      font(g, 10); g.fillStyle = INK;
      let cx = X0 + LAB;
      r.cells.forEach((c, k) => {
        const y0 = y + (r.h - c.lines.length * lh) / 2 + lh / 2;
        c.lines.forEach((ln, i) => g.fillText(ln, cx + padX, y0 + i * lh));
        cx += COL * c.span;
        if (k < r.cells.length - 1) { g.beginPath(); g.moveTo(cx, y); g.lineTo(cx, y + r.h); g.stroke(); }
      });
      y += r.h;
    }
    g.strokeStyle = FRAME; g.lineWidth = PX(0.4); g.strokeRect(X0, top, WIDTH, y - top);
    y += PX(2.2);
  }

  font(cur.g, 8.5);
  const nlh = PT(8.5) * 1.45, ind = PX(3.4);
  const wrapped = (opt.notes ?? BRIEF_NOTES).map((t) => wrapText((s) => cur.g.measureText(s).width, t, WIDTH - ind));
  const notesH = PT(9.5) * 1.8 + wrapped.reduce((t, w) => t + w.length * nlh + PX(0.6), 0) + PX(9) + (opt.ownerAck ? PX(10) : 0);
  if (y + notesH > YMAX) next();
  g = cur.g;
  font(g, 9.5, true); g.fillStyle = INK; g.fillText("확인해 주세요", X0, y + PT(9.5) * 0.6); y += PT(9.5) * 1.8;
  font(g, 8.5); g.fillStyle = MUTED;
  for (const lines of wrapped) {
    g.fillText("•", X0 + PX(0.6), y + nlh / 2);
    for (const ln of lines) { g.fillText(ln, X0 + ind, y + nlh / 2); y += nlh; }
    y += PX(0.6);
  }
  y += PX(6);
  font(g, 10); g.fillStyle = INK; g.textAlign = "right";
  g.fillText(`작성일   ${date.getFullYear()}년  ${date.getMonth() + 1}월  ${date.getDate()}일              작성자   ${opt.signer?.trim() || "____________________"}   (서명)`, X0 + WIDTH, y);
  if (opt.ownerAck) {
    y += PX(10);
    g.fillText("건물주 확인   읽고 알았어요   확인일 ____년 ____월 ____일          건물주 ____________________   (서명)", X0 + WIDTH, y);
  }
  g.textAlign = "left";
  pages.forEach((p, i) => {
    font(p.g, 8.5); p.g.fillStyle = LINE; p.g.textAlign = "center";
    p.g.fillText(`- ${i + 1} -`, PW / 2, PH - PX(10));
    p.g.textAlign = "left";
  });
  return pages.map((p) => p.c);
}

/* ── PDF 파일(JPEG 쪽만 담는 PDF 1.4 · DCTDecode) ─────────────────────────── */
export interface PdfImage { bytes: Uint8Array; width: number; height: number }

const utf16Hex = (s: string) => "<FEFF" + Array.from({ length: s.length }, (_, i) => s.charCodeAt(i).toString(16).toUpperCase().padStart(4, "0")).join("") + ">";

/** 쪽 그림들을 A4 PDF 로 묶는다. 객체: 1 카탈로그 · 2 쪽 묶음 · 3 정보 · 쪽마다 (쪽 · 내용 · 그림) */
export function buildPdf(images: PdfImage[], title: string, when = new Date()): Blob {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const put = (d: string | Uint8Array) => { const u = typeof d === "string" ? enc.encode(d) : d; chunks.push(u); size += u.length; };
  const obj = (n: number, body: () => void) => { offsets[n] = size; put(`${n} 0 obj\n`); body(); put("\nendobj\n"); };
  const z = (n: number) => String(n).padStart(2, "0");
  const stamp = `D:${when.getFullYear()}${z(when.getMonth() + 1)}${z(when.getDate())}${z(when.getHours())}${z(when.getMinutes())}${z(when.getSeconds())}`;
  const W = 595.28, H = 841.89, n = images.length;
  put("%PDF-1.4\n%âãÏÓ\n");
  obj(1, () => put("<< /Type /Catalog /Pages 2 0 R >>"));
  obj(2, () => put(`<< /Type /Pages /Kids [${images.map((_, i) => `${4 + 3 * i} 0 R`).join(" ")}] /Count ${n} >>`));
  obj(3, () => put(`<< /Title ${utf16Hex(title)} /Creator ${utf16Hex("PlaceOS")} /CreationDate (${stamp}) >>`));
  images.forEach((im, i) => {
    const p = 4 + 3 * i, content = `q ${W} 0 0 ${H} 0 0 cm /Im${i} Do Q`;
    obj(p, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im${i} ${p + 2} 0 R >> /ProcSet [/PDF /ImageC] >> /Contents ${p + 1} 0 R >>`));
    obj(p + 1, () => { put(`<< /Length ${content.length} >>\nstream\n`); put(content); put("\nendstream"); });
    obj(p + 2, () => {
      put(`<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`);
      put(im.bytes); put("\nendstream");
    });
  });
  const xref = size, count = 4 + 3 * n;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let k = 1; k < count; k++) put(`${String(offsets[k]).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks as BlobPart[], { type: "application/pdf" });
}

export interface BriefPdf { blob: Blob; name: string; pages: Blob[] }

/** 양식 값 → PDF(쪽 그림 Blob 들도 같이 — 미리보기에 같은 그림을 쓴다) */
export async function makeBriefPdf(v: BriefValues, date = new Date()): Promise<BriefPdf> {
  return makeFormPdf(briefPdfModel(v), briefPdfName(v, date), "입점 희망서", { date, signer: v.name });
}

/** 칸 묶음 → PDF — 입점 희망서 말고 같은 양식 틀을 쓰는 문서(Plan 「건물주 사전 안내서」)도 이 길로 만든다 */
export async function makeFormPdf(model: BriefSection[], name: string, pdfTitle: string, opt: FormPagesOptions = {}): Promise<BriefPdf> {
  const date = opt.date ?? new Date();
  if (document.fonts?.ready) await document.fonts.ready;
  const canvases = drawBriefPages(model, { ...opt, date });
  const pages: Blob[] = [];
  const images: PdfImage[] = [];
  for (const c of canvases) {
    const blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("쪽 그림을 만들지 못했어요"))), "image/jpeg", 0.92));
    pages.push(blob);
    images.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: c.width, height: c.height });
  }
  return { blob: buildPdf(images, pdfTitle, date), name, pages };
}

/** 컴퓨터에 저장 — Chrome · Edge 는 「다른 이름으로 저장」 창(폴더를 고른다), 그 밖은 내려받기 폴더.
 *  저장 창을 닫으면 `"cancelled"` 를 돌려준다(아무것도 내려받지 않는다). */
export async function saveBriefPdf(pdf: BriefPdf): Promise<"picked" | "downloaded" | "cancelled"> {
  const picker = (window as unknown as { showSaveFilePicker?: (o: unknown) => Promise<{ name?: string; createWritable: () => Promise<{ write: (b: Blob) => Promise<void>; close: () => Promise<void> }> }> }).showSaveFilePicker;
  if (typeof picker === "function") {
    try {
      const handle = await picker({ suggestedName: pdf.name, types: [{ description: "PDF 문서", accept: { "application/pdf": [".pdf"] } }] });
      const w = await handle.createWritable();
      await w.write(pdf.blob);
      await w.close();
      return "picked";
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError") return "cancelled";
      // 미리보기 틀 안처럼 저장 창을 열 수 없는 곳은 아래 내려받기로
    }
  }
  const url = URL.createObjectURL(pdf.blob);
  const a = document.createElement("a");
  a.href = url; a.download = pdf.name;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}
