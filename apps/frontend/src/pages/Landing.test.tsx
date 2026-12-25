/**
 * 랜딩 — 거짓 광고 방지 그물 (2026-10-08 · 2026-12-19 시안 그대로 다시 짜며 고쳤다). pages/Landing.tsx 머리말의 규칙을 코드로 잠근다.
 *
 * 인스타·광고로 온 사람이 가장 먼저 읽는 글이라, 낡은 숫자나 지키지 못할 약속이 한 줄만 남아도 그날부터 거짓 광고다.
 * 문장을 고치는 것은 막지 않는다 — 막는 것은 **숫자·약속·표현이 슬그머니 늘어나는 것**이다.
 *
 * 2026-12-19: 시안의 예시 지도 · 계산기가 들어와 화면에 숫자가 많아졌다. 그 숫자는 예시라 영역에 data-example 을 달고
 * 「예시」 「추정」을 함께 적는다 — 숫자 그물은 그 영역과 장식 숫자(data-deco)를 뺀 **주장하는 글**에만 건다.
 * 2026-12-20: 계산기 두 절(입점 비용 · 사업성)은 화면에서 숨긴 옛 Posting 계산이라 뺐고, 그 자리에 빈 자리 확인 · 입점 희망서를 넣었다 —
 * 옛 계산 문구가 돌아오면 아래 「말하지 않는 것」이 잡는다.
 *
 * 잡는 회귀:
 *   - 문장에 거점 수를 직접 적어 두고 lib/landingFacts 와 어긋나는 것(그 상수가 서빙 거점 수와 맞는지는 백엔드 테스트가 본다)
 *   - 정확도·% · 고객 수 · 요금 같은 근거 없는 숫자가 주장하는 글에 들어오는 것 · 예시 영역이 「예시」 표시 없이 생기는 것
 *   - 「아직 못 하는 것」 절이 빠지는 것(시범 운영 단계에서 가장 믿을 만한 문장이다)
 *   - 금지 표현(AI 기반 · 혁신적인 · 원스톱 · 올인원 · 차세대 · 최적의 · 완벽한)
 *   - CTA 가 정해진 해시로 가지 않는 것, 처리방침 링크가 빠지는 것, 쪽 앵커가 App 의 랜딩 해시 목록에서 빠지는 것
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import Landing from "@/pages/Landing";
import Help from "@/pages/Help";
import { LANDING_HUBS, LANDING_REGION } from "@/lib/landingFacts";
import { PRIVACY_POLICY_PATH } from "@/lib/privacyPolicy";
import { NOTICE_HASH } from "@/lib/notices";
import { QNA_HASH } from "@/lib/qna";
import { LANDING_ANCHORS, NAV_ITEMS } from "@/pages/landing/anchors";
import { GU_COUNT } from "@/pages/landing/exampleData";
import { APPLIED_SOURCE_COUNT } from "@/pages/landing/sources";
import { TWIN_STATUS } from "@/lib/twinGeometry";

const text = () => document.body.textContent ?? "";
/** 주장하는 글 — 예시 그림(data-example)과 장식 숫자(data-deco)를 뺀 본문 */
const claimText = () => {
  const clone = document.body.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("[data-example], [data-deco]").forEach((el) => el.remove());
  return clone.textContent ?? "";
};
beforeEach(() => { vi.spyOn(window, "scrollTo").mockImplementation(() => {}); });

