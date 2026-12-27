import type { CSSProperties } from "react";
import type { VacKey } from "@/lib/vacancyLook";
import { Arrow, Eyebrow } from "./ui";
// 처음 이름(twin-vacancy-example*)에서 바꿨다 — 그 주소는 text/plain 헤더째 CDN · 브라우저 캐시에 최대 1년 남는다(같은 이름 · 같은 내용이면 같은 주소).
// 이유: docs/decision-landing-twin-image-2026-12-20.md 3절
import twinExample from "./assets/vacancy-twin-wide.webp";
import twinExampleSmall from "./assets/vacancy-twin-narrow.webp";

/**
 * Page 에서 보는 것 — 지금 화면에 **있는** 것만 적는다(2026-12-20 코드로 확인 · 근거는 docs/decision-landing-drop-posting-2026-12-20.md).
 * 빼 둔 것: 빈 층 「창업 가능 등급」(근거에 Plan 쪽 3-Tier 비용 추정이 섞여 있어 이 페이지가 옛 Posting 계산을 다시 말하게 된다).
 */
const FEATURES = [
  { title: "공실 히트맵", body: "상권 안에서 빈 자리가 몰린 곳을 색으로 먼저 봅니다." },
  { title: "건물 · 층별 빈 자리", body: "건물마다 어느 층이 비었는지 보고, 건물주가 확인해 올린 빈 층과 공공데이터로 추정한 빈 층을 나눠 표시합니다." },
  { title: "층 배치도 사진", body: "건물주가 층별 배치도 사진을 올리면 그 층의 개략 배치도가 실제 배치도로 바뀝니다." },
  { title: "입점 점검", body: "그 층에 내 업종이 들어갈 수 있는지 건축물 용도와 토지이용규제로 먼저 봅니다. 허가 판정은 아닙니다." },
  { title: "3D 건물 · 거리뷰 · 인허가 이력", body: "외관과 층을 3D 로 돌려 보고, 거리뷰로 주변을 살피고, 그 지번에서 어떤 업종이 문을 열고 닫았는지 봅니다." },
  { title: "후보 비교", body: "마음에 둔 자리를 나란히 놓고, 자료에서 확인된 것과 더 확인할 것을 나눠 봅니다." },
];

/**
 * 그림 속 층 색 — 앱 3D 트윈의 상태 이름 · 견본 그대로(lib/twinGeometry 의 TWIN_STATUS 와 같은 이름 · 같은 `data-vac` · 그림에 나온 셋만).
 * TWIN_STATUS 를 읽지 않고 옮겨 적었다 — 랜딩은 첫 청크에 실려서, 그 모듈을 읽으면 3D 기하 계산 전체(약 7KB gzip · 원래 트윈을 열 때만 받는 청크)가
 * 모든 화면의 첫 내려받기에 낀다(12-20 검토). 같은지는 Landing.test 가 본다.
 */
const TWIN_KEYS: { label: string; vac: VacKey }[] = [
  { label: "공실확정", vac: "confirmed" },
  { label: "공실의심", vac: "probable" },
  { label: "영업 확인", vac: "full" },
];

/**
 * 02 빈 자리 확인(시안의 03 자리) — 2026-12-20 사용자 지시 「Posting 관련 내용을 모두 지우고, 현재 PlaceOS에서 제공하는 정보와 데이터로 모두 수정해」로
 * 시안의 「입점 비용 계산」(화면에서 숨긴 옛 Posting 계산) 자리에 넣었다. 지금 Page 가 보여 주는 것을 말한다.
 * 왼쪽 건물 그림은 예시라 data-example 이다. 그림 속 이름(입점 점검 다섯 갈래 중 「확인 필요」 · 항목 이름 · 순서와 맞음/확인 · 경고 한 줄 ·
 * 업종 이름 「카페·디저트」)은 앱 화면 · 서버의 말 그대로다(flow/useCheckLabels · flow/UseCheckCard · 서버 services/use_check · business_fit) —
 * 「입점 가능」 「허가됨」이라 쓰지 않는다. 필지 용도지역이 정해지면 서버는 「다른 지역지구」 항목을 꼭 붙인다(12-20 검토에서 고침).
 *
 * 같은 날 사용자 지시 「빈 자리 확인쪽이 건물 공실 보여줄때 3d 디지털 트윈 이미지를 보여줘」로 2D 층 막대를 **앱의 3D 트윈 그림**으로 바꿨다.
 * 그림은 앱의 3D 트윈 장면(components/twin/SceneTwin · 2026-12-24 새 엔진)으로 **지어낸 예시 거리와 건물**(예시로 · 5층)을 그려 그 장면의 이미지 저장으로 뽑은 것이다 —
 * 실제 건물을 쓰면 실제 주소에 추정 공실을 광고하게 되므로 쓰지 않는다. 층 이름 · 색은 TWIN_STATUS 그대로이고, 창 · 외벽 · 간판 · 옥상 설비 · 나무 · 차 · 사람은
 * 앱에서도 「표현용 · 실측 아님」이다(BuildingTwinDialog 의 NOTES.city · docs/decision-twin-mockup-parity-2026-12-04.md). 건물주 확인 매물은 트윈의 층 색이 아니라 설명에 따로 적는다. 다시 뽑는 법: docs/decision-landing-twin-image-2026-12-20.md
 * 휴대폰(640px 아래)에는 좁은 틀(512×384 · 한 번 다가서서)로 따로 뽑은 그림을 낸다 — 넓은 그림을 줄이면 층 라벨이 6px 안팎으로 읽히지 않고,
 * 앱의 3D 트윈도 좁은 화면(520px 아래)에서는 라벨을 층 이름 + 색 점으로 줄인다(TwinScene 의 COMPACT_W). 두 그림 모두 4:3.
 */
