import { NOTICE_HASH } from "@/lib/notices";
import { QNA_HASH } from "@/lib/qna";
import { PRIVACY_POLICY_PATH } from "@/lib/privacyPolicy";
import { SITE_SCOPE_KEY, scopeHref } from "@/lib/siteScope";
import { stepCountWord } from "@/lib/screenFlags";
import { Logo } from "./ui";
import { NAV_ITEMS } from "./anchors";
import { VISIBLE_TRACK_NAMES } from "./ppppSteps";

/**
 * 바닥 — 시안의 세 칸(소개 · Home · Product)에 PlaceOS 의 안내 칸(고객센터 · 공지사항 · Q&A · 문의 · 개인정보 처리방침)을 더했다.
 * 처리방침 · 문의 링크는 구글 OAuth 앱 게시 요건이라 빼지 않는다(Landing.test). Home 칸에는 더한 절(07~09)로 가는 링크도 둔다.
 * 아래 안내는 시안의 「상권 수치는 공공 통계를 기준으로 보정한 예시 데이터」를 이 페이지 범위로 고쳤다(앱의 수치는 05 절 표의 출처).
 * 2026-12-20: Product 칸의 「입점 비용 계산기」 · 「손익분기 시뮬레이터」와 계산 결과 면책 문장은 화면에서 숨긴 옛 Posting 계산이라 뺐고,
 * 지금 제공하는 빈 자리 확인 · 입점 희망서와 그 한계로 바꿨다(사용자 지시).
 */
export const SiteFooter = () => (
  <footer className="lh-footer lh-on-dark">
    <div className="lh-container">
      <div className="lh-grid lh-footer-grid">
        <div className="lh-footer-brand">
          <Logo tone="light" />
          <p>창업자를 위한 상권 분석과 입점 검토 작업 공간. 부동산 중개를 하지 않으며 수수료를 받지 않습니다.</p>
        </div>
        <nav aria-label="페이지 안내" className="lh-footer-col is-home">
          <p className="lh-label">Home</p>
          <ul>
            {NAV_ITEMS.map((item) => <li key={item.id}><a href={`#${item.id}`} className="lh-link-quiet">{item.label}</a></li>)}
            <li><a href="#how" className="lh-link-quiet">{stepCountWord(VISIBLE_TRACK_NAMES.length)} 가지 질문</a></li>
            <li><a href="#owners" className="lh-link-quiet">건물주</a></li>
            <li><a href="#limits" className="lh-link-quiet">아직 못 하는 것</a></li>
          </ul>
        </nav>
        <div className="lh-footer-col is-product">
          <p className="lh-label">Product</p>
          <ul>
            <li><a href="#/explore" className="lh-link-quiet">상권 지도</a></li>
            <li><a href="#vacancy" className="lh-link-quiet">빈 자리 확인</a></li>
            <li><a href="#proposal" className="lh-link-quiet">입점 희망서</a></li>
            <li><a href="#data" className="lh-link-quiet">데이터 출처</a></li>
          </ul>
        </div>
        <div className="lh-footer-col is-support">
          <p className="lh-label">Support</p>
          <ul>
            <li><a href="#help" className="lh-link-quiet">자주 묻는 것 · 고객센터</a></li>
            <li><a href={NOTICE_HASH} className="lh-link-quiet">공지사항</a></li>
            <li><a href={QNA_HASH} className="lh-link-quiet">Q&amp;A 게시판</a></li>
            <li><a href="mailto:seoghyeonbag36@gmail.com" className="lh-link-quiet">문의</a></li>
            <li><a href={PRIVACY_POLICY_PATH} target="_blank" rel="noopener noreferrer" className="lh-link-quiet">개인정보 처리방침</a></li>
            {SITE_SCOPE_KEY !== "seoul" && <li><a href={scopeHref("seoul")} className="lh-link-quiet">서울 상권 보기</a></li>}
          </ul>
        </div>
      </div>

      <div className="lh-footer-bottom">
        <p>
          PlaceOS는 시범 운영 중입니다. 이 페이지의 지도와 대시보드 수치는 화면을 설명하려고 만든 예시 데이터이며 실제 시장과 다릅니다. 입점 점검과 빈 층 추정은 판단을 돕는 참고 자료이며 허가 판정이나 현장 확인을 대신하지 않습니다.
        </p>
        <p className="lh-num lh-footer-copy">© 2026 PlaceOS</p>
      </div>
    </div>
  </footer>
);
