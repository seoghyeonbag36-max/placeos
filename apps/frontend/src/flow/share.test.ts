/** 답이 담긴 링크의 형식 — 무엇을 담고 무엇을 안 담나, 옛 링크 · 잘린 링크를 어떻게 읽나. 화면은 founderPath.test · spotSpaces.test 가 본다 */
import { describe, expect, it } from "vitest";
import type { FounderItem, IndustryOption } from "@/lib/api";
import { district } from "@/test/fixtures";
import { parseRoute, sharedOf } from "./route";
import { changedSinceLink, conditionsText, fromShared, isAsReceived, isSameAsLink, readShared, shareMessage, shareText } from "./share";
import { emptyFlow, emptyTarget, setSpace, setSpot, type FlowState } from "./state";

const item = (key: string, industry: string, over: Partial<FounderItem> = {}): FounderItem => ({
  key, industry, label: `${key} 이름`, hint: "", stores: 10, floor_known: 5, first_floor_share: 0.5, visit: "passing", ranked: true,
  pay: { industry: key, share: null, n: 81, bands: [] }, ...over,
});
const known = {
  industries: [{ key: "cafe", label: "카페·디저트" }, { key: "bar", label: "술집" }] as IndustryOption[],
  items: [item("cafe-coffee", "cafe"), item("bar-pub", "bar", { pay: null })],
  districts: [district("seongsu", { name: "성수동 카페거리" }), district("yeonnam", { name: "연남동" })],
};
const FULL: FlowState = {
  ...emptyFlow(), goal: "start", industryKey: "cafe", districtId: "seongsu",
  target: { ages: ["20", "30"], gender: "female", open: 9, close: 21, peaks: ["11_14", "17_21"], item: "cafe-coffee", itemLabel: "cafe-coffee 이름", visit: "destination",
    pay: { min: 6500, max: 8000 }, itemOrder: "few", types: ["T1", "T10"], picks: [{ id: "seongsu", name: "성수동 카페거리" }, { id: "yeonnam", name: "연남동" }] },
  spot: { floor: "upper", road: "inner", area: "10_20", rentCap: 500, elevator: true },
};
const open = (text: string, place: "matched" | "space" = "matched") => { const a = readShared(text); return a && fromShared(a, place, known); };

