# 랜딩 「빈 자리 확인」에 앱의 3D 트윈 그림을 넣고, 01 서비스 절을 지운다 (2026-12-20)

> 사용자: 「빈 자리 확인쪽이 건물 공실 보여줄때 3d 디지털 트윈 이미지를 보여줘. 그리고 1번하고 7번 내용이 똑같은거 같아서 둘 중 하나를 지워.」 → 「작업을 마무리할 것.」

같은 날 앞선 결정(→ docs/decision-landing-drop-posting-2026-12-20.md)으로 생긴 03 빈 자리 확인(`#vacancy`)의 건물 그림은 2D 층 막대였다.
이번에 그 그림을 **앱의 3D 트윈 그림**으로 바꾸고, 07 PPPP 질문과 같은 말을 하던 **01 서비스 절을 지웠다**. 절 번호가 하나씩 당겨져 빈 자리 확인은 이제 02 다.

## 1. 빈 자리 확인 — 2D 층 막대 → 앱의 3D 트윈 그림

| | 그전 | 지금 |
|---|---|---|
| 그림 | 2D 층 막대(`viz.tsx` 의 `FloorBars` · 5F~1F 막대) | 앱의 3D 트윈 화면 그림(WebP · 정지 이미지) — 넓은 화면 1200×900 · 72KB, 640px 아래 800×600 · 49KB(`<picture>` · 한 기기에 한 장만 받는다 · 화면 가까이 와야 받는다) |
| 머리 | 성동구 · 성수동2가 · 예시 데이터 | 3D 디지털 트윈 · 예시 건물 · 예시 데이터 |
| 범례 | 영업 중 · 건물주가 확인한 빈 층 · 공공데이터로 추정한 빈 층 | 공실확정 · 공실의심 · 영업 확인 — 앱 3D 트윈의 이름 · 색 그대로(`lib/twinGeometry` 의 `TWIN_STATUS` 와 같은 이름 · 같은 색 토큰을 옮겨 적었다 — 그 모듈을 읽으면 3D 기하 계산 전체가 모든 화면의 첫 묶음에 들어온다 · 같은지는 테스트가 본다) |
| 설명 | 화면 예시 · 건물과 층 상태는 예시 데이터입니다 | 화면 예시 · 앱의 3D 트윈으로 그린 예시 건물입니다. 앱에서 층 색은 공공데이터를 대조한 판정이라 현장에서 확인한 것이 아닙니다(공실확정 포함). 건물주가 확인한 빈 층은 층 색과 따로 표시합니다. 창호 · 외장 · 옥상 설비 · 1층 상가 전면 · 가로수는 표현용이고 실측이 아닙니다. (표현용 목록은 앱의 3D 트윈 안내 `DECOR_NOTE` 와 같은 갈래 — 이미지 저장의 꼬리 안내를 잘라냈으므로 설명이 그 몫을 한다) |

입점 점검 칸(「입점 점검 · 4층 · 카페·디저트」 · 「확인 필요」 · 다섯 항목 · 「허가 판정이 아니에요」)과 오른쪽 목록 · 버튼 · 아래 안내는 그대로다.
2D 층 막대(`FloorBars`)는 첫 화면 · 04 데이터의 예시 그림이 계속 쓴다 — 이 절에서만 내렸다.

### 그림을 만든 방법
- **앱 자신의 3D 트윈 렌더러**(`components/twin/TwinScene.ts` 의 `createTwinScene`)에 **지어낸 예시 건물**을 넣고, 그 장면의 이미지 저장(`snapshot` — 층 라벨까지 그려 넣는다)으로 뽑았다. 저장 이미지 아래의 범례 띠는 잘라냈다(범례는 랜딩이 글자로 단다).
- 예시 건물: 「예시빌딩」 · 「예시로」 · 지상 5층(14×18m) · 층 상태 5F 영업 확인 · **4F 공실확정** · **3F 공실의심** · 2F 영업 확인 · 1F 영업 확인 · 4층을 골라 둠(입점 점검 칸의 4층과 맞춘다) · 외관 보기 · 고품질 화질.
- 주변 건물 5동은 상자이고 높이는 층수 × 3.3m 다(서버 `building_twin` 이 높이 자료가 없을 때 쓰는 추정과 같은 규칙). 길은 「예시로」(12m)와 이름 없는 골목(6m) — 주소 도로를 찾은 것으로 두어 1층 상가 전면 · 가로수가 그 길 쪽에 선다.
- 위경도는 성수동 부근 값을 썼다. 그날 정오 해 높이(그림자 방향) 계산에만 쓰이고, 그림 속 건물 · 길 · 이웃은 그 자리의 실제 모습이 아니다.
- 넓은 그림은 틀 600×450 에서 시작 카메라보다 한 번 물러나(`zoomOut`) 길 이름 라벨까지 담았다. 휴대폰 그림은 틀 400×300 · 시작 카메라다 —
  넓은 그림을 333px 로 줄이면 층 라벨이 6px 안팎이라 읽히지 않고, 앱의 3D 트윈도 520px 보다 좁으면 라벨을 「층 이름 + 색 점」으로 줄인다(`TwinScene` 의 `COMPACT_W`).
  휴대폰 그림에서는 길 이름 라벨이 틀 끝에서 반쯤 잘려 보여 길 선의 방향만 뒤집어 틀 밖으로 보냈고, 1F 라벨은 앱처럼 겹침 정리로 빠진다(색 띠는 남는다).