describe("랜딩 — 말하는 것", () => {
  it("첫 화면에서 무엇을 하는 서비스인지와 시작하는 길을 말한다", () => {
    render(<Landing />);
    expect(screen.getByRole("heading", { level: 1, name: /좋은 자리는\s*숫자로\s*먼저\s*보입니다/ })).toBeTruthy();
    // 7판(2026-11-30): 「시작하기」는 입장 선택(`#/role`)으로 간다 — 창업자를 고르면 첫 질문(`#/start`), 건물주는 `#/owner`
    const start = screen.getAllByRole("link", { name: "시작하기" });
    expect(start.length).toBeGreaterThanOrEqual(1);
    for (const a of start) expect(a.getAttribute("href")).toBe("#/role");
    // 시안의 주 버튼 — 로그인 없이 열리는 지도 탐색
    for (const a of screen.getAllByRole("link", { name: "상권 탐색 시작" })) expect(a.getAttribute("href")).toBe("#/explore");
    // 둘째 버튼 — 2026-12-20 「입점 비용 계산하기」(#cost · 화면에서 숨긴 옛 Posting 계산)를 지금 하는 일(빈 자리 확인)로 바꿨다
    expect(screen.getByRole("link", { name: "빈 자리 확인하기" }).getAttribute("href")).toBe("#vacancy");
    expect(screen.getByRole("link", { name: "로그인" }).getAttribute("href")).toBe("#login");
    expect(screen.getByRole("link", { name: "이미 계정이 있어요" }).getAttribute("href")).toBe("#login");
  });

  it("「이용 방법」 첫 단계는 창업자에게 실제로 처음 묻는 것이다 — 예산은 앞에서 묻지 않는다(2026-12-23 사용자 지시)", () => {
    render(<Landing />);
    const first = screen.getByRole("list", { name: /네 단계면/ }).firstElementChild!.textContent;
    expect(first).toContain("업종과 손님을 정합니다");
    expect(first).not.toContain("예산");
  });

  it("머리에 절 메뉴 다섯과 고객센터 · 공지사항 · Q&A 가 있다", () => {
    render(<Landing />);
    const nav = screen.getByRole("navigation", { name: "주요 메뉴" });
    expect(within(nav).getAllByRole("link").map((a) => a.getAttribute("href"))).toEqual(NAV_ITEMS.map((item) => `#${item.id}`));
    const account = within(screen.getByRole("navigation", { name: "이용 안내 및 계정" })).getAllByRole("link");
    expect(account.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["고객센터", "#help"], ["공지사항", NOTICE_HASH], ["Q&A", QNA_HASH], ["로그인", "#login"],
    ]);
  });

  it("로그인한 사람에게는 계정 링크 둘만 바뀐다(2026-12-11)", () => {
    render(<Landing signedIn />);
    expect(screen.getByRole("link", { name: "내 정보" }).getAttribute("href")).toBe("#/me");
    expect(screen.getByRole("link", { name: "이어서 하기" }).getAttribute("href")).toBe("#/home");
    expect(screen.queryByRole("link", { name: "로그인" })).toBeNull();
    expect(screen.queryByRole("link", { name: "이미 계정이 있어요" })).toBeNull();
  });

  it("건물주는 첫 화면에서 건물주 소개로 가고, 그 절의 주 버튼이 올리기로 간다(11-28)", () => {
    render(<Landing />);
    expect(screen.getByRole("link", { name: "빈 자리 올리는 방법 보기" }).getAttribute("href")).toBe("#owners");
    expect(document.getElementById("owners")).toBeTruthy();
    expect(screen.getByRole("link", { name: "빈 자리 직접 올리기" }).getAttribute("href")).toBe("#/owner");
  });

  it("세 질문은 한 번만 말한다 — 01 서비스(#service)는 #how 와 같은 세 질문이라 절째 뺐다(2026-12-20 사용자 지시 「둘 중 하나를 지워」)", () => {
    render(<Landing />);
    expect(document.getElementById("service")).toBeNull();
    expect(within(screen.getByRole("navigation", { name: "주요 메뉴" })).queryByRole("link", { name: "서비스" })).toBeNull();
    // 남기는 쪽은 #how — PPPP 화면 보존 규칙으로 빼지 않는다(아래 「레일 순서」 · src/ppppScreens.test.tsx)
    expect(document.getElementById("how")).toBeTruthy();
  });

  it("질문이 레일 순서(Platform → Page → Proposal)로 이어진다 — Plan 은 화면에서 숨겼다(2026-12-01 · lib/screenFlags)", () => {
    render(<Landing />);
    // 숨김을 허용하는 { hidden: true } 는 붙이지 않는다(10-17 절을 접으며 붙었고 10-21 에 걷었다). 접힘 자체는 src/ppppScreens.test.tsx 가 본다
    const steps = within(document.getElementById("how")!).getAllByRole("listitem");
    expect(steps.map((li) => li.getAttribute("data-track"))).toEqual(["platform", "page", "proposal"]);
    expect(steps.map((li) => li.querySelector(".lp-step-name")?.textContent)).toEqual(["1. Platform", "2. Page", "3. Proposal"]);
    expect(screen.getByRole("heading", { name: /세 가지 질문이 한/ })).toBeTruthy();
    // 숨긴 화면을 말하지 않는다 — 「계산해 보는 순서」 · Plan 이름
    expect(document.getElementById("how")!.textContent).not.toMatch(/\bPlan\b|계산해 보는/);
    // 늘 보인다 — 나타나기 효과(처음엔 투명)를 달지 않는다
    expect(document.getElementById("how")!.querySelector(".lh-reveal")).toBeNull();
  });

  it("「아직 못 하는 것」 절이 있고, 공실 예측을 약속하지 않는다", () => {
    render(<Landing />);
    expect(screen.getByRole("heading", { name: "아직 못 하는 것" })).toBeTruthy();
    expect(text()).toContain("앞날을 맞힌다는 약속은 하지 않습니다");
  });

  it("쪽 앵커는 모두 이 페이지에 있고 App 의 랜딩 해시 목록(LANDING_ANCHORS)에 들어 있다 — 로그인한 사람이 눌러도 랜딩에 남는다", () => {
    render(<Landing />);
    const appRoutes = new Set(["#login", "#help", NOTICE_HASH, QNA_HASH]);
    const anchors = [...document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]')]
      .map((a) => a.getAttribute("href")!)
      .filter((href) => href.length > 1 && !href.startsWith("#/") && !appRoutes.has(href));
    expect(anchors.length).toBeGreaterThan(0);
    for (const href of anchors) {
      expect(document.getElementById(href.slice(1)), href).toBeTruthy();
      expect(LANDING_ANCHORS as readonly string[], href).toContain(href.slice(1));
    }
    for (const id of LANDING_ANCHORS) expect(document.getElementById(id), id).toBeTruthy();
  });

  it("휴대폰 메뉴는 닫혀 있으면 숨고, 열면 절 메뉴와 시작하기가 나오고 Esc 로 닫힌다", () => {
    render(<Landing />);
    const toggle = screen.getByRole("button", { name: "메뉴 열기" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("lh-mobile-menu")!.hidden).toBe(true);
    fireEvent.click(toggle);
    const menu = screen.getByRole("navigation", { name: "모바일 메뉴" });
    expect(within(menu).getByRole("link", { name: "시작하기" }).getAttribute("href")).toBe("#/role");
    expect(within(menu).getByRole("link", { name: "상권 탐색 시작" }).getAttribute("href")).toBe("#/explore");
    expect(within(menu).getByRole("link", { name: "이용 방법" }).getAttribute("href")).toBe("#process");
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("button", { name: "메뉴 열기" }).getAttribute("aria-expanded")).toBe("false");
    expect(document.getElementById("lh-mobile-menu")!.hidden).toBe(true);
    expect(document.body.style.overflow).toBe("");
  });

  it("시안의 03 · 04 자리에서 지금 제공하는 것(빈 자리 확인 · 입점 희망서)을 말하고, 그 버튼이 앱의 해당 트랙으로 간다(2026-12-20)", () => {
    render(<Landing />);
    expect(screen.getByRole("heading", { level: 2, name: /어느 건물 몇 층이\s*비었는지 봅니다/ })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: /고른 자리를\s*건물주에게 직접 전합니다/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "빈 자리 지도에서 보기" }).getAttribute("href")).toBe("#/explore?track=page");
    expect(screen.getByRole("link", { name: "입점 희망서 작성하기" }).getAttribute("href")).toBe("#/explore?track=proposal");
    // 입점 점검은 허가 판정이 아니라고 함께 적는다 — 「입점 가능」 「허가됨」이라 쓰지 않는다(flow/useCheckLabels 와 같은 규칙)
    expect(document.getElementById("vacancy")!.textContent).toContain("허가 판정이 아니에요");
    expect(text()).not.toMatch(/입점 가능|허가됨/);
  });

  it("빈 자리 확인의 건물 그림은 앱의 3D 트윈 그림이다 — 예시라고 적고, 층 색 이름은 앱 그대로이며, 현장 확인이 아니라고 적는다(2026-12-20 사용자 지시)", () => {
    render(<Landing />);
    const figure = document.querySelector<HTMLElement>("#vacancy figure[data-example]")!;
    const img = within(figure).getByRole("img");
    expect(img.getAttribute("alt")).toMatch(/3D 디지털 트윈/);
    expect(img.getAttribute("alt")).toMatch(/예시/);
    expect(img.getAttribute("src")).toBeTruthy();
    // 범례는 앱 3D 트윈의 상태 이름 · 견본 그대로(lib/twinGeometry 의 TWIN_STATUS) — 그림에 나온 셋.
    // 랜딩은 첫 청크를 가볍게 두려고 그 모듈을 읽지 않고 옮겨 적었으니 여기서 맞춰 본다
    const items = within(within(figure).getByRole("list", { name: "층 색" })).getAllByRole("listitem");
    const shown = [TWIN_STATUS.vacant_confirmed, TWIN_STATUS.vacant_probable, TWIN_STATUS.occupied];
    expect(items.map((li) => li.textContent)).toEqual(shown.map((status) => status.label));
    // 견본의 색 · 빗금은 styles/tokens.css 의 [data-vac] 한 곳이 칠한다 — 랜딩이 제 색을 따로 적지 않는다
    expect(items.map((li) => li.querySelector(".lh-key")!.getAttribute("data-vac"))).toEqual(shown.map((status) => status.vac));
    // 그림(assets/vacancy-twin-*.webp)은 이 이름 · 색으로 뽑은 정지 이미지다 — 트윈의 상태 이름이나 색을 바꾸면 범례만 바뀌고 그림은 그대로라
    // 여기가 빨개진다. 그때는 그림을 다시 뽑고(docs/decision-landing-twin-image-2026-12-20.md 「다시 뽑는 법」) 이 값을 고친다
    expect([TWIN_STATUS.vacant_confirmed, TWIN_STATUS.vacant_probable, TWIN_STATUS.occupied].map(({ label, color }) => [label, color])).toEqual([
      ["공실확정", "#BCE04F"], ["공실의심", "#E3F2BC"], ["영업 확인", "#C3CCC2"],
    ]);
    expect(figure.textContent).toContain("현장에서 확인한 것이 아닙니다");
    // 처음 이름(twin-vacancy-example*)으로 되돌리지 않는다 — 같은 내용이면 같은 주소가 되고, 그 주소는 text/plain 헤더째 CDN · 브라우저 캐시에 최대 1년 남는다
    const srcs = [img.getAttribute("src"), figure.querySelector("source")?.getAttribute("srcset")];
    expect(srcs).toEqual([expect.any(String), expect.any(String)]);
    expect(srcs.join(" ")).not.toMatch(/twin-vacancy-example/);
    // 2D 층 막대는 이 절에서 내렸다(첫 화면 · 04 데이터의 예시 그림은 그대로)
    expect(figure.querySelector(".lh-floor")).toBeNull();
  });

  it("예시 지도에서 구를 고르면 오른쪽 이름이 따라 바뀐다", () => {
    render(<Landing />);
    fireEvent.change(screen.getByRole("combobox", { name: "구 선택" }), { target: { value: "11680" } });
    expect(document.querySelector(".lh-explore-gu")!.textContent).toBe("강남구");
  });
});

