import { describe, expect, it } from "vitest";
import { adjacentLevel, areaSummary, countUnits, entryText, meterText, planBarMeters, scaleBarMeters, boundsOf, ccwRing, clipToConvex, frontEdgeIndex, frontEdgeOf, wallBays, windowBand, windowSpans, frontRoad, planLayout, explodeOffset, lastClosed, layoutUnits, nudgeOrbit, nudgeTags, offsetRing, ringArea, ringDist, ringToLocal,
  roofUnitSpots, rotatePoints, solarNoon, stackFloors, startCamera, timelineScale, treeSpots, unitKey, yearOf, type Point } from "@/lib/twinGeometry";

describe("nudgeTags — 3D 개략 배치 라벨 겹침 비키기", () => {
  const tag = (l: number, t: number, w = 100, h = 20) => ({ l, t, w, h });
  const dys = (r: { dx: number; dy: number }[]) => { expect(r.every((m) => m.dx === 0)).toBe(true); return r.map((m) => m.dy); };
  it("겹치지 않으면 그대로 둔다", () => {
    expect(dys(nudgeTags([tag(0, 0), tag(0, 100), tag(200, 0)]))).toEqual([0, 0, 0]);
  });
  it("앞의 라벨이 자리를 잡고, 겹친 뒤 라벨은 덜 움직이는 쪽으로 비킨다(같으면 위)", () => {
    expect(dys(nudgeTags([tag(0, 100), tag(30, 108)]))).toEqual([0, 15]);     // 아래로 15 (위로는 31)
    expect(dys(nudgeTags([tag(0, 100), tag(30, 92)]))).toEqual([0, -15]);     // 위로 15
    expect(dys(nudgeTags([tag(0, 100), tag(0, 100)]))).toEqual([0, -23]);     // 높이 20 + 틈 3 · 같으면 위
  });
  it("가까운 자리가 막히면 다음 자리를 본다", () => {
    expect(dys(nudgeTags([tag(0, 100), tag(0, 77), tag(0, 100)]))).toEqual([0, 0, 23]);
    expect(dys(nudgeTags([tag(0, 100), tag(0, 77), tag(0, 123), tag(0, 100)]))).toEqual([0, 0, 0, -46]);
  });
  it("고정 상자(층 라벨 · 화면 도구)도 피하고, 비킬 곳이 없으면 제자리에 둔다", () => {
    expect(dys(nudgeTags([tag(0, 100)], [{ l: 0, t: 95, r: 100, b: 125 }]))).toEqual([-28]);
    expect(nudgeTags([tag(0, 100)], [{ l: -10, t: 0, r: 200, b: 300 }])).toEqual([{ dx: 0, dy: 0 }]);
  });
  it("위아래가 막힌 세로 기둥(촘촘한 층 라벨)이면 옆으로 비킨다 — 앵커가 라벨 폭 안에 남는 데까지만", () => {
    const column = [{ l: 180, t: 0, r: 280, b: 400 }];
    expect(nudgeTags([tag(0, 100, 200)], column)).toEqual([{ dx: -23, dy: 0 }]);       // 오른쪽 끝 20px 이 기둥에 걸림
    expect(nudgeTags([tag(0, 100, 200)], [{ l: 60, t: 0, r: 280, b: 400 }])).toEqual([{ dx: 0, dy: 0 }]);   // 143px — 폭 절반을 넘는다
  });
  it("위아래만 · 옆만으로 안 풀리면 옆과 위를 함께 조금 비킨다(실화면 YK타워 층 분리의 계단 라벨)", () => {
    const lease = { l: 566, t: 680, r: 718, b: 702 }, floorColumn = { l: 722, t: 600, r: 830, b: 760 };
    expect(nudgeTags([{ l: 594, t: 661, w: 130, h: 22 }], [lease, floorColumn])).toEqual([{ dx: -5, dy: -6 }]);
  });
});