### 실제 건물을 쓰지 않은 이유
실제 건물을 쓰면 실제 주소에 「공실확정」 같은 추정 상태를 광고하는 셈이다. 트윈의 공실은 자료 대조 스냅샷이지 현장 확인이 아니고(현장 라벨 0/458),
매물은 건물주 본인이 올리고 소유자 확인 뒤에만 공개한다(직거래 연결 규칙). 그래서 랜딩의 다른 예시 그림처럼 지어낸 값을 쓰고 「예시」라고 적는다(`data-example`).

### 그림이 말하지 않는 것
- **건물주 확인 매물**: 앱의 3D 트윈에서 층 색이 아니다(건물 상세의 다른 칸이 보여 준다). 그래서 범례에서 「건물주가 확인한 빈 층」을 뺐다. 오른쪽 목록의 「건물 · 층별 빈 자리」(지도 화면이 두 가지를 나눠 표시한다)는 그대로 맞는 말이라 남겼다.
- 판정 보류 · 비상업 · 자료 없음: 앱에는 있지만 이 예시 건물에 없는 상태라 범례에 넣지 않았다(그림에 나온 셋만).

### 따라 내려오는 그림(sticky)
건물 그림을 sticky 에서 뺐다. 3D 그림으로 바꾼 뒤 건물 그림이 848px(1200px 폭) · 877px(1280px) · 911px(1440px)로 오른쪽 목록(875 · 850 · 824px)과 거의 같아 따라 내려올 거리가 없고,
붙여 두면 1200px 폭 · 높이 920~965px 에서 붙어 있는 동안 그림 아래 끝이 화면 밖으로 잘린다. 예시 희망서(03 입점 희망서)는 그대로 붙는다(754px · 왼쪽 글 896px).

### 다시 뽑는 법
⚠ 2026-12-24 부터는 5절로 뽑는다(3D 엔진이 바뀌었다). 아래는 종전 장면(`TwinScene`)으로 뽑던 기록이다.
그림을 만든 장치는 저장소에 넣지 않았다(빌드 · 린트 밖의 임시 파일). 3D 트윈 그리기(층 색 · 라벨 · 외벽)가 바뀌어도 이 그림은 **저절로 바뀌지 않는다** — 바뀌면 아래로 다시 뽑는다.
1. 아래 두 파일을 `apps/frontend/twin-capture/` 에 두고 Vite 개발 서버로 연다(`@/` 별칭 때문에 Vite 안에서 열어야 한다).
2. 넓은 그림: `/twin-capture/index.html?mode=exterior&sel=4` → 2.5초쯤 뒤 `window.__twin.zoomOut()` → `await window.__capture(0.82)`
3. 휴대폰 그림: `/twin-capture/index.html?mode=exterior&sel=4&w=400&h=300&roadflip=1` → `await window.__capture(0.82)`
4. 나온 `data:image/webp;base64,…` 를 풀어 `apps/frontend/src/pages/landing/assets/vacancy-twin-wide.webp` · `vacancy-twin-narrow.webp` 로 둔다(처음 이름 `twin-vacancy-example*` 로는 두지 않는다 — 3절). 렌더러의 화소 배율은 2 로 묶여 있다(400×300 틀 → 800×600).
5. 장치 폴더는 커밋 전에 지운다.

<details>
<summary>twin-capture/index.html · main.ts (2026-12-20 에 쓴 그대로)</summary>

```html
<!DOCTYPE html>
<html lang="ko">
  <head>
    <meta charset="UTF-8" />
    <title>twin capture (임시 · 커밋 안 함)</title>
    <style>
      html, body { margin: 0; background: #fff; }
      #frame { width: 600px; height: 450px; }
      #frame .twin3d-view { position: relative; width: 600px; height: 450px; }
    </style>
  </head>
  <body>
    <div id="frame" class="twin3d-box">
      <div class="twin3d-view"><div id="stage" class="twin3d-canvas"></div></div>
    </div>
    <script type="module" src="./main.ts"></script>
  </body>
</html>
```

