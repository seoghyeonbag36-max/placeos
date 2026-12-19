import { useEffect, useRef, useState } from "react";
import { NOTICE_HASH } from "@/lib/notices";
import { QNA_HASH } from "@/lib/qna";
import { Arrow, Logo } from "./ui";
import { useScrolledPast, useScrollSpy } from "./hooks";
import { NAV_ITEMS } from "./anchors";

/** 스크롤 위치를 잴 절 — 메뉴 여섯 뒤의 #how 부터는 메뉴에 없는 절(질문 · 건물주 · 한계)이라, 거기서는 어느 메뉴도 켜지 않는다 */
const SPY_IDS = [...NAV_ITEMS.map((item) => item.id), "how"];

/** 넓은 화면(가로 메뉴 · 계정 링크가 한 줄에 들어가는 폭)의 기준 — landing.css 의 1200px 미디어 쿼리와 같은 값 */
const WIDE = 1200;

/** 계정 · 이용 안내 링크 넷 — 그전 랜딩의 머리 링크 그대로(2026-12-11 사용자 지시: 고객센터 옆 공지사항 · 그 옆 Q&A) */
const AccountLinks = ({ signedIn, onPick }: { signedIn: boolean; onPick?: () => void }) => (
  <>
    <a href="#help" onClick={onPick}>고객센터</a>
    <a href={NOTICE_HASH} onClick={onPick}>공지사항</a>
    <a href={QNA_HASH} onClick={onPick}>Q&amp;A</a>
    {signedIn ? <a href="#/me" onClick={onPick}>내 정보</a> : <a href="#login" onClick={onPick}>로그인</a>}
  </>
);

/**
 * 고정 머리 — 시안의 머리(로고 · 절 메뉴 여섯 · 휴대폰 메뉴)에 PlaceOS 의 계정 링크 넷과 「시작하기」(입장 선택 `#/role` · 7판)를 더했다.
 * 시안의 머리 버튼 「상권 탐색 시작」 자리에 「시작하기」를 둔다 — 「상권 탐색 시작」은 첫 화면 · 휴대폰 메뉴 · 마지막 절에 그대로 있다.
 * 휴대폰 메뉴는 닫혀 있으면 hidden 이라 그 안의 링크는 읽기 도구 · 역할 검색에 잡히지 않는다(계정 링크가 둘로 읽히지 않는다).
 */
export const SiteHeader = ({ signedIn }: { signedIn: boolean }) => {
  const scrolled = useScrolledPast(8);
  const activeId = useScrollSpy(SPY_IDS);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const focusables = () => Array.from(menuRef.current?.querySelectorAll<HTMLElement>("a[href], button") ?? []);
    focusables()[0]?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        toggleRef.current?.focus();
        return;
      }
      if (event.key !== "Tab") return;
      const items = [toggleRef.current, ...focusables()].filter(Boolean) as HTMLElement[];
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    const onResize = () => { if (window.innerWidth >= WIDE) setMenuOpen(false); };
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", onResize);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", onResize);
    };
  }, [menuOpen]);

  const close = () => setMenuOpen(false);

  return (
    <header className={`lh-header${scrolled || menuOpen ? " is-solid" : ""}${menuOpen ? " is-menu-open" : ""}`}>
      <div className="lh-container lh-header-row">
        <a href="#" className="lh-focus lh-header-logo" aria-label="PlaceOS 처음으로">
          <Logo />
        </a>

        <nav aria-label="주요 메뉴" className="lh-header-nav">
          <ul>
            {NAV_ITEMS.map((item) => {
              const active = activeId === item.id;
              return (
                <li key={item.id}>
                  <a href={`#${item.id}`} aria-current={active ? "location" : undefined} className={`lh-focus lh-nav-link${active ? " is-active" : ""}`}>
                    {item.label}
                    <span aria-hidden="true" className="lh-nav-bar" />
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="lh-header-actions">
          <nav aria-label="이용 안내 및 계정" className="lh-header-account">
            <AccountLinks signedIn={signedIn} />
          </nav>
          <a href="#/role" className="lh-btn lh-btn-primary lh-btn-compact">
            시작하기 <Arrow />
          </a>
          <button
            ref={toggleRef}
            type="button"
            className="lh-focus lh-menu-toggle"
            aria-expanded={menuOpen}
            aria-controls="lh-mobile-menu"
            aria-label={menuOpen ? "메뉴 닫기" : "메뉴 열기"}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className={`lh-menu-icon${menuOpen ? " is-open" : ""}`} aria-hidden="true"><span /><span /></span>
          </button>
        </div>
      </div>

      <div id="lh-mobile-menu" ref={menuRef} hidden={!menuOpen} className="lh-mobile-menu">
        <nav aria-label="모바일 메뉴" className="lh-container lh-mobile-nav">
          <div>
            <ol className="lh-mobile-list">
              {NAV_ITEMS.map((item, index) => (
                <li key={item.id}>
                  <a href={`#${item.id}`} onClick={close} className="lh-focus">
                    <span className="lh-label lh-mobile-index" data-deco aria-hidden="true">0{index + 1}</span>
                    {item.label}
                  </a>
                </li>
              ))}
            </ol>
            <p className="lh-mobile-account">
              <AccountLinks signedIn={signedIn} onPick={close} />
            </p>
          </div>
          <div className="lh-mobile-ctas">
            <a href="#/role" className="lh-btn lh-btn-primary" onClick={close}>시작하기 <Arrow /></a>
            <a href="#/explore" className="lh-btn lh-btn-outline" onClick={close}>상권 탐색 시작 <Arrow /></a>
          </div>
        </nav>
      </div>
    </header>
  );
};
