/** 목록에서 가리킨 건물 — 지도 마커와 화면 밖 처리(3D 의 표시는 StageScene.test) */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import type { NaverMap } from "@/lib/naverTypes";
import { installNaverStub, removeNaverStub, type NaverStub } from "@/test/naverStub";
import { edgeSpot, usePointedMarker, type PointedPlace } from "./pointedPlace";

const place: PointedPlace = { id: "b1", name: "<b>보배</b>빌딩", note: "압구정로 1", lat: 37.52, lng: 127.02 };
let naver: NaverStub;
beforeEach(() => { naver = installNaverStub(); });
afterEach(removeNaverStub);

const newMap = () => new (window.naver!.maps.Map as unknown as new (el: unknown, o: unknown) => NaverMap)(null, {});
const markers = () => naver.live().filter((o) => o.kind === "Marker");
const content = () => (markers()[0].options.icon as { content: string }).content;

describe("가리킨 자리의 지도 마커", () => {
  it("가리킨 동안만 서고, 남의 글은 감싸서 적는다", () => {
    const map = newMap();
    const view = renderHook(({ p }: { p: PointedPlace | null }) => usePointedMarker(map, p), { initialProps: { p: place as PointedPlace | null } });
    expect(markers()).toHaveLength(1);
    expect(markers()[0].options.clickable).toBe(false);
    expect(content()).toContain("&lt;b&gt;보배&lt;/b&gt;빌딩");
    expect(content()).toContain("압구정로 1");
    expect(content()).not.toContain("is-off");
    view.rerender({ p: null });
    expect(markers()).toHaveLength(0);
  });

  it("지도가 없으면(3D 를 보는 중) 세우지 않는다", () => {
    renderHook(() => usePointedMarker(null, place));
    expect(markers()).toHaveLength(0);
  });

  it("edgeSpot — 안에 있거나 크기를 모르면 null, 밖이면 가장자리로 당기고 그쪽 각을 준다", () => {
    expect(edgeSpot(100, 100, 800, 600)).toBeNull();
    expect(edgeSpot(900, 300, 0, 0)).toBeNull();
    expect(edgeSpot(900, 300, 800, 600)).toEqual({ x: 776, y: 300, turn: 0 });
    expect(edgeSpot(400, 900, 800, 600)).toEqual({ x: 400, y: 510, turn: 90 });
    expect(edgeSpot(-200, 300, 800, 600)).toEqual({ x: 24, y: 300, turn: 180 });
  });
});
