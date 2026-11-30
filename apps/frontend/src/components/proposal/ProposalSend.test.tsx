/** Proposal 「건물주에게 바로 전할까요?」 · Plan 「건물주에게 올리기」(2026-11-30 · 화면설계서 7판 §3). 값은 합성이다. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/api";
import type { DirectInbox, DirectInquirySummary, DirectListingCard } from "@/lib/api";
import { emptyBrief, type BriefValues } from "@/lib/briefPdf";
import { clearToken, saveToken } from "@/lib/session";
import PlanUpload from "@/components/posting/PlanUpload";
import ProposalSend from "./ProposalSend";

const listing = { id: "L1", title: "합성빌딩 201호", monthly_rent_manwon: 280 } as DirectListingCard;
const complete = (): BriefValues => ({ ...emptyBrief(), building: "합성빌딩", floor: "2", deposit: "3000", rent: "250", term: "2년", year: "2027", month: "3",
  industry: "카페", party: "예비 창업자", path: "건물주와 직접 계약해요" });
const summary = (over: Partial<DirectInquirySummary>): DirectInquirySummary => ({
  id: "I1", role: "founder", kind: "question", status: "open", listing_id: "L1", listing_title: "합성빌딩 201호", confirmed_slot: null, outcome: "",
  last_message: "", updated_at: "2026-11-30T00:00:00+00:00", ...over });
const inbox = (as_founder: DirectInquirySummary[]): DirectInbox => ({ as_owner: [], as_founder, notice: "고지" });
const posted = { kind: "proposal", kind_label: "", title: "입점 희망서", sections: [], seen: false, seen_at: null, updated_at: "" } as const;

beforeEach(() => { saveToken("t"); });
afterEach(() => { cleanup(); clearToken(); vi.restoreAllMocks(); });

describe("Proposal — 건물주에게 바로 전하기", () => {
  it("건물주 확인 매물이 없으면 보낼 곳이 없다고만 말하고 보내는 단추를 두지 않는다", () => {
    render(<ProposalSend values={complete()} listing={null} />);
    expect(screen.getByText(/이 자리는 건물주가 PlaceOS 에 올린 매물이 아니에요/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "건물주에게 전하기" })).toBeNull();
  });

  it("로그인 전 · 필수 칸이 비면 단추가 잠긴다", () => {
    clearToken();
    const { rerender } = render(<ProposalSend values={complete()} listing={listing} />);
    expect((screen.getByRole("button", { name: "건물주에게 전하기" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/로그인하면 PlaceOS 안에서 바로 전할 수 있어요/)).toBeTruthy();
    saveToken("t");
    rerender(<ProposalSend values={emptyBrief()} listing={listing} />);
    expect(screen.getByText(/필수 칸이 10개 비어 있어요/)).toBeTruthy();
  });

  it("연 대화가 없으면 문의를 열고, 그 대화에 채운 칸만 올린다 — 값은 창업자가 적은 그대로", async () => {
    vi.spyOn(api, "getDirectInbox").mockResolvedValue(inbox([]));
    const create = vi.spyOn(api, "createDirectInquiry").mockResolvedValue({ id: "NEW" } as never);
    const put = vi.spyOn(api, "putDirectDocument").mockResolvedValue(posted as never);
    render(<ProposalSend values={complete()} listing={listing} />);
    fireEvent.click(screen.getByRole("button", { name: "건물주에게 전하기" }));
    expect(await screen.findByText("전했어요 — 건물주가 Proposal 탭에서 읽어요")).toBeTruthy();
    expect(create).toHaveBeenCalledWith("t", "L1", expect.objectContaining({ kind: "question" }));
    const [token, id, kind, doc] = put.mock.calls[0];
    expect([token, id, kind]).toEqual(["t", "NEW", "proposal"]);
    expect(doc.title).toBe("입점 희망서");
    expect(JSON.stringify(doc)).not.toMatch(/객단가|원가율|고정비|[■□]/);
    expect(screen.getByRole("link", { name: /문의함에서 대화 보기/ }).getAttribute("href")).toBe("#/inquiry/NEW");
    expect(screen.getByRole("button", { name: "고쳐서 다시 전하기" })).toBeTruthy();
  });

  it("이미 연 대화가 있으면 새로 열지 않고 거기에 올린다(고쳐서 다시 전하면 덮어쓴다)", async () => {
    vi.spyOn(api, "getDirectInbox").mockResolvedValue(inbox([summary({ id: "OLD" })]));
    const create = vi.spyOn(api, "createDirectInquiry");
    const put = vi.spyOn(api, "putDirectDocument").mockResolvedValue(posted as never);
    render(<ProposalSend values={complete()} listing={listing} />);
    fireEvent.click(screen.getByRole("button", { name: "건물주에게 전하기" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("t", "OLD", "proposal", expect.anything()));
    expect(create).not.toHaveBeenCalled();
  });

  it("서버가 표 없음(503)이면 준비 중이라 말하고 PDF 길로 돌려보낸다", async () => {
    vi.spyOn(api, "getDirectInbox").mockResolvedValue(inbox([summary({})]));
    vi.spyOn(api, "putDirectDocument").mockRejectedValue(new api.DirectApiError(503, null, "x"));
    render(<ProposalSend values={complete()} listing={listing} />);
    fireEvent.click(screen.getByRole("button", { name: "건물주에게 전하기" }));
    expect((await screen.findByRole("alert")).textContent).toContain("PDF 로 직접 건네 주세요");
  });
});

describe("Plan — 건물주에게 올리기", () => {
  const payload = { title: "인테리어·시설 사전 안내서", sections: [{ title: "① 자리", sub: "", rows: [{ label: "건물·주소", value: "합성빌딩" }] }] };

  it("계약했다고 표시한 대화가 없으면 올릴 곳이 없다 — 문의함에서 표시하라고 안내한다", async () => {
    vi.spyOn(api, "getDirectInbox").mockResolvedValue(inbox([summary({ outcome: "" })]));
    render(<PlanUpload payload={payload} ready />);
    expect(await screen.findByText("계약했다고 표시한 문의가 아직 없어요.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "건물주에게 올리기" })).toBeNull();
  });

  it("계약한 대화에 올린다 · 이미 올렸으면 읽음 상태를 말하고 거둘 수 있다", async () => {
    const contracted = summary({ id: "C1", outcome: "contracted", status: "closed", documents: { plan: { seen: true, updated_at: "x" } } });
    vi.spyOn(api, "getDirectInbox").mockResolvedValue(inbox([contracted]));
    const put = vi.spyOn(api, "putDirectDocument").mockResolvedValue({ ...posted, kind: "plan" } as never);
    const del = vi.spyOn(api, "withdrawDirectDocument").mockResolvedValue(undefined);
    render(<PlanUpload payload={payload} ready />);
    expect(await screen.findByText(/이미 올렸어요 · 건물주가 읽었어요/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "고쳐서 다시 올리기" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("t", "C1", "plan", payload));
    fireEvent.click(await screen.findByRole("button", { name: "올린 Plan 거두기" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("t", "C1", "plan"));
  });

  it("내용이 준비되지 않았으면 올리는 단추가 잠긴다", async () => {
    vi.spyOn(api, "getDirectInbox").mockResolvedValue(inbox([summary({ outcome: "contracted", status: "closed" })]));
    render(<PlanUpload payload={payload} ready={false} />);
    expect((await screen.findByRole("button", { name: "건물주에게 올리기" }) as HTMLButtonElement).disabled).toBe(true);
  });
});