describe("ringToLocal", () => {
  it("닫는 점을 떼고 동·북을 양수로 편다 — 진북이 y+ 다", () => {
    const ring: [number, number][] = [[37.5, 127], [37.5, 127.001], [37.501, 127.001], [37.501, 127], [37.5, 127]];
    const pts = ringToLocal(ring, 37.5, 127);
    expect(pts).toHaveLength(4);
    expect(pts[1][0]).toBeGreaterThan(80);        // 동쪽이 +x (위도 37.5 에서 경도 0.001 ≈ 88m)
    expect(pts[1][1]).toBeCloseTo(0);
    expect(pts[2][1]).toBeCloseTo(111.32, 1);     // 북쪽이 +y
    expect(ringArea(pts)).toBeCloseTo(88.3 * 111.3, -2);
  });
});

describe("stackFloors", () => {
  const floors = [{ lv: 3 }, { lv: 2 }, { lv: 1 }, { lv: -1 }];
  it("높이가 있으면 층고 = 높이 ÷ 층수이고 지하는 지면 아래다", () => {
    const s = stackFloors(floors, 15, 3);
    expect(s.floorH).toBe(5);
    expect(s.floors.map((f) => f.lv)).toEqual([-1, 1, 2, 3]);
    expect(s.floors[0].y0).toBeLessThan(0);
    expect(s.floors[1].y0).toBe(0);
    expect(s.floors[3].y0).toBe(10);
    expect(s.totalAbove).toBe(15);
  });
  it("높이를 모르거나 말이 안 되면(층당 2m 미만) 3.3m 추정으로 그린다", () => {
    expect(stackFloors(floors, null, 3).floorH).toBe(3.3);
    expect(stackFloors(floors, 3, 3).floorH).toBe(3.3);
  });
  it("층 분리 때 지하가 지면 위로 올라오지 않는다", () => {
    expect(explodeOffset(1, 2.6)).toBe(0);
    expect(explodeOffset(3, 2.6)).toBeCloseTo(5.2);
    expect(explodeOffset(-1, 2.6)).toBeLessThan(0);
  });
});

describe("카메라·키보드", () => {
  it("시작 카메라는 높은 건물일수록 멀다", () => {
    const low = startCamera({ w: 10, h: 10 }, 10);
    const high = startCamera({ w: 10, h: 10 }, 80);
    expect(high.dist).toBeGreaterThan(low.dist);
    expect(high.target[1]).toBeGreaterThan(low.target[1]);
  });
  const limits = { minPolar: 0.12, maxPolar: 1.5, minRadius: 12, maxRadius: 420 };
  it("키 조작은 범위를 넘지 않고, 모르는 키는 null 이다", () => {
    const o = { azimuth: 0, polar: 1.5, radius: 12 };
    expect(nudgeOrbit(o, "ArrowRight", limits)?.azimuth).toBeCloseTo(Math.PI / 12);
    expect(nudgeOrbit(o, "ArrowDown", limits)?.polar).toBe(1.5);
    expect(nudgeOrbit(o, "+", limits)?.radius).toBe(12);
    expect(nudgeOrbit(o, "x", limits)).toBeNull();
  });
  it("층 이동은 맨 위·아래에서 null 이다", () => {
    expect(adjacentLevel([3, 2, 1, -1], 1, 1)).toBe(2);
    expect(adjacentLevel([3, 2, 1, -1], 1, -1)).toBe(-1);
    expect(adjacentLevel([3, 2, 1, -1], 3, 1)).toBeNull();
    expect(adjacentLevel([3, 2, 1, -1], null, 1)).toBe(-1);
  });
});

