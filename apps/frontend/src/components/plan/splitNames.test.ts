/** 네이버 지도를 바탕과 이름 두 장으로 나누는가 — 그리고 못 나누면 보통 네이버 지도가 그대로 서는가 */
import { beforeEach, describe, expect, it } from "vitest";
import type { NaverMap, NaverMaps } from "@/lib/naverTypes";
import { GROUND_TILES, NAME_TILES, splitNames } from "./splitNames";

/** 무엇이 어느 차례로 불렸는가. `fail` 에 든 것은 그 자리에서 던진다 */
let did: string[], fail: string, type: string, pane: HTMLElement;
const step = (what: string) => { did.push(what); if (what === fail) throw new Error(what); };
class Registry {
  types = new Map<string, unknown>();
  constructor(first: Record<string, unknown> = {}) { for (const [id, t] of Object.entries(first)) this.types.set(id, t); }
  set(id: string, t: unknown) { step("유형 등록"); this.types.set(id, t); }
}
class Layer {
  constructor(public name: string, public held: Registry) { step("층 만들기"); layers.push(this); }
  on: unknown = null;
  setMap(m: unknown) { step(m ? "층 얹기" : "층 걷기"); this.on = m; }
  getPaneElement() { return pane; }
}
let layers: Layer[], map: NaverMap & { mapTypes: Registry };
const sdk = (over: Record<string, unknown> = {}) => ({ Layer, MapTypeRegistry: Registry, NaverStyleMapTypeOptions: { getNormalMap: (o: object) => o }, ...over }) as unknown as NaverMaps;
beforeEach(() => {
  did = []; fail = ""; type = "normal"; layers = []; pane = document.createElement("div");
  map = { mapTypes: new Registry(), getMapTypeId: () => type, setMapTypeId: (id: string) => { step(id === "normal" ? "보통 지도로" : "바탕만으로"); type = id; } } as never;
});

describe("splitNames", () => {
  it("이름을 뺀 바탕으로 바꾸고 이름만 따로 얹는다. 되돌리면 보통 네이버 지도다", () => {
    const undo = splitNames(map, sdk())!;
    expect(map.mapTypes.types.get(type)).toEqual({ overlayType: GROUND_TILES });
    expect([...layers[0].held.types.values()]).toEqual([{ overlayType: NAME_TILES }]);
    expect(layers[0].on).toBe(map);
    expect(pane.dataset.names).toBe("");       // 글자 둘레와 아이콘 색을 다듬는 자리
    undo();
    expect(type).toBe("normal"); expect(layers[0].on).toBeNull();
  });

  it("SDK 에 겹 타일이나 레이어가 없으면 아무것도 건드리지 않는다", () => {
    for (const gone of ["Layer", "MapTypeRegistry", "NaverStyleMapTypeOptions"]) expect(splitNames(map, sdk({ [gone]: undefined })), gone).toBeUndefined();
    expect(splitNames({ ...map, mapTypes: undefined } as never, sdk())).toBeUndefined();
    expect(did).toEqual([]);
  });

  it("어느 걸음에서 던지든 화면까지 던지지 않고 보통 지도로 되돌린다 — 이름이 두 겹이 되거나 이름 없는 지도가 남지 않는다", () => {
    for (const at of ["층 만들기", "층 얹기", "유형 등록", "바탕만으로"]) {
      did = []; layers = []; type = "normal"; fail = at;
      expect(splitNames(map, sdk()), at).toBeUndefined();
      expect(type, at).toBe("normal");
      expect(layers.every((l) => l.on === null), at).toBe(true);
    }
  });

  it("화면에서 이미 걷힌 지도는 되돌리지 않는다 — 버릴 지도의 타일을 한 벌 더 받지 않게", () => {
    const place = document.body.appendChild(document.createElement("div"));
    map.getElement = () => place;
    const undo = splitNames(map, sdk())!;
    did = [];
    place.remove(); undo();
    expect(did).toEqual([]);
    document.body.append(place); undo();
    expect(did).toEqual(["층 걷기", "보통 지도로"]);
    place.remove();
  });

  it("SDK 가 지도를 걷은 뒤에 되돌려도 던지지 않는다", () => {
    const undo = splitNames(map, sdk())!;
    fail = "층 걷기";
    expect(undo).not.toThrow();
  });
});
