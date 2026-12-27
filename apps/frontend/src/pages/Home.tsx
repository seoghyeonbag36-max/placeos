import { lazy, Suspense, useEffect, useState } from "react";
import type { AccountScreen } from "@/components/AccountDialog";
import { PRIVACY_POLICY_PATH } from "@/lib/privacyPolicy";
import { getAuthProviders } from "@/lib/api";
import type { AuthProviders } from "@/lib/api";
import { PLAN_ON_SCREEN } from "@/lib/screenFlags";
import { takeQnaReturn } from "@/lib/qna";
import "./Account.css";

const Login = lazy(() => import("./Login"));
const Signup = lazy(() => import("./Signup"));

export default function Home() {
  const [screen, setScreen] = useState<AccountScreen>(() => window.location.hash === "#signup" ? "signup" : "login");
  // 구글 로그인이 켜져 있는가(2026-10-05) — 서버 설정 하나(GOOGLE_CLIENT_ID)가 정한다. 못 물어보면
  // (서버 다운·옛 서버) 이메일 폼만 그린다. 구글 버튼이 없어도 들어올 길은 남아 있어야 한다.
  const [google, setGoogle] = useState<string | null>(null);
  const [social, setSocial] = useState<AuthProviders | undefined>();
  useEffect(() => {
    let alive = true;
    getAuthProviders()
      .then((p) => { if (alive) { setGoogle(p.google_client_id ?? null); setSocial(p); } })
      .catch(() => { /* 이메일 폼만 — 위 주석 */ });
    return () => { alive = false; };
  }, []);
  // 해시가 화면을 고른다(2026-10-08 — 랜딩의 CTA 가 `#signup` · `#login`). 이미 열려 있는 동안 주소창에서 해시만
  // 바뀌어도(새로고침 없이) 따라간다. 화면 안의 로그인 ↔ 가입 전환(go)은 replaceState 라 이 이벤트를 내지 않는다
  // (로그인 · 가입을 마친 「account」만 이벤트를 낸다 — 아래 go).
  useEffect(() => {
    const onHash = () => {
      const h = window.location.hash;
      if (h === "#signup") setScreen("signup");
      else if (h === "#login") setScreen("login");
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const go = (next: AccountScreen) => {
    if (next === "login" || next === "signup") {
      setScreen(next);
      window.history.replaceState(null, "", `#${next}`);
    } else {
      // 로그인 · 가입이 끝났다(「account」) — 해시를 비우고 App 에 알린다: 로그인한 사람의 첫 화면도 랜딩이다(2026-12-11 · App.tsx LANDING_HASHES).
      // 그전엔 이벤트 없이 비워 App 이 옛 해시(#login)를 쥔 채 지도 작업 화면을 냈다 — 구글만 그랬다(네이버 · 카카오는 callback 이 흐름 홈을 냈다)
      // Q&A 게시판의 「로그인하고 질문하기」로 왔으면 그 화면으로 돌아간다(2026-12-11 · lib/qna.rememberQnaReturn)
      window.history.replaceState(null, "", window.location.pathname + window.location.search + (takeQnaReturn() ?? ""));
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  };
  return <main className="acct home ref-theme">
    <header><p className="acct-eyebrow">PlaceOS · 나의 창업 작업 공간</p>
      <h1>내 사업의 시작,<br />내게 맞는 상권에서.</h1>
      {/* 2026-12-01: 「홍보 준비」(Program)는 11-25 에 화면에서 빠졌고, Plan(입점 계산)은 화면에서 숨겼다(lib/screenFlags) */}
      <p className="acct-lede">창업할 업종과 사업 방향을 저장하고, 상권 탐색부터 {PLAN_ON_SCREEN ? "입점 계산까지" : "빈 자리 확인과 입점 희망서까지"} 이어가세요.</p>
      <p>직접 입력한 사업 정보는 본인 계정에서만 확인할 수 있습니다.</p>
      {/* 구글 OAuth 앱 게시는 홈페이지에서 처리방침으로 가는 링크를 요구한다(docs/runbook-custom-domain-placeos-kr-2026-10-08.md §5). */}
      <p className="acct-muted home-policy">
        <a href="#">← PlaceOS 소개</a>{" · "}
        <a href={PRIVACY_POLICY_PATH} target="_blank" rel="noopener noreferrer">개인정보 처리방침 (새 창)</a>
      </p>
    </header>
    <section aria-label="계정 시작"><Suspense fallback={<p className="acct-lede">불러오는 중…</p>}>{screen === "signup"
      ? <Signup go={go} googleClientId={google} socialProviders={social} />
      : <Login go={go} googleClientId={google} socialProviders={social} />}</Suspense></section>
  </main>;
}