describe("layoutUnits — 개략 칸", () => {
  const b = boundsOf([[0, 0], [20, 0], [20, 10], [0, 10]]);
  const sum = (cells: { w: number; h: number }[]) => cells.reduce((s, c) => s + c.w * c.h, 0);
  it("호실 면적에 비례하고 bbox 를 넘지 않는다", () => {
    const { cells } = layoutUnits(b, [{ ho: "101", area_m2: 50 }, { ho: "102", area_m2: 100 }, { ho: "103", area_m2: 50 }], 200);
    expect(cells.filter((c) => c.kind === "unit")).toHaveLength(3);
    expect(sum(cells)).toBeCloseTo(200);
    const [a, c] = [cells.find((x) => x.ho === "101")!, cells.find((x) => x.ho === "102")!];
    expect((c.w * c.h) / (a.w * a.h)).toBeCloseTo(2);
    for (const x of cells) {
      expect(x.x + x.w).toBeLessThanOrEqual(20 + 1e-6);
      expect(x.y + x.h).toBeLessThanOrEqual(10 + 1e-6);
    }
  });
  it("호실 합이 층 면적보다 작으면 공용·기타 칸이 남는다 — 지어내지 않고 비워 둔다", () => {
    const { cells } = layoutUnits(b, [{ ho: "101", area_m2: 50 }], 200);
    expect(cells[cells.length - 1].kind).toBe("rest");
    expect(cells[cells.length - 1].area).toBe(150);
    expect(sum(cells)).toBeCloseTo(200);
  });
  it("호실 합이 층 면적보다 커도 넘치지 않고, 면적 없는 호실은 빠진 수로 알린다", () => {
    const { cells, omitted } = layoutUnits(b, [{ ho: "101", area_m2: 500 }, { ho: "102", area_m2: null }], 200);
    expect(omitted).toBe(1);
    expect(cells).toHaveLength(1);
    expect(sum(cells)).toBeCloseTo(200);
  });
  it("호실이 없으면 칸이 없다", () => {
    expect(layoutUnits(b, [], 200).cells).toEqual([]);
  });
});

describe("지번 이력", () => {
  const items = [
    { start: "20180301", end: "20200301", industry: "카페", name: "가" },
    { start: "2021-01-01", end: "2023-06-30", industry: "음식", name: "나" },
    { start: "20240101", end: null, industry: "주점", name: "다" },
    { start: null, end: null, industry: null, name: "라" },
  ];
  it("두 날짜 형식을 다 읽는다", () => {
    expect(yearOf("20180301")).toBeCloseTo(2018 + 2 / 12);
    expect(yearOf("2021-01-01")).toBe(2021);
    expect(yearOf("미상")).toBeNull();
  });
  it("공통 눈금 안에 놓고, 영업 중은 지금까지, 시작 모름은 막대가 없다", () => {
    const s = timelineScale(items, 2026);
    expect(s.min).toBe(2018);
    expect(s.rows[0].left).toBeCloseTo(2 / 12 / 8);
    expect(s.rows[2].open).toBe(true);
    expect(s.rows[2].left! + s.rows[2].width!).toBeCloseTo(1);
    expect(s.rows[3].left).toBeNull();
  });
  it("직전 업종 근거는 끝 날짜가 가장 늦은 폐업 업소다", () => {
    expect(lastClosed(items)?.name).toBe("나");
    expect(lastClosed([items[2]])).toBeNull();
  });
});

describe("planLayout — 건물 긴 변을 따라 놓고 외곽선 안으로 자른 개략 칸", () => {
  // 30° 돌아간 20 × 10m 직사각형
  const a = Math.PI / 6, c = Math.cos(a), s = Math.sin(a);
  const rot = ([x, y]: [number, number]): [number, number] => [x * c - y * s, x * s + y * c];
  const rect = ([[-10, -5], [10, -5], [10, 5], [-10, 5]] as [number, number][]).map(rot);

  it("칸 넓이는 전용면적 비례이고 합은 외곽선 넓이를 넘지 않는다", () => {
    const { pieces, angle } = planLayout(rect, [{ ho: "101", area_m2: 50 }, { ho: "102", area_m2: 100 }], 200);
    expect(angle).toBeCloseTo(a, 6);
    // 한 호실이 앞줄·뒷줄에 걸치면 두 조각이다(2026-11-08 시안 형식) — 호마다 넓이를 합쳐 비교한다
    const byHo = new Map<string, number>();
    pieces.filter((p) => p.kind === "unit").forEach((p) => byHo.set(p.ho ?? "", (byHo.get(p.ho ?? "") ?? 0) + ringArea(p.poly)));
    expect([...byHo.keys()].sort()).toEqual(["101", "102"]);
    expect(byHo.get("102")! / byHo.get("101")!).toBeCloseTo(2, 1);
    expect(pieces.reduce((t, p) => t + ringArea(p.poly), 0)).toBeLessThanOrEqual(200 + 1e-6);
  });

  it("호실이 없으면 칸이 없다", () => {
    expect(planLayout(rect, [], 200).pieces).toEqual([]);
  });

  it("층 면적을 모르면 외곽선 넓이 기준 — 작은 호실이 층 전체를 덮지 않고 나머지는 공용·기타다", () => {
    const { pieces } = planLayout(rect, [{ ho: "801", area_m2: 10 }, { ho: "802", area_m2: 10 }], null);
    const unitArea = pieces.filter((p) => p.kind === "unit").reduce((t, p) => t + ringArea(p.poly), 0);
    expect(unitArea).toBeCloseTo(20, 0);
    expect(pieces.some((p) => p.kind === "rest")).toBe(true);
  });

  it("볼록 사각형으로 자르면 겹친 부분만 남는다", () => {
    const sq: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4]];
    expect(ringArea(clipToConvex(sq, [[2, -1], [6, -1], [6, 6], [2, 6]]))).toBeCloseTo(8, 6);
  });
});

