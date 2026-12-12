import { useEffect } from "react";
import { PRIVACY_POLICY_PATH } from "@/lib/privacyPolicy";
import { NOTICE_HASH } from "@/lib/notices";
import { QNA_HASH, QNA_NEW_HASH } from "@/lib/qna";
import "./Landing.css";

const FAQ: { q: string; a: JSX.Element | string }[] = [
  {
    q: "비용이 드나요?",
    a: "지금은 시범 운영 중이라 결제 없이 쓸 수 있습니다. 요금은 아직 정해지지 않았고, 정해지기 전에는 결제를 요구하지 않습니다.",
  },
  {
    q: "가입하면 무엇을 받나요?",
    a: <>이메일 주소 하나로 시작합니다. 직접 적은 사업 정보는 본인 계정에서만 보이고, 계정 화면에서 탈퇴하면 바로 지웁니다.
      자세한 내용은 <a href={PRIVACY_POLICY_PATH} target="_blank" rel="noopener noreferrer">개인정보 처리방침</a>에 있습니다.</>,
  },
  {
    q: "데이터는 어디서 오나요?",
    a: "건축물대장(국토교통부 건축HUB), 상가 정보(소상공인시장진흥공단), 한국부동산원 R-ONE, 서울시 상권·생활인구 같은 공공데이터입니다. 지도는 네이버 지도를 씁니다.",
  },
  {
    q: "건물주도 쓸 수 있나요?",
    a: "네. 건물주는 소유자 확인을 거쳐 빈 층 정보와 층별 배치도 사진을 올릴 수 있고, 창업자가 남긴 입점 희망서를 보고 먼저 제안할 수 있습니다. 등록과 게시는 무료이고, PlaceOS 는 중개보수나 성사 수수료를 받지 않습니다.",
  },
];

/** 랜딩의 기존 FAQ·문의 수단을 별도 페이지에서 제공한다. */
export default function Help() {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="lp">
      <header className="lp-bar">
        <div className="lp-wrap lp-bar-row">
          <a className="lp-logo" href="#" aria-label="PlaceOS 처음으로">
            <span className="lp-logo-mark" aria-hidden>P</span><span>PlaceOS</span>
          </a>
          <nav className="lp-bar-actions" aria-label="이용 안내">
            <a className="lp-textlink" href={NOTICE_HASH}>공지사항</a>
            <a className="lp-textlink" href={QNA_HASH}>Q&amp;A</a>
            <a className="lp-textlink" href="#">처음으로</a>
          </nav>
        </div>
      </header>
      <main className="lp-wrap lp-help">
        <h1>고객센터</h1>
        <p className="lp-sub">궁금한 질문을 누르면 답변을 확인할 수 있습니다.</p>
        <section className="lp-help-section" aria-labelledby="help-faq">
          <h2 id="help-faq">자주 묻는 것</h2>
          <div className="lp-faq">
            {FAQ.map((f) => <details key={f.q}>
              <summary>{f.q}</summary><p>{f.a}</p>
            </details>)}
          </div>
        </section>
        <section className="lp-help-section" aria-labelledby="help-contact">
          <h2 id="help-contact">문의하기</h2>
          {/* 2026-12-11 사용자 지시 「이메일로 문의하기 말고 Q&A 게시판에 문의하기로」 — 운영자가 게시판에서 답한다(lib/qna) */}
          <p className="lp-sub">찾는 답변이 없으면 Q&amp;A 게시판에 질문을 남겨 주세요. 운영자가 게시판에서 답합니다.</p>
          <div className="lp-cta-row">
            <a className="lp-btn lp-btn-primary" href={QNA_NEW_HASH}>Q&amp;A 게시판에 문의하기</a>
            <a className="lp-btn lp-btn-ghost" href={QNA_HASH}>다른 질문과 답변 보기</a>
          </div>
        </section>
      </main>
      <footer className="lp-foot">
        <div className="lp-wrap lp-foot-row">
          <p>PlaceOS <span className="lp-foot-status">시범 운영 중</span></p>
          <a href={PRIVACY_POLICY_PATH} target="_blank" rel="noopener noreferrer">개인정보 처리방침</a>
        </div>
      </footer>
    </div>
  );
}
