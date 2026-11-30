import type { DirectDocument } from "@/lib/api";
import "./direct.css";

/**
 * 창업자가 대화에 올린 문서(입점 희망서 · 사전 안내서)를 **채운 칸만** 보인다(2026-11-30 · 화면설계서 7판).
 * 건물주 Proposal · Plan 한 건과 문의 대화가 같이 쓴다. PlaceOS 는 문서를 고치거나 권하지 않는다 — 창업자가 적은 그대로다.
 */
export default function DocumentView({ doc }: { doc: DirectDocument }) {
  return (
    <article className="ow-doc" aria-label={doc.title}>
      {doc.sections.map((s) => (
        <section key={s.title} className="ow-doc-sec">
          <h3>{s.title}</h3>
          {s.sub && <p>{s.sub}</p>}
          <dl>
            {s.rows.map((r) => <div key={r.label} style={{ display: "contents" }}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}
          </dl>
        </section>
      ))}
    </article>
  );
}
