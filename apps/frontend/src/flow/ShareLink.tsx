/** 「링크 복사」 — 맞춤 상권과 자리 상세의 상단 바. 무엇이 담겼는지는 복사한 글을 그대로 보여 준다(share.ts) */
import { useState } from "react";
import { useFlow } from "./context";
import { Sheet } from "./ui";

/** 받은 링크로 연 화면의 첫 줄 — 바꿔도 되는지 먼저 말한다 */
export const ReceivedLine = () => <p className="fl-banner">받은 링크의 답으로 열었어요. 여기서 바꿔도 보낸 분의 화면은 그대로예요.</p>;

export function ShareLink({ message }: { message: () => string }) {
  const { toast } = useFlow();
  const [shown, setShown] = useState<{ text: string; copied: boolean } | null>(null);
  const copy = async () => {
    const text = message();
    try {
      await navigator.clipboard.writeText(text);
      toast("링크를 복사했어요. 고른 답만 담았어요.", { label: "내용 보기", onClick: () => setShown({ text, copied: true }) });
    } catch {
      setShown({ text, copied: false });      // 복사가 막힌 브라우저 — 손으로 복사하게 보인다
    }
  };
  return (
    <>
      <button type="button" className="fl-textbtn" onClick={() => { void copy(); }}>링크 복사</button>
      <Sheet open={shown !== null} onClose={() => setShown(null)} title={shown?.copied ? "복사한 내용" : "아래 글을 복사해 주세요"}>
        <textarea className="fl-copybox" readOnly rows={9} aria-label="복사할 내용" value={shown?.text ?? ""} onFocus={(e) => e.currentTarget.select()} />
        <p className="fl-note">받은 사람은 같은 답이 들어 있는 화면에서 시작해요. 업종과 고른 조건만 담고, 이름 · 연락처 · 적어 둔 금액 · 직접 적은 글은 담지 않아요.</p>
      </Sheet>
    </>
  );
}