describe("frontRoad — 주소 도로 쪽", () => {
  const sq: [number, number][] = [[-5, -5], [5, -5], [5, 5], [-5, 5]];
  const lat0 = 37.5, lng0 = 127;
  const south = 20 / 111320;   // 건물 남쪽 20m 동서 도로
  const roads = [{ n: "테스트로", line: [[lat0 - south, lng0 - 0.001], [lat0 - south, lng0 + 0.001]] as [number, number][] }];
  it("주소 도로가 남쪽이면 남쪽 외곽선 끝을 가리킨다", () => {
    const f = frontRoad(sq, roads, "테스트로", lat0, lng0)!;
    expect(f.dir[1]).toBeCloseTo(-1, 3);
    expect(f.edge[1]).toBeCloseTo(-5, 3);
  });
  it("주소 도로를 못 찾으면 null — 지어내지 않는다", () => {
    expect(frontRoad(sq, roads, "다른길", lat0, lng0)).toBeNull();
    expect(frontRoad(sq, undefined, "테스트로", lat0, lng0)).toBeNull();
  });
});

describe("windowSpans — 창 규칙(표현용)", () => {
  it("벽마다 온 칸으로 나누고 칸마다 가운데 유리 하나 — 짧은 벽은 창이 없다", () => {
    expect(wallBays(1.2)).toBe(0);
    expect(wallBays(9)).toBe(3);
    const box: [number, number][] = [[0, 0], [9, 0], [9, 1.2], [0, 1.2]];
    const ws = windowSpans(box);
    expect(ws).toHaveLength(6);                       // 긴 벽 두 개 × 3칸, 짧은 벽 1.2m 는 0
    const first = ws.filter((w) => w.edge === 0)[0];
    expect(first.a[0]).toBeCloseTo(3 * 5 / 64, 6);    // 칸 폭 3m 의 5/64 에서 유리 시작
    expect(first.b[0]).toBeCloseTo(3 * 59 / 64, 6);
  });
  it("변 방향을 뒤집어도 같은 자리다(칸이 벽 양 끝에 꼭 맞는다)", () => {
    const sq: [number, number][] = [[0, 0], [10, 0], [10, 7], [0, 7]];
    const key = (ws: ReturnType<typeof windowSpans>) => ws.map((w) => [Math.min(w.a[0], w.b[0]), Math.min(w.a[1], w.b[1])].map((v) => v.toFixed(3)).join(",")).sort();
    expect(key(windowSpans([...sq].reverse()))).toEqual(key(windowSpans(sq)));
  });
});

describe("areaSummary — 전용 · 공용 · 계약 · 전용률", () => {
  it("공용이 있는 호실만 계약·전용률에 넣는다", () => {
    const a = areaSummary([{ area_m2: 60, pub_m2: 40 }, { area_m2: 30, pub_m2: null }]);
    expect(a).toEqual({ n: 2, excl: 90, nPub: 1, pub: 40, contract: 100, ratio: 60 });
  });
  it("공용을 모르면 계약·전용률은 null — 0 으로 지어내지 않는다", () => {
    const a = areaSummary([{ area_m2: 50 }]);
    expect(a.contract).toBeNull();
    expect(a.ratio).toBeNull();
    expect(areaSummary(null).n).toBe(0);
  });
});

