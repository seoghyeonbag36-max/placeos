/** 답이 담긴 링크로 들어온 길(2026-12-27 · 추가 4) — 링크의 답을 이 브라우저의 답으로 옮기고 그 화면을 연다. 옮기면 지워질 것이 있을 때만 묻는다 */
import { useEffect, useMemo } from "react";
import type { FounderItem } from "@/lib/api";
import { countStep } from "@/lib/stepCount";
import { useFlow } from "../context";
import { useFlowData, useLoad } from "../data";
import { replace, type Route } from "../route";
import { conditionsText, fromShared, isAsReceived, isSameAsLink, readShared } from "../share";
import { hasSpaceAnswers, isBlank, type FlowState } from "../state";
import { BottomCTA, FlowScreen, LoadError, ResultView, SkeletonRows } from "../ui";
import { industryOf, useDistricts, useIndustries } from "./common";

const NONE: FounderItem[] = [];

export function Shared({ route, text }: { route: Route; text: string }) {
  const { state, update } = useFlow();
  const data = useFlowData();
  const place = route.name === "space" ? "space" : "matched";
  const answers = useMemo(() => readShared(text), [text]);
  const industries = useIndustries(), districts = useDistricts();
  const items = useLoad(answers?.target.item ? "founder-items" : null, data.founderItems);
  const list = industries.status === "ready" ? industries.data : null;
  const ds = districts.status === "ready" ? districts.data : null;
  const goods = !answers?.target.item ? NONE : items.status === "ready" ? items.data.items : null;
  const ready = !!list && !!ds && !!goods;
  const link = useMemo(() => (answers && list && ds && goods ? fromShared(answers, place, { industries: list, items: goods, districts: ds }) : null),
    [answers, list, ds, goods, place]);
  const there = !!link && isSameAsLink(state, link);
  const ask = !!link && !there && !isBlank(state) && !isAsReceived(state);
  const readable = !!link;
  useEffect(() => { if (readable) countStep("link-in"); }, [readable]);
  useEffect(() => { if (link && !there && !ask) update(() => link); }, [link, there, ask, update]);
  // 답이 옮겨진 것을 본 다음에 주소를 바꾼다 — 한꺼번에 하면 주소가 먼저 그려져 다음 화면이 「답이 없다」며 첫 질문으로 돌려보낸다
  useEffect(() => { if (there) replace(route.path); }, [there, route.path]);

  const failed = [industries, districts, items].find((r) => r.status === "error");
  if (answers && failed?.status === "error") {
    return <FlowScreen back="/home" title="링크를 열지 못했어요"><LoadError what="상권과 업종 목록" error={failed.error} onRetry={failed.retry} /></FlowScreen>;
  }
  if (!answers || (ready && !link)) {
    return (
      <FlowScreen back="/home" title="링크를 읽지 못했어요">
        <ResultView title="주소가 잘렸거나 지금은 쓰지 않는 형식이에요" body="보낸 분에게 링크를 다시 받아 보세요. 답을 직접 골라 찾아볼 수도 있어요."
          action={{ label: "직접 찾아보기", onClick: () => replace(isBlank(state) ? "/start" : "/home") }} />
      </FlowScreen>
    );
  }
  // 그 화면이 불러오는 동안의 제목과 같게 둔다 — 열리면서 제목이 바뀌지 않게
  if (!link || !ask) return <FlowScreen back="/home" wide title={place === "space" ? "자리를 불러오고 있어요" : "어느 상권부터 살펴볼까요?"}><SkeletonRows n={5} label="받은 링크를 여는 중" /></FlowScreen>;
  const told = (s: FlowState) => {
    const key = s.goal === "pivot" ? s.targetIndustryKey : s.industryKey;
    return [industryOf(key, s.customIndustry, list)?.label, s.target.itemLabel, conditionsText(s)].filter(Boolean).join(", ") || "고른 상권과 자리만 있어요";
  };
  // 「내 답 그대로 두기」 — 내 답을 그대로 받는 화면일 때만 연다. 맞춤 상권은 새 가게의 업종이 있어야 서고(없으면 첫 질문으로 튕긴다),
  // 다른 자리를 열면 내가 고른 자리와 적은 금액이 지워진다(state.setSpace)
  const keeps = place === "matched" ? state.goal === "start" && !!state.industryKey
    : state.districtId === link.districtId && (state.spaceId === route.param || !hasSpaceAnswers(state));
  return (
    <FlowScreen back="/home" title="받은 링크의 답으로 볼까요?"
      sub="이 브라우저에 이미 고른 답이 있어요. 링크의 답으로 보면 그 답과 고른 자리, 적어 둔 금액은 비워져요. 저장한 것은 남아요."
      cta={<BottomCTA stack primary={{ label: "링크의 답으로 보기", onClick: () => update(() => link) }}
        secondary={{ label: "내 답 그대로 두기", onClick: () => replace(keeps ? route.path : "/home") }} />}>
      <dl className="fl-two">
        <div><dt>링크의 답</dt><dd>{told(link)}</dd></div>
        <div><dt>지금 내 답</dt><dd>{told(state)}</dd></div>
      </dl>
    </FlowScreen>
  );
}
