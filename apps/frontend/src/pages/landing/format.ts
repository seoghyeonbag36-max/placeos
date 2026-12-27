/** 랜딩의 숫자 표기 — 참고 시안 그대로. 금액(만원) 표기는 2026-12-20 비용 계산기와 함께 뺐다 */
export const formatNumber = (value: number, fractionDigits = 0): string =>
  new Intl.NumberFormat("ko-KR", { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(value);
