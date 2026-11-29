import type { IndustryRec } from "./api";
import type { ProgramHandoff } from "./workspaceState";

/** 보고서는 이번 작업에서 실제 나온 결과를 보관한다. 상권 통계를 별도 조회해 채우지 않는다. */
export interface RecordPlatform {
  districtId: string; districtName: string; industry: string | null;
  archetype: string | null; archetypeRule: string | null; source: string | null;
  recommendations: IndustryRec[]; recommendationSource: string | null;
  candidates: { id: string; name: string }[];
}
export interface RecordPage {
  districtId: string; buildingId: string; name: string; address: string | null;
  status: string; capacity: number; active: number; floors: number | null;
  candidates: { id: string; name: string; note: string }[];
}
export interface RecordPageFloor {
  districtId: string; buildingId: string; label: string; area: number | null; areaSource: string | null;
  status: string; unitId: string | null;
}
/** 이 작업에서 나온 결과를 단계별로 한 벌씩 보관한다. 2026-11-22 Program 의 「가설 설정」 초안 기록(`program`)을, 2026-11-29 Program 코드를
 *  지우면서 캠페인 기록(`campaign`)도 걷었다 — 그 기록을 만들던 화면(CampaignStudio)이 없다. */
export interface WorkspaceRecords {
  platform?: RecordPlatform; page?: RecordPage; pageFloor?: RecordPageFloor;
  posting?: ProgramHandoff;
}