```ts
// 임시 캡처 장치(커밋 안 함) — 랜딩 「빈 자리 확인」 그림을 앱의 3D 트윈 렌더러(TwinScene)로 그린다. 건물 · 주변 · 도로 · 층 상태는 모두 예시 값이다.
import "@/styles/tokens.css";
import "@/components/twin/BuildingTwinDialog.css";
import { createTwinScene, type TwinMode } from "@/components/twin/TwinScene";
import { M_PER_LAT } from "@/lib/twinGeometry";
import type { BuildingTwin, TwinFloor, TwinFloorStatus } from "@/lib/api";

const q = new URLSearchParams(location.search);
const DPR = Number(q.get("dpr") || 2);
Object.defineProperty(window, "devicePixelRatio", { configurable: true, get: () => DPR });

const lat0 = 37.5446, lng0 = 127.0557;
const k = Math.cos((lat0 * Math.PI) / 180);
const ll = (x: number, y: number): [number, number] => [lat0 + y / M_PER_LAT, lng0 + x / (M_PER_LAT * k)];
const box = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [ll(x0, y0), ll(x1, y0), ll(x1, y1), ll(x0, y1), ll(x0, y0)];
const floor = (lv: number, status: TwinFloorStatus, rule: TwinFloor["rule_kind"], purps: string): TwinFloor => ({
  lv, label: `${lv}F`, status, rule_kind: rule, area_m2: 230, area_source: "예시", purps,
  rent_est_manwon: null, rent_per_pyeong: null, unit_id: null, units: null,
});
const nb = (ring: [number, number][], floors: number) => ({ id: null, ring, floors, height_m: Math.round(floors * 33) / 10, height_source: "estimated" as const, vac_class: "unknown" as const });

const twin: BuildingTwin = {
  id: "example", name: "예시빌딩", road_addr: "성동구 예시로 00", lat: lat0, lng: lng0,
  ring: box(-7, -9, 7, 9),
  floors_above: 5, floors_below: 0, floors_conflict: false, height_m: 16.5, height_source: "estimated",
  approval_date: null, built_at: null, vac_class: "confirmed", representative_industry: null, lot_buildings: 1,
  sources: [],
  floors: [
    floor(5, "occupied", "occupied", "사무소"),
    floor(4, "vacant_confirmed", "vacant", "제2종 근린생활시설"),
    floor(3, "vacant_probable", "vacant", "제2종 근린생활시설"),
    floor(2, "occupied", "occupied", "체육도장"),
    floor(1, "occupied", "occupied", "휴게음식점"),
  ],
  neighbors: [
    nb(box(-23, -9, -8.5, 9), 4),
    nb(box(8.5, -9, 21, 8), 3),
    nb(box(-10, 11.5, 7, 25), 3),
    nb(box(9, 10, 20, 22), 7),
    nb(box(-20, -40, -3, -24), 3),
  ],
  vacancy_stats: [],
  range: { min: null, max: null },
  history: { source: "예시", lot_buildings: 1, items_total: 0, items: [], summary: null },
  notes: [],
  roads: [
    { n: "예시로", c: "tertiary", w: 12, sw: 2.5, ow: 0, line: q.get("roadflip") === "1" ? [ll(90, -16), ll(-90, -16)] : [ll(-90, -16), ll(90, -16)] },
    { n: "", c: "residential", w: 6, sw: 0, ow: 0, line: [ll(-28, -16), ll(-28, 60)] },
  ],
  roads_source: { by: "예시", license: "", license_url: "", via: "", radius_m: 100 },
  road_check: { name: "예시로", gap_m: 1, ok: true, found: true },
};

const FW = Number(q.get("w") || 600), FH = Number(q.get("h") || 450);
for (const el of [document.getElementById("frame")!, document.querySelector<HTMLElement>("#frame .twin3d-view")!]) {
  el.style.width = `${FW}px`; el.style.height = `${FH}px`;
}
const host = document.getElementById("stage")!;
const handle = createTwinScene(host, twin, { onSelect: () => {} }, { quality: (q.get("quality") as "high" | "standard") || "high" });
handle.setNeighbors(q.get("neighbors") !== "0");
handle.setRoads(q.get("roads") !== "0");
handle.setTrees(q.get("trees") !== "0");
handle.setLabels(q.get("labels") !== "0");
handle.setMode((q.get("mode") as TwinMode) || "vacant");
const sel = q.get("sel");
if (sel) handle.selectFloor(Number(sel), q.get("focus") === "1");

const w = window as unknown as Record<string, unknown>;
w.__twin = handle;
w.__capture = async (quality = 0.82): Promise<string | null> => {
  await document.fonts.ready;
  const png = handle.snapshot({ footer: [], legend: [] });
  if (!png) return null;
  const img = new Image();
  img.src = png;
  await img.decode();
  const W = img.width, H = Math.round(host.clientHeight * DPR);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return c.toDataURL("image/webp", quality);
};
document.fonts.ready.then(() => setTimeout(() => { w.__ready = true; }, 1500));
```

</details>

## 2. 01 서비스 절을 지웠다

01 서비스(`#service`)의 세 질문 — 어디에 열 것인가(→ 상권 탐색) · 어느 층이 비었는가(→ 빈 자리 확인) · 건물주에게 어떻게 전할 것인가(→ 입점 희망서) — 는
07 PPPP 질문(`#how` · Platform · Page · Proposal)과 같은 세 질문이었다. **07 은 PPPP 화면 보존 규칙**(랜딩의 PPPP 질문을 빼거나 접지 않는다 — CLAUDE.md · `src/ppppScreens.test.tsx`)이라 남기고 **01 을 지웠다**.

