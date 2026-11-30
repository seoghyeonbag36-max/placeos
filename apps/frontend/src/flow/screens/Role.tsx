/**
 * R0 — 역할 선택(2026-11-30 · 화면설계서 7판 §1). 랜딩 「시작하기」의 도착지이고, 창업자 시작 질문(`#/start`) **앞**이다.
 *
 * 한 번 누르면 바로 넘어간다(「다음」 없음): 건물주 → `#/owner`(내 건물 · Page) · 창업자 → `#/start`(6판 그대로).
 * 로그인 없이 열린다 — 로그인은 건물주가 올릴 때 · 창업자가 저장할 때만 묻는다(기존 규칙).
 */
import { saveRole, type Role } from "@/lib/role";
import { ChoiceList, FlowScreen } from "../ui";
import { go } from "../route";

export function RoleGate() {
  const choose = (role: Role) => {
    saveRole(role);
    go(role === "owner" ? "/owner" : "/start");
  };
  return (
    <FlowScreen back={null} title="어떤 입장에서 오셨나요?" sub="입장에 맞는 화면으로 안내해 드려요. 나중에 언제든 바꿀 수 있어요.">
      <ChoiceList<Role> label="입장" value={null} onChoose={choose} options={[
        { value: "owner", title: "건물주예요", desc: "내 건물의 빈 층을 올리고, 창업자의 입점 희망서를 받아요" },
        { value: "founder", title: "창업자예요", desc: "계약하기 전에 상권 · 빈 층 · 본전까지 보고, 건물주에게 입점 희망서를 전해요" },
      ]} />
      <p className="fl-foot">로그인 없이 둘러볼 수 있어요. 건물주는 빈 층을 올릴 때, 창업자는 저장할 때만 로그인해요.</p>
    </FlowScreen>
  );
}
