import { useEffect, useRef, useState } from "react";
import { Button } from "@/design/components/Button";
import { finishSocialLogin, socialLoginError } from "@/lib/socialLogin";
import { saveToken } from "@/lib/session";
import { resumeHash } from "@/flow/context";
import { takeQnaReturn } from "@/lib/qna";
import "./Account.css";

export default function SocialCallback() {
  const [query] = useState(() => window.location.search);
  const request = useRef<Promise<string> | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let alive = true;
    // 인증 코드·state를 주소에서 지운다. StrictMode에서도 교환은 한 번만 한다.
    window.history.replaceState(null, "", window.location.pathname + "#login");
    request.current ??= finishSocialLogin(query);
    request.current.then((token) => { if (alive) {
      // 흐름(5판)에서 저장·계획 만들기를 누르고 떠났으면 그 화면으로 돌아간다 — 할 일은 그 화면이 잇는다.
      // Q&A 게시판의 「로그인하고 질문하기」로 떠났으면 그 화면으로(2026-12-11). 둘 다 남아 있으면 흐름 쪽이 나중에 누른 것이다 —
      // Q&A 쪽을 누를 때 흐름의 할 일을 지운다(lib/qna.rememberQnaReturn). Q&A 쪽은 어느 경우든 여기서 꺼내 지운다
      const flowBack = resumeHash();
      const qnaBack = takeQnaReturn();
      window.history.replaceState(null, "", window.location.pathname + (flowBack ?? qnaBack ?? ""));
      saveToken(token);
    } },
      (err: unknown) => { if (alive) setError(socialLoginError(err)); });
    return () => { alive = false; };
  }, [query]);
  return <main className="acct"><h1>PlaceOS 로그인</h1>
    {error ? <><p role="alert">{error}</p><Button onClick={() => {
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }}>로그인 화면으로</Button></> : <p role="status">로그인을 확인하는 중…</p>}
  </main>;
}