describe("랜딩 — 말하지 않는 것", () => {
  it("주장하는 글의 숫자는 출처 있는 것뿐이다 — 정확도·고객 수·요금 같은 근거 없는 숫자가 없다", () => {
    render(<Landing />);
    // 허용: 서빙 거점 수(landingFacts) · 단계 · 질문 번호(1~4) · 예시 지도의 구 수(행정 경계 · 시안) · 적용한 출처 수(04 절 표에서 센다) ·
    // 행정 경계 자료의 사용 허락 이름(Apache 2.0) · 저작권 연도. 새 숫자를 쓰려면 출처와 함께 한 곳에 두고 여기 허용한다.
    const digits = (claimText().match(/\d[\d,.]*/g) ?? []).map((d) => d.replace(/[.,]$/, ""));
    const allowed = new Set([String(LANDING_HUBS), "1", "2", "3", "4", String(GU_COUNT), String(APPLIED_SOURCE_COUNT), "2.0", "2026"]);
    expect(digits.filter((d) => !allowed.has(d))).toEqual([]);
    expect(text()).toContain(`${LANDING_REGION} ${LANDING_HUBS}개 상권`);
  });

  it("예시 영역에는 늘 「예시」 또는 「추정」이 함께 적혀 있고, 장식 숫자는 읽기 도구에서 숨는다", () => {
    render(<Landing />);
    const examples = [...document.querySelectorAll("[data-example]")];
    expect(examples.length).toBeGreaterThanOrEqual(5);
    for (const el of examples) expect(el.textContent, el.className || el.id).toMatch(/예시|추정/);
    const decos = [...document.querySelectorAll("[data-deco]")];
    expect(decos.length).toBeGreaterThan(0);
    for (const el of decos) expect(el.getAttribute("aria-hidden"), el.textContent ?? "").toBe("true");
  });

  it("예시 그림에도 앱이 주지 않는 지표(3년 생존률 · 매출지수 · 폐업률)는 그리지 않는다(2026-12-19 사용자 지시)", () => {
    render(<Landing />);
    for (const el of document.querySelectorAll("[data-example]")) {
      expect(el.textContent, el.className || el.id).not.toMatch(/생존|매출\s*지수|폐업/);
    }
    const layers = screen.getByRole("group", { name: "지도에 표시할 지표" });
    expect(within(layers).getAllByRole("button").map((button) => button.textContent)).toEqual(["공실률", "유동인구", "임대시세"]);
  });

  it("화면에서 숨긴 옛 Posting 계산(입점 비용 · 손익분기 · 회수)을 예시로도 말하지 않는다(2026-12-20 사용자 지시 · lib/screenFlags)", () => {
    render(<Landing />);
    // 구절이 아니라 줄기로 잡는다(「비용부터 계산하기」 「누적 손익」 「회수 12개월」 「입점 계산」도 걸리게).
    // Plan 소개(#how 의 넷째 질문)만은 설정으로 켜면 「비용과 회수 기간」을 말해야 하므로 그 항목을 빼고 본다.
    const shown = document.body.cloneNode(true) as HTMLElement;
    shown.querySelectorAll('[data-track="posting"]').forEach((el) => el.remove());
    // Proposal 3단계 질문 하나만 뺀다 — 2026-12-24 사용자가 정한 글이고, 옛 계산이 아니라 창업자가 바라는 월세 · 관리비를 적는 칸이다
    const said = shown.textContent!.split("원하시는 월세, 관리비 등 비용을 작성해주세요.");
    expect(said).toHaveLength(2);
    expect(said.join(" ")).not.toMatch(/손익|사업성|비용|회수|객단가|권리금|본전|판매량|시뮬레이|계산기|입점 계산|\bPosting\b/);
    expect(document.getElementById("cost")).toBeNull();
    expect(document.getElementById("feasibility")).toBeNull();
    // 예시 희망서에도 PlaceOS 가 계산 · 추정한 값을 넣지 않는다(L16 — components/proposal/BriefForm)
    expect(document.querySelector("#proposal [data-example]")!.textContent).not.toMatch(/필요|평균|추정|예상/);
  });

  it("주장하는 글에 퍼센트를, 어디에도 정확도·적중률을 쓰지 않는다(LSTM 두 축은 확인 대기, 업종 추천은 기준선 대비 +3.4%p 일 뿐이다)", () => {
    render(<Landing />);
    expect(claimText()).not.toMatch(/%/);
    expect(text()).not.toMatch(/정확도|적중|맞힐 확률/);
  });

  it("금지 표현을 쓰지 않는다", () => {
    render(<Landing />);
    for (const word of ["AI 기반", "혁신적인", "원스톱", "올인원", "차세대", "최적의", "완벽한"]) {
      expect(text(), word).not.toContain(word);
    }
  });

  it("요금을 확정해 말하지 않는다 — 시범 운영 중 결제 없음까지만", () => {
    render(<Help />);
    expect(text()).not.toMatch(/원\/월|월\s*\d|무료 체험|평생 무료/);
    expect(text()).toContain("정해지기 전에는 결제를 요구하지 않습니다");
  });
});

