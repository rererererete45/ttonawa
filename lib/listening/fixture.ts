// 테스트용 글. 문장과 시각은 모두 지어낸 것이다.
import { plainOf, writeTimes, type Article, type Line } from "./rules";

/** 낱말마다 0.5초씩 말하는 줄 */
export function sampleLine(no: number, en: string, start = no * 10, ko = "지어낸 뜻"): Line {
  const words = plainOf(en).split(" ");
  return {
    line_id: `L9-01-${String(no).padStart(3, "0")}`, en, ko, start, end: start + words.length / 2,
    role: "",
    times: writeTimes(words.map((_, index) => [start + index / 2, start + index / 2 + 0.4])),
  };
}

export const sampleArticle = (...lines: string[]): Article => ({
  id: "9-01", book: 9, no: 1, section: "", unit: "", track: "9-01", questions: [], title: "The Zorp", title_ko: "조르프", terms: [],
  lines: lines.map((en, index) => sampleLine(index + 1, en)),
});
