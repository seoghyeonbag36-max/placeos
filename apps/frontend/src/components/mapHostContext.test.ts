import { expect, it } from "vitest";
import { typesText } from "./mapHostContext";

it("글자를 치는 칸만 휴대폰 시트를 다 올린다 — 고르기 · 체크 · 단추는 그대로 둔다", () => {
  const el = (html: string) => { const box = document.createElement("div"); box.innerHTML = html; return box.firstElementChild!; };
  for (const html of ["<input>", '<input type="search">', '<input type="number">', "<textarea></textarea>"]) expect(typesText(el(html)), html).toBe(true);
  for (const html of ['<input type="radio">', '<input type="checkbox">', '<input type="range">', "<select></select>", "<button></button>"]) expect(typesText(el(html)), html).toBe(false);
});