describe("planLayout — 참고 시안 형식(공용 블록 · 복도 · 임대 공간 · 전면)", () => {
  const box: [number, number][] = [[-10, -5], [10, -5], [10, 5], [-10, 5]];   // 20 × 10m = 200㎡
  const sum = (ps: ReturnType<typeof planLayout>["pieces"], kind: string) => ps.filter((p) => p.kind === kind).reduce((t, p) => t + ringArea(p.poly), 0);

  it("일반건축물(전용 추정) — 임대 공간 + 공용 = 층 바닥, 공용 넓이 = 바닥 − 전용", () => {
    const { pieces, areas } = planLayout(box, [], 200, { exclEst: 160 });
    expect(areas).toMatchObject({ floor: 200, excl: 160, exclEstimated: true, common: 40 });
    expect(sum(pieces, "lease")).toBeCloseTo(160, 0);
    expect(sum(pieces, "common")).toBeCloseTo(40, 0);
  });

  it("호실 4개 이상이면 복도(공용)를 두고, 공용 합은 바닥 − 전유 합이다", () => {
    const units = ["101", "102", "103", "104"].map((ho) => ({ ho, area_m2: 35 }));
    const { pieces, areas } = planLayout(box, units, 200);
    expect(areas).toMatchObject({ excl: 140, common: 60, exclEstimated: false });
    const commons = pieces.filter((p) => p.kind === "common");
    expect(commons.length).toBe(2);                                   // 공용 블록 + 복도
    expect(sum(pieces, "common")).toBeCloseTo(60, 0);
    expect(sum(pieces, "unit")).toBeCloseTo(140, 0);
  });

  it("주소 도로가 남쪽이면 앞줄(임대 공간)이 남쪽 변에 붙고, 전면 변은 남쪽 변이다", () => {
    const { pieces, frontEdge } = planLayout(box, [], 200, { exclEst: 160, front: [0, -1] });
    const lease = pieces.filter((p) => p.kind === "lease");
    expect(Math.min(...lease.flatMap((p) => p.poly.map((q) => q[1])))).toBeCloseTo(-5, 3);
    const common = pieces.find((p) => p.kind === "common")!;
    expect(Math.max(...common.poly.map((q) => q[1]))).toBeCloseTo(5, 3);   // 공용은 뒤(북)쪽
    expect(frontEdge && frontEdge.every((q) => Math.abs(q[1] + 5) < 1e-6)).toBe(true);
  });

  it("전면 변 — 바깥 법선이 도로 쪽인 가장 긴 변", () => {
    expect(frontEdgeOf(box, [1, 0])!.every((q) => Math.abs(q[0] - 10) < 1e-6)).toBe(true);
  });

  it("전유부도 전용 추정도 없으면 칸이 없다(지어내지 않는다)", () => {
    expect(planLayout(box, [], 200).pieces).toEqual([]);
  });
});

describe("planLayout — 계단 · 승강기(2026-11-09)", () => {
  const box: [number, number][] = [[-10, -5], [10, -5], [10, 5], [-10, 5]];   // 200㎡
  it("승강기 대수만큼 칸 · 대장 계단실 넓이가 있으면 그 넓이로, 공용 합은 그대로", () => {
    const { pieces, areas } = planLayout(box, [], 200, { exclEst: 140, elevators: 2, stairM2: 14, multiStory: true });
    expect(pieces.filter((p) => p.kind === "ev")).toHaveLength(2);
    expect(areas.elevators).toBe(2);
    expect(areas.stair).toEqual({ m2: 14, measured: true });
    const stair = pieces.filter((p) => p.kind === "stair").reduce((t, p) => t + ringArea(p.poly), 0);
    expect(stair).toBeCloseTo(14, 0);
    const common = pieces.filter((p) => ["common", "stair", "ev"].includes(p.kind)).reduce((t, p) => t + ringArea(p.poly), 0);
    expect(common).toBeCloseTo(60, 0);                                  // 공용 = 바닥 200 − 전용 140
  });
  it("승강기 대수를 모르면 승강기 칸이 없고, 단층이면 계단도 없다", () => {
    expect(planLayout(box, [], 200, { exclEst: 140, multiStory: true }).pieces.some((p) => p.kind === "ev")).toBe(false);
    const one = planLayout(box, [], 200, { exclEst: 140, elevators: 0, multiStory: false });
    expect(one.pieces.some((p) => p.kind === "stair")).toBe(false);
    expect(one.areas.stair).toBeNull();
  });
});

