/**
 * 흐름에서 답한 것으로 세운 상권 순서(2026-12-27 · docs/decision-service-report-order-2026-12-26.md 수정 6).
 * 맞춤 상권(`#/matched`)에서 본 순서를 Platform 첫 단계가 그대로 잇는다 — 그전에는 모델의 순서로 다시 세워 방금 고른 상권이 뒤로 밀렸다.
 *
 * 상권을 바꾸면 Platform 화면이 통째로 새로 그려지므로(App 의 기록 key) 지도 탐색 전체가 한 번만 받아 쥔다.
 */
import { useEffect, useMemo, useState } from "react";
import { matchDistricts, type DistrictMatch } from "@/lib/api";
import type { BusinessProfile } from "@/lib/businessProfile";
import { showsDistrictTypes } from "@/lib/siteScope";
import { emptyTarget, type FlowState, type TargetAnswers } from "./state";
import { matchBody } from "./target";

export interface AnswerOrder {
  target: TargetAnswers;
  /** 흐름의 답 그대로인가. 지도에서 업종을 바꾸면 앞 업종의 파는 것 · 가격대를 빼고 견줘서 앞 화면과 순서가 다르다 */
  same: boolean;
  /** undefined = 받는 중, null = 못 받았다 */
  match: DistrictMatch | null | undefined;
}

const UNANSWERED = JSON.stringify(matchBody(emptyTarget()));

/** 새 가게를 준비하며 답한 것이 있을 때만(서울). 그 밖에는 null — Platform 은 종전 순서로 선다 */
export function useAnswerOrder(flow: FlowState, profile: BusinessProfile | null, active: boolean): AnswerOrder | null {
  const same = profile?.industryKey === flow.industryKey;
  const target = useMemo((): TargetAnswers => (same ? flow.target : { ...flow.target, item: null, itemLabel: null, visit: null, pay: null }), [flow, same]);
  const body = JSON.stringify(matchBody(target));
  const key = showsDistrictTypes() && flow.goal === "start" && profile?.goal === "start" && body !== UNANSWERED ? body : null;
  const [got, setGot] = useState<{ key: string; match: DistrictMatch | null } | null>(null);
  const have = got?.key ?? null;
  useEffect(() => {
    if (!active || !key || key === have) return;
    let live = true;
    matchDistricts(JSON.parse(key)).then((match) => { if (live) setGot({ key, match }); }).catch(() => { if (live) setGot({ key, match: null }); });
    return () => { live = false; };
  }, [active, key, have]);
  return key ? { target, same, match: have === key ? got!.match : undefined } : null;
}
