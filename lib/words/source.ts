// 원본 암기장(data/2026_업무현황_시트.html)에서 단어만 꺼낸다 (명세서 3장).
import "server-only";
import { formatWordId, type Book, type Word } from "./rules";

export type SourceWord = Omit<Word, "memo" | "archived" | "updated_at">;

/** 명세서 3.1의 표. 책은 순서가 아니라 원본 이름으로 찾는다. */
export const SOURCE_BOOKS: readonly { book: Book; name: string; count: number }[] = [
  { book: "A", name: "Day 1~30", count: 2078 },
  { book: "B", name: "Day 1~30 (800점 완성)", count: 2033 },
  { book: "C", name: "Day 1~30 (900점 완성)", count: 954 },
];
const DAYS = 30;

/** 원본이 명세서와 다르다. 문제를 모두 담고, 단어 내용은 넣지 않는다. */
export class SourceError extends Error {
  constructor(readonly issues: readonly string[]) {
    super(`원본 단어장이 명세서와 다릅니다.\n${issues.join("\n")}`);
    this.name = "SourceError";
  }
}

/** HTML 안의 코드는 실행하지 않는다. `const DATA =` 뒤의 배열을 JSON으로만 읽는다. */
function extractData(html: string): unknown {
  const starts = [...html.matchAll(/^\s*const DATA\s*=\s*/gm)];
  if (starts.length !== 1) {
    throw new SourceError([`const DATA가 1개여야 하는데 ${starts.length}개입니다.`]);
  }
  const rest = html.slice(starts[0].index + starts[0][0].length);
  // JSON 문자열에는 줄바꿈이 그대로 들어갈 수 없어, 줄 끝의 세미콜론이 배열의 끝이다.
  const end = /;[ \t]*\r?\n/.exec(rest);
  try {
    return JSON.parse(rest.slice(0, end?.index));
  } catch {
    // 원래 오류는 단어를 담을 수 있어 버린다.
    throw new SourceError(["DATA를 JSON으로 읽을 수 없습니다."]);
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;
const isFilled = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

/** 하나라도 명세서와 다르면 오류를 낸다. 값은 원본 표기 그대로 돌려준다. */
export function readSource(html: string, books = SOURCE_BOOKS): SourceWord[] {
  const data = extractData(html);
  if (!Array.isArray(data)) throw new SourceError(["DATA가 배열이 아닙니다."]);

  const issues: string[] = [];
  const words: SourceWord[] = [];
  const seen = new Set<string>();
  if (data.length !== books.length) {
    issues.push(`책이 ${books.length}권이어야 하는데 ${data.length}권입니다.`);
  }

  for (const { book, name, count } of books) {
    const found = data.filter((each) => isRecord(each) && each.name === name);
    const days: unknown = found[0]?.days;
    if (found.length !== 1 || !Array.isArray(days)) {
      issues.push(`${book}책(${name})을 찾을 수 없습니다.`);
      continue;
    }
    if (days.length !== DAYS) {
      issues.push(`${book}책의 Day가 ${DAYS}개여야 하는데 ${days.length}개입니다.`);
    }
    let read = 0;
    days.forEach((content: unknown, index) => {
      const day = index + 1;
      const place = `${book}책 Day ${day}`;
      if (!isRecord(content) || !Array.isArray(content.w)) {
        issues.push(`${place}: 모양이 다릅니다.`);
        return;
      }
      if (!isFilled(content.t)) issues.push(`${place}: 주제가 비었습니다.`);
      content.w.forEach((row: unknown, position) => {
        read += 1;
        const [no, word, pos, meaning] = Array.isArray(row) ? row : [];
        if (!Array.isArray(row) || row.length !== 4 || !Number.isInteger(no) || no < 1) {
          issues.push(`${place}의 ${position + 1}번째 줄: 모양이 다릅니다.`);
          return;
        }
        const word_id = formatWordId({ book, day, no });
        if (seen.has(word_id)) issues.push(`${word_id}: 키가 겹칩니다.`);
        seen.add(word_id);
        const blank = Object.entries({ word, pos, meaning })
          .filter(([, value]) => !isFilled(value))
          .map(([column]) => column);
        if (blank.length > 0) issues.push(`${word_id}: 빈 값이 있습니다 (${blank.join(", ")}).`);
        words.push({ word_id, book, day, no, topic: content.t as string, word, pos, meaning });
      });
    });
    if (read !== count) {
      issues.push(`${book}책의 단어가 ${count}개여야 하는데 ${read}개입니다.`);
    }
  }
  if (issues.length > 0) throw new SourceError(issues);
  return words;
}