describe("offsetRing", () => {
  it("바깥으로 민다 — 정사각형은 변마다 d 만큼, 도는 방향과 무관하다", () => {
    const sq: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const out = offsetRing(sq, 1);
    expect(out[0][0]).toBeCloseTo(-1); expect(out[0][1]).toBeCloseTo(-1);
    expect(out[2][0]).toBeCloseTo(11); expect(out[2][1]).toBeCloseTo(11);
    expect(ringArea(out)).toBeCloseTo(144);
    const cw = offsetRing([...sq].reverse(), 1);           // 시계 방향 외곽선도 바깥으로
    expect(ringArea(cw)).toBeCloseTo(144);
    expect(cw[0][0]).toBeCloseTo(-1); expect(cw[0][1]).toBeCloseTo(11);   // 순서는 원래대로(첫 점 = (0,10))
    expect(ringArea(offsetRing(sq, -1))).toBeCloseTo(64);  // 음수는 안으로
  });
  it("오목한 ㄱ자도 변과 평행하게 민다(무게중심 확대가 아니다)", () => {
    const L: [number, number][] = [[0, 0], [10, 0], [10, 4], [4, 4], [4, 10], [0, 10]];
    const out = offsetRing(L, 0.5);
    expect(out[3][0]).toBeCloseTo(4.5); expect(out[3][1]).toBeCloseTo(4.5);   // 안쪽 모서리도 0.5m 씩
    expect(ringArea(out)).toBeGreaterThan(ringArea(L));
  });
});

describe("solarNoon", () => {
  it("서울 위도 — 동지 약 29°, 춘분 약 52°, 하지 약 76°, 언제나 남쪽(계산값)", () => {
    const lat = 37.5;
    const winter = solarNoon(lat, new Date(2026, 11, 21));
    const spring = solarNoon(lat, new Date(2026, 2, 21));
    const summer = solarNoon(lat, new Date(2026, 5, 21));
    expect(winter.elevation).toBeGreaterThan(28); expect(winter.elevation).toBeLessThan(30);
    expect(spring.elevation).toBeGreaterThan(51); expect(spring.elevation).toBeLessThan(53.5);
    expect(summer.elevation).toBeGreaterThan(75); expect(summer.elevation).toBeLessThan(77);
    for (const s of [winter, spring, summer]) expect(s.azimuth).toBe(180);
  });
});

