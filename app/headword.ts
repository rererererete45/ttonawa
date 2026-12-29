import type { CSSProperties } from "react";

/** 카드에 쓰는 굵기로 잰 글자의 너비(em). 넘치지 않게 조금 넉넉히 잡는다. */
function widthOf(letter: string): number {
  if (letter.charCodeAt(0) > 0x2000) return 0.94;
  if (/[mwMW]/.test(letter)) return 0.86;
  return /[fijlrt.,' ()-]/.test(letter) ? 0.38 : 0.58;
}

/**
 * 카드에 적을 글의 너비를 CSS에 넘긴다. 카드 너비에 맞춰 짧은 단어는 크게, 긴 표현은 작게 적는다.
 * 여러 낱말이면 가장 고르게 두 줄로 나눴을 때 긴 줄의 너비다. 한 낱말은 나누지 않는다.
 */
export function headwordStyle(text: string): CSSProperties {
  const width = (part: string) => [...part].reduce((sum, letter) => sum + widthOf(letter), 0);
  const words = text.split(/\s+/);
  const lines = words.map((_, at) =>
    Math.max(width(words.slice(0, at).join(" ")), width(words.slice(at).join(" "))),
  );
  return { "--units": Math.max(Math.min(...lines), 1).toFixed(2) } as CSSProperties;
}