- 같이 사라진 것: 진술 「창업 준비는 결국 세 가지 질문으로 모입니다…」 · 독자 문장(앱 시작 카드의 세 목적 「새로 창업 · 지금 상권에서 업종 바꾸기 · 같은 업종으로 상권 옮기기」 + 건물주 + 「부동산을 중개하지 않고 수수료도 받지 않습니다」) · 영문 키워드 칩 다섯.
  - 「중개하지 않고 수수료를 받지 않는다」는 03 입점 희망서 · 07 건물주 · 08 아직 못 하는 것 · 꼬리말에 그대로 있다.
  - 누구를 위한 서비스인지는 첫 화면 소개 문장(「PlaceOS는 창업자가 상권을 읽고, 어느 건물 몇 층이 비었는지 찾고, 입점 희망서로 건물주에게 전하는 과정을 …」)이 말한다. 세 목적 문구는 랜딩에서 빠졌고, 앱의 시작 카드는 그대로다.
- 절 번호(장식 숫자 · `data-deco`)를 하나씩 당겼다: 01 상권 탐색 · 02 빈 자리 확인 · 03 입점 희망서 · 04 데이터 · 05 이용 방법 · 06 PPPP 질문 · 07 건물주 · 08 아직 못 하는 것. 그 번호를 적은 주석도 고쳤다.
- 머리 · 바닥 메뉴는 여섯 → 다섯(「서비스」를 뺐다) · `landing/anchors.ts` 의 `LANDING_ANCHORS` 에서 `service` 를 뺐다. 01 에만 쓰던 CSS 규칙도 지웠다.
- 옛 주소 `#service`: 로그아웃한 사람은 랜딩 맨 위가 열리고(로그인 화면 해시가 아니면 랜딩이다), 로그인한 사람은 작업 화면이 열린다(`App.tsx` 의 `LANDING_HASHES` 밖). 12-19 에 생겨 하루 쓰인 주소라 빈 앵커로 남기지 않았다(가드가 모든 앵커의 절이 있어야 한다고 본다).

## 3. 프로덕션에서 그림이 text/plain 으로 나갔다 — 고친 것 (같은 날 · PR #316 배포 뒤 · PR #317)
사용자 지시: 「open a new PR that makes the backend serve WebP images and fonts with their correct types and renames the two image files, then merge and deploy it」

### 본 것
- PR #316 배포(머지 `4e749e0` · Deploy 성공 07:39 UTC) 뒤 curl 확인 37/39 — 그림 두 장이 `Content-Type: text/plain; charset=utf-8` 에 `X-Content-Type-Options: nosniff` 를 달고 나갔다.
  CDN · Cloud Run 원본 · 캐시를 피하는 쿼리 모두 같았다(독립 검증 두 갈래도 같은 결론). 글꼴 `/fonts/*.woff2` 도 2026-09-06 부터 같았다.
- 원인: 런타임 이미지 `python:3.11-slim` 에는 `/etc/mime.types` 가 없고 Python 3.11 내장 표 중 Starlette 가 찾는 표준(strict) 표에 `.webp` · `.woff2` 가 없어(`.webp` 는 비표준 표에만 있다) Starlette `FileResponse` 가 `text/plain` 으로 떨어진다. `nosniff` 는 앱의 보안 헤더(`core/security_headers.py`)가 붙인다.
  로컬에서는 Vite 개발 서버가 프론트를 내서 이 서빙 경로를 타지 않았고, 이 경로의 타입을 보는 테스트도 없었다. 앱이 WebP 를 낸 것이 이번이 처음이라 드러났다.
- 영향: Chromium(Chrome 159)은 같은 출처 `<img>` 에서 그래도 그린다(같은 헤더를 로컬에서 재현 · naturalWidth 800 · decode 성공). Firefox · Safari 는 보지 못했다 — 표준상 nosniff 는 스크립트 · 스타일만 막는다.

### 고친 것
- 백엔드 `FrontendFiles`(`apps/backend/app/main.py`)가 `_MEDIA_TYPES`(`.webp` → `image/webp` · `.woff2` → `font/woff2`)를 200 응답에 직접 붙인다 — 시스템 MIME 표에 기대지 않는다.
- 그림 파일 이름을 바꿨다: `twin-vacancy-example.webp` → `vacancy-twin-wide.webp` · `twin-vacancy-example-sm.webp` → `vacancy-twin-narrow.webp`.
  `assets/*` 는 `public, max-age=31536000, immutable` 이라 Firebase Hosting CDN 이 잘못된 헤더째 들고 있고(`X-Cache: HIT` · 최대 1년 — Hosting 을 다시 배포하면 비워진다) 받아 간 브라우저의 사본은 누구도 비울 수 없다. Deploy(`gcloud run deploy`)는 Hosting 캐시를 비우지 않는다.
  Vite 의 파일 이름은 「원래 이름-내용 해시」라 내용이 같으면 주소도 같다 — 이름을 바꿔야 새 주소가 된다. **처음 이름으로 되돌리지 않는다**(되돌리면 잘못된 헤더가 캐시된 그 주소로 돌아간다).
- 글꼴은 이름을 바꾸지 않았다 — `/fonts/*` 는 해시가 없는 파일이라 `no-cache`(CDN `X-Cache: MISS`)로 나가고, 새 빌드는 ETag 가 바뀌어 다음 요청부터 새 타입을 받는다.

### 남은 것
- 옛 그림 주소 두 개는 CDN 에 text/plain 으로 남는다(최대 1년). 새 index.html 은 그 주소를 부르지 않아 따로 비우지 않았다.
- 다른 확장자를 새로 서빙하면 `_MEDIA_TYPES` 에 더하고 프로덕션에서 `curl -D -` 로 본다. `.woff` · `.ttf` · `.otf` · `.map` 도 내장 표에 없다(지금은 서빙하지 않는다).

