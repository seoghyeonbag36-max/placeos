/** 랜딩의 숫자 표기 — 참고 시안 그대로(만원 → 「1억 2,340만원」) */
const krNumber = new Intl.NumberFormat("ko-KR");

export const formatNumber = (value: number, fractionDigits = 0): string =>
  new Intl.NumberFormat("ko-KR", { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(value);

const parts = (manwon: number) => {
  const rounded = Math.round(manwon);
  const abs = Math.abs(rounded);
  return { sign: rounded < 0 ? "−" : "", eok: Math.floor(abs / 10000), rest: abs % 10000 };
};

/** 만원 단위 금액을 「1억 2,340만원」 꼴로 */
export const formatManwon = (manwon: number): string => {
  const { sign, eok, rest } = parts(manwon);
  if (eok === 0) return `${sign}${krNumber.format(rest)}만원`;
  if (rest === 0) return `${sign}${eok}억원`;
  return `${sign}${eok}억 ${krNumber.format(rest)}만원`;
};

/** 숫자와 단위를 나눠 글자 크기를 달리 줄 때 */
export const splitManwon = (manwon: number): Array<{ value: string; unit: string }> => {
  const { sign, eok, rest } = parts(manwon);
  if (eok === 0) return [{ value: `${sign}${krNumber.format(rest)}`, unit: "만원" }];
  if (rest === 0) return [{ value: `${sign}${eok}`, unit: "억원" }];
  return [{ value: `${sign}${eok}`, unit: "억" }, { value: krNumber.format(rest), unit: "만원" }];
};

export const formatWon = (won: number): string => `${krNumber.format(Math.round(won))}원`;