describe("외장 디테일 자리(2026-12-04 시안 반영 · 표현용)", () => {
  const rect = (w: number, h: number): Point[] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  it("ccwRing — 시계 방향이면 뒤집고 닫는 점을 뗀다", () => {
    const cw: Point[] = [[0, 0], [0, 10], [10, 10], [10, 0], [0, 0]];
    const r = ccwRing(cw);
    expect(r).toHaveLength(4);
    expect(ringArea(r)).toBeCloseTo(100);
    const s = r.reduce((t, p, i) => { const q = r[(i + 1) % r.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0);
    expect(s).toBeGreaterThan(0);
  });
  it("frontEdgeIndex — 도로 쪽(남)을 마주 보는 변, 도로를 모르면 가장 긴 변", () => {
    const r = rect(20, 10);
    expect(frontEdgeIndex(r, [0, -1])).toBe(0);
    expect(frontEdgeIndex(r, [1, 0])).toBe(1);
    expect(frontEdgeIndex(r, null)).toBe(0);
  });
  it("windowBand — 창대 1.2m, 위는 층고 절반쯤 · 천장 밑 0.45m", () => {
    expect(windowBand(3.3)[0]).toBe(1.2); expect(windowBand(3.3)[1]).toBeCloseTo(2.85);
    expect(windowBand(4.265)[1]).toBeCloseTo(3.3325);
    const low = windowBand(2.0);
    expect(low[1] - low[0]).toBeGreaterThanOrEqual(0.3);
  });
  it("ringDist — 안은 음수, 밖은 양수", () => {
    expect(ringDist(rect(10, 10), [0, 0])).toBeCloseTo(-5);
    expect(ringDist(rect(10, 10), [8, 0])).toBeCloseTo(3);
  });
  it("treeSpots — 주소 도로 양쪽 보도 7.5m 간격, 대상 건물 앞 · 건물 · 다른 길 차도 위는 비운다", () => {
    const bld = rect(10, 10);
    const road = { n: "가로수길", w: 16, sw: 3, line: [[-60, -14.3], [60, -14.3]] as Point[] };
    const front: [Point, Point] = [[-5, -5], [5, -5]];
    const spots = treeSpots([road], "가로수길", front, [bld]);
    expect(spots.length).toBeGreaterThan(20);
    for (const [x, y] of spots) {
      expect([-8.3, -20.3].some((v) => Math.abs(y - v) < 1e-6)).toBe(true);    // 차도 끝(8−3=5m)에서 1m 안쪽 보도
      if (Math.abs(y + 8.3) < 1e-6) expect(Math.abs(x)).toBeGreaterThan(5.6);     // 전면 앞 6.5m 는 비움
    }
    expect(spots.filter(([, y]) => Math.abs(y + 20.3) < 1e-6)).toHaveLength(16);
    // 주변 건물 안 · 가로지르는 다른 길 차도 위는 뺀다
    const nb: Point[] = [[20, -30], [40, -30], [40, -18], [20, -18]];
    const side = { n: "옆길", w: 8, sw: 1.2, line: [[-30, -60], [-30, 30]] as Point[] };
    const fewer = treeSpots([road, side], "가로수길", front, [bld, nb]);
    expect(fewer.some(([x, y]) => x > 19 && x < 41 && y < -17)).toBe(false);
    expect(fewer.some(([x]) => Math.abs(x + 30) < 3.1)).toBe(false);
    expect(treeSpots([road], "다른길", front, [bld])).toEqual([]);
    expect(treeSpots([{ ...road, sw: 0 }], "가로수길", front, [bld])).toEqual([]);
  });
  it("roofUnitSpots — 뒤쪽 파라펫 안, 코어 옆부터 1.75m 간격 최대 3대", () => {
    const r = rect(20, 12);
    const core: Point[] = [[-10, 1], [-5, 1], [-5, 6], [-10, 6]];
    const spots = roofUnitSpots(r, { angle: 0, frontTop: false, core });
    expect(spots).toHaveLength(3);
    expect(spots[0][0]).toBeCloseTo(-3.7); expect(spots[0][1]).toBeCloseTo(4.7);
    expect(spots[2][0]).toBeCloseTo(-0.2);
    expect(roofUnitSpots(r, { angle: 0, frontTop: true, core: null })[0][1]).toBeCloseTo(-4.7);   // 전면이 위면 뒤는 아래
    expect(roofUnitSpots(rect(3, 2), { angle: 0, frontTop: false, core: null })).toEqual([]);    // 좁은 옥상은 놓지 않는다
  });
  it("planLayout — 1층은 전면 가운데 주 출입구, 위층은 공용 블록 앞 출입문 · 코어 다각형(개략)", () => {
    const r = rect(20, 10);
    const g = planLayout(r, [], 200, { front: [0, -1], exclEst: 150, elevators: 1, multiStory: true, ground: true });
    expect(g.entries).toHaveLength(1);
    expect(g.entries[0].kind).toBe("main");
    expect(g.entries[0].at[0]).toBeCloseTo(0); expect(g.entries[0].at[1]).toBeCloseTo(-5);
    expect(g.entries[0].dir[1]).toBeCloseTo(1);
    expect(g.entries[0].width).toBeCloseTo(1.8);
    expect(g.core).not.toBeNull();
    const up = planLayout(r, [], 200, { front: [0, -1], exclEst: 150, elevators: 1, multiStory: true });
    expect(up.entries.map((e) => e.kind)).toEqual(["unit"]);
    expect(up.entries[0].dir[1]).toBeCloseTo(-1);   // 공용 홀에서 앞(도로 쪽) 임대 공간으로
    expect(up.frontTop).toBe(false);
    // 도로를 모르면 1층 주 출입구를 지어내지 않는다
    expect(planLayout(r, [], 200, { exclEst: 150, multiStory: true, ground: true }).entries).toEqual([]);
  });
  it("rotatePoints — 반시계 회전", () => {
    const [p] = rotatePoints([[1, 0]], Math.PI / 2);
    expect(p[0]).toBeCloseTo(0); expect(p[1]).toBeCloseTo(1);
  });
});

describe("entryText — 진입 안내(개략)", () => {
  it("1층은 전면 도로, 위층은 계단(·승강기) 홀, 지하는 1층에서 계단", () => {
    expect(entryText(1, "가로수길", 1)).toBe("전면 가로수길에서 바로 진입");
    expect(entryText(1, null, 0)).toBe("도로 쪽 출입구에서 바로 진입");
    expect(entryText(4, "가로수길", 1)).toBe("계단·승강기 홀에서 출입문으로 진입");
    expect(entryText(2, null, 0)).toBe("계단 홀에서 출입문으로 진입");
    expect(entryText(-1, "가로수길", 2)).toBe("1층 출입구에서 계단으로 내려와 진입");
  });
});

describe("축척 막대 — 외곽선이 아주 작아도 화면을 넘지 않는다", () => {
  it("scaleBarMeters — maxPx 안에 드는 가장 긴 1·2·5 길이", () => {
    expect(scaleBarMeters(10, 120)).toBe(10);      // 10m = 100px
    expect(scaleBarMeters(45, 120)).toBe(2);       // 2m = 90px
    expect(scaleBarMeters(270, 120)).toBe(0.2);    // 크게 확대 — 예전엔 1m(270px)
    expect(scaleBarMeters(2250, 120)).toBe(0.05);  // 0.3m 외곽선(자료 오류)
    expect(scaleBarMeters(1e6, 120)).toBeNull();   // 아무것도 안 들면 그리지 않는다
    expect(scaleBarMeters(0, 120)).toBeNull();
    expect(scaleBarMeters(Number.NaN, 120)).toBeNull();
  });
  it("planBarMeters — 그림의 1/6 이상, 보통 건물은 예전과 같다", () => {
    expect(planBarMeters(12)).toBe(2);
    expect(planBarMeters(40)).toBe(10);
    expect(planBarMeters(0.5)).toBe(0.1);
  });
  it("meterText", () => {
    expect(meterText(2)).toBe("2m");
    expect(meterText(0.5)).toBe("50cm");
    expect(meterText(0.05)).toBe("5cm");
  });
});

describe("호실 수 — 배치 조각이 아니라 호실을 센다", () => {
  it("한 호실이 두 줄에 걸쳐 조각이 둘이어도 호실 8개는 8개(평면 머리글이 「호실 9개」로 나오던 것 · 운영 지하주차장 1층)", () => {
    const ring: Point[] = [[0, 0], [12, 0], [12, 30], [0, 30]];
    const units = Array.from({ length: 8 }, (_, i) => ({ ho: `${101 + i}`, area_m2: i === 7 ? 41 : 40.7 }));
    const { pieces } = planLayout(ring, units, 360, { front: [0, -1], elevators: 1, stairM2: 12, ground: true });
    expect(pieces.filter((p) => p.kind === "unit").length).toBe(9);   // 이 모양에서는 한 호실이 두 조각
    expect(countUnits(pieces)).toBe(8);
  });

  it("호 · 넓이가 같으면 같은 호실 · 공용 · 계단 · 승강기 조각은 세지 않는다", () => {
    const pc = (kind: "unit" | "common" | "stair" | "ev", ho: string | null, area: number) => ({ kind, ho, area });
    expect(countUnits([pc("unit", "108", 41), pc("unit", "108", 41), pc("unit", "101", 40.7),
      pc("common", null, 260), pc("stair", null, 12), pc("ev", null, 3)])).toBe(2);
    expect(countUnits([])).toBe(0);
    expect(unitKey({ ho: "108", area: 41 })).toBe(unitKey({ ho: "108", area: 41 }));
    expect(unitKey({ ho: "108", area: 41 })).not.toBe(unitKey({ ho: "107", area: 41 }));
  });
});
