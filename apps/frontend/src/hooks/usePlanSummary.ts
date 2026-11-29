import { useEffect, useState } from "react";
import { PLAN_SUMMARY_EVENT, loadPlanSummary, type PlanSummary } from "@/lib/planSummary";

/**
 * 메뉴 설정 요약(`lib/planSummary`) — 메뉴 설정에서 값을 고칠 때마다 따라 바뀐다(2026-11-29).
 * Plan 의 「시뮬레이션 결과」(바탕으로 한 것)와 「건물주 공유」가 같이 쓴다. 서버로 가지 않는 이 탭의 값이다.
 */
export function usePlanSummary(): PlanSummary | null {
  const [plan, setPlan] = useState(loadPlanSummary);
  useEffect(() => {
    const on = () => setPlan(loadPlanSummary());
    window.addEventListener(PLAN_SUMMARY_EVENT, on);
    return () => window.removeEventListener(PLAN_SUMMARY_EVENT, on);
  }, []);
  return plan;
}