## 4. 새 공실 색으로 다시 뽑았다 (2026-12-24)
공실 색이 연두 하나로 바뀌어(→ docs/decision-track-vacancy-colors-2026-12-24.md) 그림 두 장을 1절 「다시 뽑는 법」 그대로 다시 뽑았다. 예시 건물 · 시점 · 크기(1200×900 · 800×600)는 같고 층 색과 가로수 색만 다르다.
파일 이름도 그대로다 — 내용이 달라 해시가 붙은 새 주소로 나간다. 범례는 색을 옮겨 적지 않고 앱과 같은 `data-vac` 을 단다.
- ⚠ **브라우저 창을 1280×900 으로 연다.** 창이 좁으면(700px) 3D 화면의 휴대폰 CSS 가 걸려 휴대폰 그림이 800×600 이 아니라 800×840 으로 나온다.
- 같은 날 색을 다듬으며 한 번 더 뽑았다 — 공실의심 견본의 점선이 먹색에서 올리브(`#66763A`)로, 고른 층 윤곽이 숲색으로 바뀌었다. 층 색 셋은 그대로다.
  3D 창이 웜 그레이를 받게 되어 `main.ts` 의 `tokens.css` 다음 줄에 `import "@/styles/refTheme.css";` 를 더해야 라벨 글자색이 앱과 같다.

## 5. 새 3D 엔진으로 다시 뽑았다 (2026-12-24)
「3D 트윈으로 보기」 창이 새 엔진(`components/twin/SceneTwin.ts` · `components/scene/*`)으로 바뀌어(→ docs/decision-panel-tabs-stage-2026-12-24.md) 그림 두 장을 새로 뽑았다. **1절의 만드는 법은 종전 장면(`TwinScene`)용이다 — 이제 아래로 뽑는다.**

- 새 엔진은 건물 하나가 아니라 상권 그림 자료 한 장(`scene_geo.json.gz` 와 같은 모양)이 있어야 그린다. 그래서 **지어낸 거리 한 칸**(길 다섯 · 건물 130채쯤)을 만들어 앱과 같은 파이프라인(`data/pipelines/build_scene_geo.build`)에 넣었다. 실제 건물 · 길은 하나도 없다. 이름은 「예시로 · 시범길 · 보기길 · 본보기길 · 견본길」이다.
- 예시 건물은 그대로 「예시빌딩」 5층 · 5F 영업 확인 · **4F 공실확정** · **3F 공실의심** · 2F · 1F 영업 확인 · 4층을 골라 둠. 자리만 네거리 모퉁이로 옮겨 두 앞면이 다 보이게 했다(바닥 14×18m · 모퉁이를 3m 깎음).
- 넓은 그림은 틀 600×450(1200×900), 휴대폰 그림은 틀 512×384 에서 「+」로 한 번 다가선 것(800×600 으로 줄임)이다. 400×300 틀에서는 층 이름표가 서로 밀어내 3F 가 빠졌다.
- 파일 이름은 그대로다(내용이 달라 새 주소로 나간다). 크기는 118KB · 57KB — 그림이 촘촘해져 72KB · 48KB 에서 늘었다. 화면 가까이 와야 한 장만 받는 것은 같다.
- 그림 아래 글의 표현용 목록을 새 장면에 맞췄다: 창 · 외벽 · 간판 · 옥상 설비 · 나무 · 차 · 사람.

### 다시 뽑는 법 (새 엔진)
1. 아래 세 파일을 저장소 밖 빈 폴더에 두고 저장소 루트에서 `python <폴더>/make.py` — `scene.json` · `hero.json` 이 생긴다(`data/requirements.txt` 만 있으면 된다).
2. 그 폴더를 `root` 로, `@` → `apps/frontend/src` · `three` → `apps/frontend/node_modules/three` 별칭과 `publicDir: apps/frontend/public`(글꼴)을 준 Vite 개발 서버로 연다.
3. 창 1280×900 · 화소 배율 2 로 열고 `window.ok` 를 기다린다. 넓은 그림 `?w=600&h=450&sel=4` · 휴대폰 그림 `?w=512&h=384&sel=4` 뒤 `window.h.handleKey("+")`.
4. 3초쯤 뒤 `window.save()` 가 주는 PNG 에서 아래 범례 띠를 잘라내고(위 900 · 768px 만) WebP 품질 76 으로 저장한다.

<details>
<summary>make.py · main.ts · index.html (2026-12-24 에 쓴 그대로)</summary>