export const VacancySection = () => (
  <section id="vacancy" aria-labelledby="vacancy-title" className="lh-section lh-bg-surface lh-border-y">
    <div className="lh-container">
      <div className="lh-grid lh-head">
        <div className="lh-head-title is-wide">
          <Eyebrow index="02">빈 자리 확인</Eyebrow>
          <h2 id="vacancy-title" className="lh-h2 lh-reveal">
            어느 건물 몇 층이{" "}
            <br />
            비었는지 봅니다
          </h2>
        </div>
        <p className="lh-lead lh-reveal lh-head-lead">
          공실 히트맵에서 빈 자리가 몰린 곳을 찾고, 건물을 고르면 층마다 영업 중인지 비었는지 나눠 봅니다. 그 층에 내 업종이 들어갈 수 있는지도 계약 전에 먼저 점검합니다.
        </p>
      </div>

      <div className="lh-grid lh-vacancy-grid">
        <figure className="lh-reveal lh-building" data-example>
          <div className="lh-building-card">
            <div className="lh-building-head">
              <p className="lh-building-name">3D 디지털 트윈 · 예시 건물</p>
              <span className="lh-label lh-muted lh-tiny">예시 데이터</span>
            </div>
            <picture>
              <source media="(max-width: 639px)" srcSet={twinExampleSmall} width={800} height={600} />
              <img
                className="lh-building-twin"
                src={twinExample}
                width={1200}
                height={900}
                loading="lazy"
                decoding="async"
                alt="3D 디지털 트윈 화면 예시. 네거리 모퉁이에 선 5층짜리 예시 건물에서 빈 층에만 연두 띠가 둘러져 있다. 4층 공실확정은 이어진 띠, 3층 공실의심은 끊어진 띠, 1층 · 2층 · 5층은 영업 확인. 4층이 선택되어 있다."
              />
            </picture>
            <div className="lh-building-body">
              <ul className="lh-keys" aria-label="층 색">
                {TWIN_KEYS.map((key) => (
                  <li key={key.label}><span className="lh-key" data-vac={key.vac} aria-hidden="true" />{key.label}</li>
                ))}
              </ul>
              <div className="lh-check">
                <div className="lh-check-head">
                  <p className="lh-check-title">입점 점검 · 4층 · 카페·디저트</p>
                  <span className="lh-check-badge">확인 필요</span>
                </div>
                <dl className="lh-check-rows">
                  <div><dt>필지 용도지역</dt><dd>맞음</dd></div>
                  <div><dt>대장 층 용도</dt><dd>맞음</dd></div>
                  <div><dt>용도지역 행위제한</dt><dd>확인</dd></div>
                  <div><dt>다른 지역지구</dt><dd>맞음</dd></div>
                  <div><dt>면적 기준</dt><dd>확인</dd></div>
                </dl>
                <p className="lh-check-note">허가 판정이 아니에요. 영업신고·용도변경이 되는지는 관할 구청(건축과·위생과)에서 정해져요.</p>
              </div>
            </div>
          </div>
          <figcaption className="lh-building-caption">화면 예시 · 앱의 3D 트윈으로 그린 예시 건물입니다. 앱에서 층 색은 공공데이터를 대조한 판정이라 현장에서 확인한 것이 아닙니다(공실확정 포함). 건물주가 확인한 빈 층은 층 색과 따로 표시합니다. 창 · 외벽 · 간판 · 옥상 설비 · 나무 · 차 · 사람은 표현용이고 실측이 아닙니다.</figcaption>
        </figure>

        <div className="lh-vacancy-side">
          <ul className="lh-features">
            {FEATURES.map((feature, index) => (
              <li key={feature.title} className="lh-reveal" style={{ "--lh-reveal-delay": `${index * 60}ms` } as CSSProperties}>
                <h3>{feature.title}</h3>
                <p>{feature.body}</p>
              </li>
            ))}
          </ul>
          <a href="#/explore?track=page" className="lh-btn lh-btn-primary lh-features-cta">빈 자리 지도에서 보기 <Arrow /></a>
          <p className="lh-features-note">빈 층 추정은 공공데이터의 한 시점 자료라 현장과 다를 수 있습니다. 건물주가 확인한 빈 층은 따로 표시합니다.</p>
        </div>
      </div>
    </div>
  </section>
);
