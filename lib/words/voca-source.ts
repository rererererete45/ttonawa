// 비밀과외 VOCA(data/비밀과외_VOCA_DAY01-30.xlsx)를 E책의 단어로 읽는다 (명세서 3.3).
import "server-only";
import { formatWordId } from "./rules";
import { SourceError, type SourceWord } from "./source";
import { readSheet, XlsxError } from "./xlsx";

export const VOCA_FILE = "비밀과외_VOCA_DAY01-30.xlsx";
const BOOK = "E";
const DAYS = 30;

/** Day마다 단어 25개를 먼저, Collocation 5개를 그 뒤의 번호로 둔다. */
const PARTS = [
  { sheet: "기출보카_750", perDay: 25, word: "단어", pos: "품사" },
  { sheet: "기출_Collocation_150", perDay: 5, word: "Collocation", pos: null },
] as const;

/** 교재의 줄임말을 단어장의 품사로 바꾼다. */
const POS: Record<string, string> = {
  "명": "명사", "동": "동사", "형": "형용사", "부": "부사", "전": "전치사", "접": "접속사", phr: "숙어",
};
const PHRASE = "숙어";

/** 품사가 여럿이면 줄을 나눠 적었다. 모르는 품사가 있으면 null */
function toPos(text: string): string | null {
  const parts = text.split("\n").map((each) => POS[each.trim().replace(/\.$/, "")]);
  return parts.every(Boolean) ? [...new Set(parts)].join(", ") : null;
}

/** 품사별로 나눈 줄은 쌍반점으로, ` / `로 나눈 뜻은 쉼표로 적는다. 단어장의 표기와 같다. */
const toMeaning = (text: string): string =>
  text.split("\n").map((line) => line.trim().replace(/\s+\/\s+/g, ", ")).filter(Boolean).join("; ");

const tidy = (text: string | undefined) => (text ?? "").normalize("NFC").trim();

/** 하나라도 약속한 모양과 다르면 오류를 낸다. 문제를 모두 담고, 단어 내용은 넣지 않는다. */
export function readVoca(file: Buffer): SourceWord[] {
  const issues: string[] = [];
  const words: SourceWord[] = [];
  let before = 0;
  for (const { sheet, perDay, word: wordTitle, pos: posTitle } of PARTS) {
    let rows: string[][];
    try {
      rows = readSheet(file, sheet);
    } catch (error) {
      if (!(error instanceof XlsxError)) throw error;
      throw new SourceError([error.message]);
    }
    const [header = [], ...body] = rows.map((row) => row.map(tidy));
    const titles = ["Day", "번호", wordTitle, "뜻", ...(posTitle ? [posTitle] : [])];
    const missing = titles.filter((title) => !header.includes(title));
    if (missing.length > 0) {
      issues.push(`${sheet}: 첫 행에 ${missing.join(", ")} 열이 없습니다.`);
      continue;
    }
    const seen = new Set<string>();
    body.forEach((row, index) => {
      if (row.every((cell) => cell === "")) return;
      const cell = (title: string) => row[header.indexOf(title)] ?? "";
      const place = `${sheet} ${index + 2}행`;
      const day = Number(/^Day (\d+)$/.exec(cell("Day"))?.[1]);
      const no = Number(cell("번호"));
      if (!(day >= 1 && day <= DAYS) || !(Number.isInteger(no) && no >= 1 && no <= perDay)) {
        issues.push(`${place}: Day나 번호가 다릅니다.`);
        return;
      }
      if (seen.has(`${day}-${no}`)) issues.push(`${place}: Day와 번호가 겹칩니다.`);
      seen.add(`${day}-${no}`);
      const word = cell(wordTitle).replace(/\s+/g, " ");
      const meaning = toMeaning(cell("뜻"));
      const pos = posTitle ? toPos(cell(posTitle)) : PHRASE;
      if (word === "" || meaning === "") issues.push(`${place}: 단어나 뜻이 비었습니다.`);
      if (pos === null) issues.push(`${place}: 모르는 품사입니다.`);
      const key = { book: BOOK, day, no: before + no } as const;
      words.push({ word_id: formatWordId(key), ...key, topic: "", word, pos: pos ?? "", meaning });
    });
    if (seen.size !== DAYS * perDay) {
      issues.push(`${sheet}: ${DAYS * perDay}개여야 하는데 ${seen.size}개입니다.`);
    }
    before += perDay;
  }
  if (issues.length > 0) throw new SourceError(issues);
  return words.sort((a, b) => a.day - b.day || a.no - b.no);
}
