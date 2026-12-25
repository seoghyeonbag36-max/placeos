/** 지도가 준비된 때(`init`)를 기다리는가 — 그전에 레이어를 건드리면 SDK 가 던지고, 다음에 지도를 옮기는 코드까지 던져 화면이 빈다(2026-12-25) */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { onInit, watchInit } from "./mapInit";
import type { NaverMap, NaverMaps } from "./naverTypes";

let naver: NaverStub, maps: NaverMaps;
const newMap = () => new (maps.Map as unknown as new () => NaverMap)();
beforeEach(() => { naver = installNaverStub(); maps = window.naver!.maps as NaverMaps; });
afterEach(removeNaverStub);

describe("onInit", () => {
  it("준비되기 전이면 신호가 올 때까지 기다린다", () => {
    const map = newMap(), run = vi.fn();
    watchInit(map, maps); onInit(map, maps, run);
    expect(run).not.toHaveBeenCalled();
    naver.emit(map, "init");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("이미 준비된 지도면 바로 부른다 — 지나간 신호는 다시 오지 않는다. 지도마다 따로 센다", () => {
    const map = newMap(), other = newMap(), run = vi.fn(), late = vi.fn();
    watchInit(map, maps); watchInit(other, maps);
    naver.emit(map, "init");
    onInit(map, maps, run); onInit(other, maps, late);
    expect(run).toHaveBeenCalledTimes(1);
    expect(late).not.toHaveBeenCalled();
  });

  it("그만두면 부르지 않고 리스너도 남기지 않는다", () => {
    const map = newMap(), run = vi.fn();
    onInit(map, maps, run)(); watchInit(map, maps)();
    naver.emit(map, "init");
    expect(run).not.toHaveBeenCalled();
    expect(naver.liveListeners()).toHaveLength(0);
  });
});
