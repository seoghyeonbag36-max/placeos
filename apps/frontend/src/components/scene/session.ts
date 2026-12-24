/**
 * 3D 그림판(WebGL) 하나를 여러 자리가 돌려 쓴다 — 무대(Platform · Page) · 희망서 무대 · 「3D 트윈으로 보기」 창(2026-12-24).
 *
 * 자리마다 그림판을 새로 만들면 도시 모형을 다시 짓느라 0.3~1초가 걸리고, 휴대폰은 그림판 수 제한에 걸려 앞의 것이 꺼진다.
 * 그래서 하나를 만들어 두고 **맨 나중에 빌린 자리**에 옮겨 단다(`engine.mount`). 창을 닫으면 그 아래 자리로 돌아간다.
 * 아무도 안 쓰면 잠시 뒤 지운다 — 탭을 오갈 때는 남아 있고, 지도로 돌아가면 메모리를 돌려준다.
 *
 * ⚠ 이 파일은 three 를 import 하지 않는다. 엔진은 처음 빌릴 때 청크로 받는다.
 */
import { sceneQuality, sceneSupport } from "@/lib/sceneSupport";
import type { Engine, EngineEvents } from "./engine";

export type { Engine } from "./engine";

export interface Borrower {
  /** 그림판을 달 자리 */
  host: HTMLElement;
  events: Omit<EngineEvents, "lost">;
  /** 방향키 · +/− 를 그림판이 직접 받는가. 층 이동에 방향키를 쓰는 자리는 끈다 */
  keys?: boolean;
  /** 그림판이 왔다(처음 · 위에 있던 창이 닫힌 뒤). 장면은 앞 자리가 두고 간 그대로다 — 자기 장면을 다시 세운다 */
  onGain(engine: Engine): void;
  /** 다른 자리가 가져갔다 */
  onLose?(): void;
  /** 못 만들었다(create) · 그리다 멈췄다(lost) */
  onFail(why: "create" | "lost"): void;
}

/** 무대 바탕색 — App.css `--stage` 와 같은 값 */
export const STAGE_COLOR = "#ccd4c9";
const GRACE_MS = 20_000;

let engine: Engine | null = null;
let making = false;
let owner: Borrower | null = null;
let idle = 0;
const stack: Borrower[] = [];

function give(): void {
  const top = stack[stack.length - 1];
  if (!engine || !top || owner === top) return;
  owner?.onLose?.();
  owner = top;
  engine.mount(top.host, { ...top.events, lost: () => fail("lost") }, top.keys ?? true);
  top.onGain(engine);
}

function drop(): void {
  window.clearTimeout(idle);
  const e = engine;
  engine = null;
  owner = null;
  e?.dispose();
}

/** 그림판을 잃었다 — 빌린 자리 모두에게 알린다. 다시 켜려면 새로 빌린다 */
function fail(why: "create" | "lost"): void {
  const all = stack.splice(0);
  drop();
  for (const b of all) b.onFail(why);
}

async function make(): Promise<void> {
  if (making) return;
  making = true;
  try {
    const { createEngine } = await import("./engine");
    const top = stack[stack.length - 1];
    if (top && !engine) engine = createEngine(top.host, { page: STAGE_COLOR, ...sceneQuality(sceneSupport()) });
  } catch (err) {
    console.warn("3D 를 만들지 못했습니다", err);
    making = false;
    fail("create");
    return;
  }
  making = false;
  give();
}

/** 그림판을 빌린다. 돌려받은 함수를 부르면 돌려준다 */
export function borrowScene(b: Borrower): () => void {
  window.clearTimeout(idle);
  stack.push(b);
  if (engine) give();
  else void make();
  return () => {
    const i = stack.indexOf(b);
    if (i >= 0) stack.splice(i, 1);
    if (owner !== b) return;
    owner = null;
    if (stack.length) give();
    else idle = window.setTimeout(() => { if (!stack.length) drop(); }, GRACE_MS);
  };
}
