import { Arrow, Eyebrow } from "./ui";

/**
 * 건물주 절(직거래 연결 층 · 2026-11-18) — 문구는 그전 랜딩 그대로, 모양만 시안의 두 칸(왼쪽 제목 · 요지 · 주 버튼 / 오른쪽 목록)으로 옮겼다.
 * 첫 화면의 「빈 자리 올리는 방법 보기」(#owners)가 여기로 온다. 「중개」는 부정문으로만 쓴다(직거래 연결 규칙).
 */
export const OwnersSection = () => (
  <section id="owners" aria-labelledby="owners-title" className="lh-section lh-bg-surface lh-border-y">
    <div className="lh-container lh-grid lh-owners">
      <div className="lh-owners-lead">
        <Eyebrow index="07">건물주</Eyebrow>
        <h2 id="owners-title" className="lh-h2 lh-reveal">
          건물주이신가요?{" "}
          <br />
          빈 자리를 직접 올리세요
        </h2>
        <p className="lh-lead lh-reveal lh-owners-sub">
          소유자 확인을 거친 매물만 창업자에게 보이고, 창업자의 문의·방문 예약·조건 제안을 직접 받습니다. 등록·게시는 무료입니다.
        </p>
        <div className="lh-reveal lh-owners-cta">
          <a className="lh-btn lh-btn-primary" href="#/owner">빈 자리 직접 올리기 <Arrow /></a>
        </div>
        <p className="lh-owners-founder">
          <span>창업자라면</span>
          <a href="#/listings" className="lh-focus"><span className="lh-link-quiet">건물주 확인 매물 보기</span> <Arrow /></a>
          <a href="#/brief" className="lh-focus"><span className="lh-link-quiet">원하는 자리를 희망서로 남기기</span> <Arrow /></a>
        </p>
      </div>
      <ul className="lh-owners-list">
        <li>오래 비어 있는 자리, 2층 이상, 팝업(단기 사용)도 올릴 수 있습니다.</li>
        <li>층별 배치도 사진을 올리면 지도의 개략 배치도가 실제 배치도로 바뀝니다.</li>
        <li>창업자가 남긴 입점 희망서(업종·면적·층·예산)를 보고 내 매물로 먼저 제안할 수도 있습니다.</li>
        <li>PlaceOS 는 부동산 중개를 하지 않으며 중개보수·성사 수수료를 받지 않습니다.</li>
      </ul>
    </div>
  </section>
);