describe("답이 담긴 링크", () => {
  it("고른 답을 빠짐없이 옮긴다 — 짧고, 주소에 그대로 쓸 수 있는 글자뿐이다", () => {
    const text = shareText(FULL, "seongsu");
    expect(text).toBe("1~icafe~pcafe-coffee~a20.30~gfemale~h9.21~k11_14.17_21~vdestination~w6500.8000~ofew~tT1.T10~cseongsu.yeonnam~fupper~rinner~s10_20~m500~e1~dseongsu~z");
    expect(open(text, "space")).toEqual({ ...FULL, link: text });
    expect(sharedOf(`#/matched?a=${text}`)).toBe(text);
    expect(sharedOf(`#/space/vfu-B1-1?a=${encodeURIComponent(text)}`)).toBe(text);
    expect(parseRoute(`#/space/vfu-B1-1?a=${text}`)).toMatchObject({ name: "space", param: "vfu-B1-1" });
    expect([sharedOf("#/matched"), sharedOf(`#/spaces?a=${text}`), sharedOf(`#/explore?a=${text}`)]).toEqual([null, null, null]);
    // 하나씩만 답해도 그 답만 간다
    expect(shareText({ ...emptyFlow(), goal: "start", industryKey: "bar", target: { ...emptyTarget(), open: 18, pay: { min: 9500, max: null } } })).toBe("1~ibar~h18.~w9500.~z");
    expect(open("1~icafe~pcafe-coffee~h18.~w.6500~z")!.target).toMatchObject({ open: 18, close: null, pay: { min: null, max: 6500 } });
  });

  it("직접 적은 글 · 금액 · 지금 가게의 상권은 담지 않는다", () => {
    const mine: FlowState = {
      ...FULL, goal: "move", industryKey: "other", customIndustry: "수제 향초 공방", homeDistrictId: "yeonnam", target: { ...emptyTarget(), item: "other", itemLabel: "달고나" },
      spot: emptyFlow().spot, spaceLabel: "성수빌딩 1층", costs: { ...FULL.costs, deposit: 3000, rent: 220 }, premium: { kind: "amount", manwon: 5000 },
    };
    expect(shareText(mine)).toBe("1~iother~z");
    // 받은 쪽에는 무엇을 적었는지가 아니라 적었다는 것만 보인다
    expect(open("1~iother~z")).toMatchObject({ goal: "start", industryKey: "other", customIndustry: "직접 적은 업종", target: { item: null, itemLabel: null } });
    expect(shareText({ ...FULL, goal: "pivot", targetIndustryKey: "bar" })).toContain("~ibar~");      // 바꾸기는 바꿔 볼 업종이다
  });

  it("모르는 조각과 범위 밖 값만 버리고, 다른 판이나 잘린 링크는 읽지 않는다", () => {
    expect(open("1~icafe~a20.99~qnew~h9.77~fbasement~m-3~tT5.x~cseongsu.nowhere~z")).toMatchObject({
      target: { ...emptyTarget(), ages: ["20"], open: 9, types: ["T5"], picks: [{ id: "seongsu", name: "성수동 카페거리" }] }, spot: emptyFlow().spot,
    });
    const text = shareText(FULL);
    for (const bad of ["", "2~icafe~z", text.slice(0, -1), text.slice(0, 30), "아무 말"]) expect(readShared(bad)).toBeNull();
    // 업종이나 자리의 상권을 모르면 같은 화면을 보일 수 없다
    expect([open("1~inowhere~z"), open("1~a20~z"), open("1~icafe~z", "space"), open("1~icafe~dnowhere~z", "space")]).toEqual([null, null, null, null]);
    expect(open("1~dseongsu~z", "space")).toMatchObject({ goal: null, industryKey: null, districtId: "seongsu" });
    // 다른 업종의 품목 · 견줄 자료가 없는 품목의 가격대는 뺀다
    expect(open("1~icafe~pbar-pub~w1000.2000~z")!.target).toMatchObject({ item: null, itemLabel: null, pay: null });
    expect(open("1~ibar~pbar-pub~w1000.2000~z")!.target).toMatchObject({ item: "bar-pub", pay: null });
  });

  it("받은 그대로인지, 답을 바꿨는지, 이미 그 화면인지를 가른다", () => {
    const got = open(shareText(FULL, "seongsu"), "space")!;
    expect([isAsReceived(got), changedSinceLink(got), isSameAsLink(got, got)]).toEqual([true, false, true]);
    expect(isAsReceived(setSpace(got, "vfu-B1-1", "B1 건물 1층"))).toBe(true);                 // 자리를 연 것뿐이다
    const picked = { ...got, target: { ...got.target, picks: [] } };
    expect([isAsReceived(picked), changedSinceLink(picked)]).toEqual([false, false]);        // 후보는 답이 아니지만 잃을 것은 있다
    expect(isAsReceived({ ...got, costs: { ...got.costs, rent: 220 } })).toBe(false);
    expect(changedSinceLink(setSpot(got, { rentCap: 300 }))).toBe(true);
    expect(isSameAsLink({ ...got, districtId: "yeonnam" }, got)).toBe(false);
    expect([isAsReceived(FULL), changedSinceLink(FULL)]).toEqual([false, false]);            // 링크로 받은 적이 없다
  });

  it("붙여 넣을 글에는 무엇인지와 찾은 조건, 링크가 한 줄씩 들어간다", () => {
    window.history.replaceState(null, "", "/#/matched");
    const s = setSpot({ ...FULL, target: { ...emptyTarget(), ages: ["20", "30"], open: 9, close: 21 } }, { floor: "first", road: null, area: null });
    expect(conditionsText(s)).toBe("20·30대, 오전 9시~오후 9시, 1층, 월 500만원까지");
    expect(shareMessage(["성수동1가 656-103 1층", null], s, "/space/vfu-1", "seongsu").split("\n")).toEqual([
      "성수동1가 656-103 1층", "찾은 조건: 20·30대, 오전 9시~오후 9시, 1층, 월 500만원까지", `${window.location.origin}/#/space/vfu-1?a=1~icafe~a20.30~h9.21~ffirst~m500~dseongsu~z`]);
    expect(shareMessage(["맞춤 상권"], { ...emptyFlow(), goal: "start", industryKey: "cafe" }, "/matched").split("\n")).toHaveLength(2);
  });
});