```python
"""랜딩 예시 그림용 상권 그림 자료 — 전부 지어낸 거리다(실제 건물 · 길 아님). 앱과 같은 파이프라인으로 면을 만든다."""
import json, math, random, sys
from pathlib import Path
sys.path.insert(0, ".")          # 저장소 루트에서 돌린다
import shapely
from shapely.geometry import LineString, Point, Polygon, box
from data.pipelines import build_scene_geo as sg

HERE = Path(__file__).parent
LAT, LNG, M = 37.5446, 127.0557, 111_320.0
K = math.cos(math.radians(LAT))
# 동서를 뒤집어 쓴다 — 예시 건물의 두 앞면(남 · 서)이 모두 길을 보게
ll = lambda x, y: (round(LNG - x / (M * K), 7), round(LAT + y / M, 7))
geo = lambda g: shapely.transform(g, lambda a: __import__("numpy").array([ll(*p) for p in a]))
rnd = random.Random(int(sys.argv[1]) if len(sys.argv) > 1 else 7)

HERO = [(-7, -9), (4.2, -9), (7, -6.2), (7, 9), (-7, 9)]
OPEN = box(16.6, -47, 37, -27.6)              # 네거리 건너 모퉁이 — 작은 쉼터로 비워 앞이 트이게
shops = [("example", HERO, 5)]
around = []

def fill(x0, y0, x1, y1, side):
    """네모 블록을 길 쪽(side = s/n/e/w)으로 앞면이 선 건물들로 채운다"""
    along = side in "sn"
    a, end = (x0, x1) if along else (y0, y1)
    while a < end - 7:
        w = rnd.uniform(9, 15.5)
        if end - a - w < 7: w = end - a
        d = min(rnd.uniform(11, 17), (y1 - y0) if along else (x1 - x0))
        gap = rnd.choice([0, .7, .9, 1.4])
        p, q = a, a + w - gap
        if side == "s": r = (p, y0, q, y0 + d)
        elif side == "n": r = (p, y1 - d, q, y1)
        elif side == "w": r = (x0, p, x0 + d, q)
        else: r = (x1 - d, p, x1, q)
        r = [round(v, 1) for v in r]
        hero = Polygon(HERO).buffer(1.2)
        if not box(*r).intersects(hero) and not box(*r).intersects(OPEN):
            ring = list(box(*r).exterior.coords)[:4]
            f = rnd.choices([2, 3, 4, 5, 6, 8], [2, 4, 5, 4, 2, 1])[0]
            if rnd.random() < .82: shops.append((f"e{len(shops)}", ring, f))
            else: around.append((ring, f))
        a += w

Y0, X1 = -9, 7                               # 건물 앞선: 남쪽 큰길 쪽 · 동쪽 샛길 쪽
# 가운데 블록(예시 건물은 남동 모퉁이)
fill(-62, Y0, -21, 14, "s"); shops.append((f"e{len(shops)}", [(-20.6, -9), (-8, -9), (-8, 6), (-20.6, 6)], 4)); fill(-62, 16, 7, 32, "n")
# 서쪽 · 동쪽 · 남쪽 · 북쪽 블록
fill(-150, Y0, -71, 14, "s"); fill(-150, 16, -71, 32, "n")
fill(16.5, Y0, 78, 9, "s"); fill(16.5, 12, 78, 32, "n")
fill(88, Y0, 150, 14, "s"); fill(88, 16, 150, 32, "n")
fill(-150, -48, -71, -27.5, "n"); fill(-62, -48, 7, -27.5, "n"); fill(16.5, -48, 78, -27.5, "n"); fill(88, -48, 150, -27.5, "n")
fill(-150, -70, 7, -50, "s"); fill(16.5, -70, 150, -50, "s")
fill(-150, 41, -71, 62, "s"); fill(-62, 41, 7, 62, "s"); fill(16.5, 41, 50, 62, "s"); fill(88, 41, 150, 62, "s")
fill(-150, 64, 150, 84, "n")

road = lambda n, c, *p: {"class": c, "road_flags": [], "subtype": "road", "subclass": None, "access_restrictions": [],
                         "names": {"common": [], "primary": n}, "geometry": shapely.to_wkb(geo(LineString(p)))}
roads = [road("예시로", "tertiary", (-150, -18.2), (11.8, -18.2)), road("예시로", "tertiary", (11.8, -18.2), (150, -18.2)),
         road("시범길", "residential", (11.8, -75), (11.8, -18.2)), road("시범길", "residential", (11.8, -18.2), (11.8, 36.5)), road("시범길", "residential", (11.8, 36.5), (11.8, 90)),
         road("보기길", "residential", (-66.5, -75), (-66.5, -18.2)), road("보기길", "residential", (-66.5, -18.2), (-66.5, 36.5)), road("보기길", "residential", (-66.5, 36.5), (-66.5, 90)),
         road("본보기길", "residential", (83, -75), (83, -18.2)), road("본보기길", "residential", (83, -18.2), (83, 36.5)), road("본보기길", "residential", (83, 36.5), (83, 90)),
         road("견본길", "residential", (-150, 36.5), (-66.5, 36.5)), road("견본길", "residential", (-66.5, 36.5), (11.8, 36.5)), road("견본길", "residential", (11.8, 36.5), (83, 36.5)), road("견본길", "residential", (83, 36.5), (150, 36.5))]
park = {"class": "park", "geometry": shapely.to_wkb(geo(shapely.union(box(53, 42, 78, 62), OPEN)))}
trees = [{"class": "tree", "geometry": shapely.to_wkb(geo(Point(55 + rnd.random() * 21, 44 + rnd.random() * 16)))} for _ in range(14)] + [{"class": "tree", "geometry": shapely.to_wkb(geo(Point(x, y)))} for x, y in [(33, -31), (34, -39), (28, -44)]]

class Fake:
    def rows(self, name, _):
        return {"roads": roads, "land_use": [park], "land": trees, "water": [],
                "buildings": [{"class": None, "is_underground": False, "height": None, "num_floors": f, "geometry": shapely.to_wkb(geo(Polygon(r)))} for r, f in around]}[name]

gold = HERE / "gold"; (gold / "example").mkdir(parents=True, exist_ok=True)
feat = lambda i, r, f: {"type": "Feature", "properties": {"id": i, "floors": f}, "geometry": {"type": "Polygon", "coordinates": [[list(ll(*p)) for p in [*r, r[0]]]]}}
(gold / "example" / "page_building_master.geojson").write_text(json.dumps({"type": "FeatureCollection", "features": [feat(*s) for s in shops]}))
outer = [[ll(x, y)[1], ll(x, y)[0]] for x, y in [(-120, -60), (120, -60), (120, 70), (-120, 70)]]
(gold / "platform_hub_outlines.json").write_text(json.dumps({"hubs": {"example": {"pieces": [{"outer": outer}]}}}))
doc = sg.build("example", Fake(), gold, "2026-12-24")
(HERE / "scene.json").write_text(json.dumps(doc, ensure_ascii=False))
hero = [list(ll(x, y))[::-1] for x, y in [*HERO, HERO[0]]]
(HERE / "hero.json").write_text(json.dumps({"ring": hero, "lat": LAT, "lng": LNG, "main": [list(ll(-140, -18.2))[::-1], list(ll(140, -18.2))[::-1]]}))
print("상가", len(doc["B"]), "주변", len(doc["X"]), "길", len(doc["rd"]), "횡단보도", len(doc["cx"]), "나무", len(doc["tree"]))
```

