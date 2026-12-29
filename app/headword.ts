import type { CSSProperties } from "react";

/** 카드에 쓰는 굵기로 잰 글자의 너비(em). 넘치지 않게 조금 넉넉히 잡는다. */
function widthOf(letter: string): number {
  if (letter.charCodeAt(0) > 0x2000) return 0.94;
  if (/[mwMW]/.test(letter)) return 0.86;
  return /[fijlrt.,' ()-]/.test(letter) ? 0.38 : 0.58;
}

/**
 * 카드에 적을 글의 너비를 CSS에 넘긴다. 카드 너비에 맞춰 짧은 단어는 크게, 긴 표현은 작게 적는다.
 * 여러 낱말이면 두 줄까지 나뉘는 것으로 본다. 한 낱말은 나누지 않는다.
 */
export function headwordStyle(text: string): CSSProperties {
  const width = (part: string) => [...part].reduce((sum, letter) => sum + widthOf(letter), 0);
  const longest = Math.max(...text.split(/\s+/).map(width));
  return { "--units": Math.max(longest, width(text) / 1.8, 1).toFixed(2) } as CSSProperties;
}
