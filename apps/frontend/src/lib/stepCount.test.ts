/** 단계 세기 이름표 — 적힌 이름은 모두 어느 화면에선가 세어진다. 안 세는 이름이 남으면 관리자 표에 늘 0인 줄이 생겨 「아무도 안 했다」로 읽힌다. */
import { describe, expect, it } from "vitest";
import { parseRoute } from "@/flow/route";
import { STEP_LABEL } from "@/lib/stepCount";

const read = import.meta.glob<string>("../**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
const code = Object.entries(read).filter(([path]) => !path.includes(".test.")).map(([, text]) => text).join("\n");
/** 화면 이름에서 만들어지는 이름(StepFlow 의 `트랙-단계` · FlowApp 의 `q-화면`) — 나머지는 이름을 그대로 적어 센다 */
const made = Object.keys(STEP_LABEL).filter((name) => !code.includes(`countStep("${name}")`));

describe("단계 세기 이름", () => {
  it("지도 탐색 세 화면의 단계가 빠짐없이 순서대로 있다", () => {
    const steps = ([track, file]: [string, string]) => [...read[`../pages/${file}.tsx`].matchAll(/\{ id: "([a-z]+)", body: /g)].map((m) => `${track}-${m[1]}`);
    expect(made.filter((name) => !name.startsWith("q-")))
      .toEqual(([["platform", "PlatformConsole"], ["page", "MapShell"], ["proposal", "ProposalConsole"]] as [string, string][]).flatMap(steps));
  });

  it("질문 화면 여덟 개는 실제 주소의 이름이다", () => {
    const names = made.filter((name) => name.startsWith("q-")).map((name) => name.slice(2));
    expect(names).toHaveLength(8);
    expect(names.map((name) => parseRoute(`#/${name}`)?.name)).toEqual(names);
  });
});