```ts
// 임시 캡처 장치(커밋 안 함) — 랜딩 「빈 자리 확인」 그림을 앱의 3D 트윈(SceneTwin · 새 엔진)으로 그린다. 건물 · 거리 · 층 상태는 모두 지어낸 예시다.
import "@/styles/tokens.css";
import "@/styles/refTheme.css";
import "@/components/twin/BuildingTwinDialog.css";
import { createSceneTwin } from "@/components/twin/SceneTwin";
import { sceneBuilding, sceneDistrict, type SceneFile } from "@/lib/sceneGeo";
import type { BuildingTwin, TwinFloor, TwinFloorStatus } from "@/lib/api";
import scene from "./scene.json";
import hero from "./hero.json";

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
const floor = (lv: number, status: TwinFloorStatus, rule: TwinFloor["rule_kind"], purps: string): TwinFloor => ({
  lv, label: `${lv}F`, status, rule_kind: rule, area_m2: 230, area_source: "예시", purps, rent_est_manwon: null, rent_per_pyeong: null, unit_id: null, units: null });
const road = (n: string, line: number[][]) => ({ n, c: "tertiary", w: 12, sw: 2.5, ow: 0, line });
const twin = {
  id: "example", name: "예시빌딩", road_addr: "성동구 예시로 00", lat: hero.lat, lng: hero.lng, ring: hero.ring,
  floors_above: 5, floors_below: 0, floors_conflict: false, height_m: 16.5, height_source: "estimated",
  approval_date: num("year", 0) ? `${num("year", 0)}-01-01` : null, built_at: null, vac_class: "confirmed", representative_industry: null, lot_buildings: 1, sources: [],
  floors: [floor(5, "occupied", "occupied", "사무소"), floor(4, "vacant_confirmed", "vacant", "제2종 근린생활시설"), floor(3, "vacant_probable", "vacant", "제2종 근린생활시설"),
    floor(2, "occupied", "occupied", "체육도장"), floor(1, "occupied", "occupied", "휴게음식점")],
  neighbors: [], vacancy_stats: [], range: { min: null, max: null }, history: { source: "예시", lot_buildings: 1, items_total: 0, items: [], summary: null }, notes: [],
  roads: [road("예시로", hero.main)], roads_source: { by: "예시", license: "", license_url: "", via: "", radius_m: 100 }, road_check: { name: "예시로", gap_m: 1, ok: true, found: true },
} as unknown as BuildingTwin;
const file = scene as unknown as SceneFile, building = sceneBuilding(file, twin)!, w = window as any;
const W = num("w", 600), H = num("h", 450), frame = document.getElementById("frame")!;
frame.style.width = `${W}px`; frame.style.height = `${H}px`;
(async () => {
  await document.fonts.ready;
  const h = await createSceneTwin(document.getElementById("stage")!, { twin, building, district: sceneDistrict(file, [], "예시 상권") }, { onSelect: () => {} },
    { quality: "high", cover: () => [num("top", 0), num("bottom", 0)] }, new AbortController().signal);
  w.h = h;
  h.setQuality("high");
  h.selectFloor(num("sel", 4));
  w.save = () => h.snapshot({ footer: [], legend: [] });
  w.ok = true;
})().catch((e) => { w.err = String(e?.stack ?? e); });
```