describe("랜딩 — 법·접근성 최소선", () => {
  it("처리방침과 문의 링크가 있다(구글 OAuth 앱 게시 요건)", () => {
    render(<Landing />);
    const policy = screen.getAllByRole("link", { name: "개인정보 처리방침" });
    expect(policy.length).toBeGreaterThanOrEqual(1);
    for (const a of policy) expect(a.getAttribute("href")).toBe(PRIVACY_POLICY_PATH);
    expect(screen.getByRole("link", { name: "문의" }).getAttribute("href")).toMatch(/^mailto:/);
  });

  it("첫 화면 예시 지도에 이름이 있고 「예시 데이터」 표시가 늘 보이며, 문서 구조(header·main·footer)가 선다", () => {
    render(<Landing />);
    const map = screen.getByRole("img", { name: /공실률 지도, 성동구 강조 \(예시 데이터\)/ });
    const figure = map.closest("[data-example]");
    expect(figure).toBeTruthy();
    // 떠 있는 「의견 보내기」가 이 표시를 덮지 않게 비켜 달라는 표시(VisitorFeedback 이 읽는다)
    expect(within(figure as HTMLElement).getByText("예시 데이터").closest("[data-keep-clear]")).toBeTruthy();
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("main")).toBeTruthy();
    expect(screen.getByRole("contentinfo")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "본문으로 건너뛰기" }).getAttribute("href")).toBe("#main");
  });
});
