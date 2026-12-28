/**
 * 방문자 현장 확인 단추(2026-12-27 · 보고서 추가 1).
 * 잡는 회귀: 셋 밖의 것을 실어 보내는 것 · 한 브라우저가 여러 명으로 세지는 것 · 못 남겼는데 남겼다고 말하는 것 · 갈린 답을 한쪽만 적는 것.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import VisitCheck from "./VisitCheck";
import { clearPlaceMarks, visitMarks } from "@/lib/placeMarks";
import { clearToken, saveToken } from "@/lib/session";
import { visitText } from "@/lib/visits";
import { installFetchStub, type Route } from "@/test/fetchStub";

const POST = /\/api\/v1\/visits$/;
const month = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }).slice(0, 7);
const saved: Route = { match: POST, body: { ready: true, month, floors: { 1: { empty: { n: 3, last: month } } } } };
const view = (onSaved = vi.fn()) => { render(<VisitCheck id="vfu-P1-1" districtId="seoulsup" buildingId="P1-1" floor={1} onSaved={onSaved} />); return onSaved; };
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const pressed = () => screen.getAllByRole("button").filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent);

afterEach(() => { cleanup(); clearPlaceMarks(); clearToken(); });

describe("VisitCheck — 직접 가 보셨나요?", () => {
  it("셋 중 하나만 받고, 누르면 층과 답만 보낸다 — 계정 토큰을 싣지 않고 주소에 자리를 적지 않는다", async () => {
    saveToken("t");
    const api = installFetchStub([saved]);
    const onSaved = view();
    expect(screen.getByRole("heading", { name: "1층에 직접 가 보셨나요?" })).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["비어 있었어요", "영업 중이었어요", "모르겠어요"]);
    expect(screen.getByRole("status").textContent).toBe("이름이나 사진 없이 세 가지 중 하나만 남겨요.");
    expect(document.querySelector("input, textarea")).toBeNull();
    press("비어 있었어요");
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ 1: { empty: { n: 3, last: month } } }));
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0].url).toMatch(POST);
    expect(api.calls[0].body).toEqual({ district_id: "seoulsup", building_id: "P1-1", floor: 1, seen: "empty" });
    expect(Object.keys(api.calls[0].headers).map((h) => h.toLowerCase())).not.toContain("authorization");
    expect(pressed()).toEqual(["비어 있었어요"]);
    expect(screen.getByRole("status").textContent).toContain("확정·추정 표시는 그대로 두고");
  });

  it("한 브라우저는 한 층에 한 명이다 — 같은 답은 다시 보내지 않고, 고치면 앞의 답을 함께 알려 옮겨 센다", async () => {
    visitMarks.save("vfu-P1-1", ["empty", month]);
    const api = installFetchStub([saved]);
    const onSaved = view();
    expect(pressed()).toEqual(["비어 있었어요"]);
    press("비어 있었어요");
    expect(api.calls).toHaveLength(0);
    press("영업 중이었어요");
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls.map((c) => c.body)).toEqual([{ district_id: "seoulsup", building_id: "P1-1", floor: 1, seen: "open", was: { seen: "empty", month } }]);
    expect(visitMarks.load("vfu-P1-1")).toEqual(["open", month]);
  });

  it("다른 달에 다시 가 봤으면 같은 답도 받는다 — 마지막 달이 바뀐다", async () => {
    visitMarks.save("vfu-P1-1", ["empty", "2026-01"]);
    const api = installFetchStub([saved]);
    const onSaved = view();
    press("비어 있었어요");
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(api.calls[0].body).toMatchObject({ seen: "empty", was: { seen: "empty", month: "2026-01" } });
    expect(visitMarks.load("vfu-P1-1")).toEqual(["empty", month]);
  });

  it("못 남겼으면 남겼다고 하지 않는다 — 다시 누를 수 있다", async () => {
    installFetchStub([{ match: POST, status: 503, body: { detail: "준비" } }]);
    const onSaved = view();
    press("모르겠어요");
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("남기지 못했어요. 잠시 뒤 다시 눌러 주세요."));
    expect(pressed()).toEqual([]);
    expect(visitMarks.load("vfu-P1-1")).toEqual([]);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("다음 사람에게 적는 말 — 답이 갈리면 갈린 채로 적는다", () => {
    expect(visitText({ empty: { n: 2, last: "2026-12" } })).toBe("비어 있었음 2명, 마지막 2026년 12월");
    expect(visitText({ open: { n: 1, last: "2027-01" }, empty: { n: 2, last: "2026-12" } }))
      .toBe("비어 있었음 2명, 마지막 2026년 12월 · 영업 중이었음 1명, 마지막 2027년 1월");
    expect(visitText({})).toBe("");
    expect(visitText(undefined)).toBe("");
  });
});