```html
<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>예시 그림 뽑기</title>
<style>html,body{margin:0;background:#fff}#frame{position:relative;overflow:hidden}#stage{position:absolute;inset:0}</style></head>
<body><div id="frame" class="twin3d-box ref-theme"><div class="twin3d-view" style="position:absolute;inset:0"><div id="stage" class="twin3d-canvas"></div></div></div><script type="module" src="./main.ts"></script></body></html>
```

</details>

## 가드
- `pages/Landing.test.tsx` 「빈 자리 확인의 건물 그림은 앱의 3D 트윈 그림이다 …」 — 그림의 대체 글에 「3D 디지털 트윈」 · 「예시」 · 범례의 이름 · 색 = `TWIN_STATUS` 의 셋(랜딩은 옮겨 적었으므로 여기서 맞춰 본다) · 「현장에서 확인한 것이 아닙니다」 · 2D 층 막대 없음.
- 같은 테스트가 뽑을 때의 상태 이름 · 색(2026-12-24 부터 공실확정 #BCE04F · 공실의심 #E3F2BC · 영업 확인 #C3CCC2 — 4절)을 잠근다 — 그림은 굳어 있어
  트윈의 이름 · 색을 바꾸면 앱과 그림이 어긋난다. 빨개지면 그림을 다시 뽑고 범례(`VacancySection` 의 `TWIN_KEYS`)와 이 값을 같이 고친다.
- 같은 파일 「세 질문은 한 번만 말한다 …」 — `#service` 없음 · 머리 메뉴에 「서비스」 없음 · `#how` 있음.
- 지운 테스트: 「앱이 시작 카드에서 쓰는 세 가지 목적 문구를 그대로 쓴다(GOALS 가 단일 출처)」 — 랜딩에서 그 문구를 쓰던 곳이 01 뿐이었다.
- 3절: `apps/backend/tests/test_frontend_media_types.py` — Starlette 의 `guess_type` 을 Python 내장 표만으로 바꿔 프로덕션 조건을 만든다. 대조군(그냥 `StaticFiles`)은 text/plain,
  `FrontendFiles` 는 GET · HEAD 모두 `image/webp` · `font/woff2` · 다른 타입은 그대로 · 304 재검증의 캐시 정책 유지. 고치기 전 코드에서 4건 실패를 확인했다.
- 3절: `pages/Landing.test.tsx` 같은 테스트가 그림 두 주소가 있고 처음 이름(`twin-vacancy-example`)이 아닌지 본다.
- PPPP 가드(`src/ppppScreens.test.tsx` · `ppppScreens.planOn.test.tsx` · `scripts/pppp_screens_check.py` P5)는 손대지 않았다. `#how` 는 장식 숫자 07 → 06 만 바뀌었다.

## 확인한 것
- `npm run build`(tsc + vite) · eslint 0 · vitest 114 파일 941 테스트 통과(Node 26 이라 `NODE_OPTIONS=--no-experimental-webstorage`).
- `scripts/pppp_screens_check.py` 22 통과 · 0 실패 · 콘솔 에러 0 · API 5xx 0(백엔드는 임시 SQLite 로 띄움 · 지도 화면은 로컬에서만 열었다).
- 브라우저 1440 · 1280 · 1200 · 390px: 가로 넘침 0 · 랜딩 콘솔 에러 0 · 절 번호 01~08 · 메뉴 다섯 · 넓은 화면은 1200×900 그림, 390px 는 800×600 그림을 받는다(`currentSrc`).
  1024px(그림 폭 451px)에서도 그림 속 층 라벨이 읽힌다 — 좁은 그림은 640px 아래에만 낸다.
- 번들: 그림 두 장은 해시 이름의 따로 파일이고, 첫 화면 묶음에 three 가 들어오지 않았다(`WebGLRenderer` 0 — `lib/twinGeometry` 는 three 를 import 하지 않는다).
  `lib/twinGeometry` 도 첫 묶음에 넣지 않는다 — 처음엔 범례가 `TWIN_STATUS` 를 읽어 3D 기하 계산 전체(15KB · gzip 약 7KB)가 모든 화면의 첫 묶음에 들어왔다(검토에서 찾음).
  범례를 옮겨 적은 뒤 `twinGeometry-*.js` 가 다시 따로 생기고(15,164B · 12-06 빌드와 같은 크기) 첫 묶음에는 그 모듈의 문자열이 없다.
- 21st check: 오류 0 · 경고 0(정보 3 = 고정 색 — 둘은 기존 규칙, 하나는 그림 바탕색 자리 칸).
- 검토(사실 · 규칙 / 코드 · 배치 · 접근성 두 갈래, 갈래마다 반박 검증): 고친 것 = 설명 문구(공실확정도 자료 대조 판정 · 건물주 확인은 층 색과 따로 · 표현용 목록을 `DECOR_NOTE` 갈래로) · 색 잠금 테스트 · 범례 옮겨 적기(첫 묶음) · `SiteHeader` 주석의 메뉴 수.
  남긴 것 = 1024~1279px 에서 그림 속 층 라벨이 9px 안팎(읽힘을 확인했고 범례 · 설명은 글자다) · 01 과 함께 빠진 세 목적 문장(위 2절 — 되살릴지는 사용자 몫).
