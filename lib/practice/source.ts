// 문제집 세 파일을 실전 문제로 읽는다 (명세서 3.4). 파일은 data/에만 있고 저장소에는 없다.
import "server-only";
import { VOCA_FILE } from "@/lib/words/voca-source";
import { SourceError } from "@/lib/words/source";
import { readSheet, XlsxError } from "@/lib/words/xlsx";
import { LETTERS, partOf, promptOf, type Question, type SetCode, type Term } from "./rules";
import { SLOTS } from "./slots";

interface Book {
  set: SetCode;
  file: string;
  /** 문제가 있는 시트와 회차, 번호의 열 */
  sheet: string;
  unit: string;
  no: string;
  /** 해설 어휘가 있는 시트 */
  terms: string | null;
  /** 정답 해설의 열. 없는 교재도 있다. */
  note: string | null;
  count: number;
}

export const BOOKS: readonly Book[] = [
  {
    set: "P", file: "시원스쿨_토익_750__Part5_450문항.xlsx", sheet: "Part5_문제_450", unit: "회차", no: "문항",
    terms: "해설지_주요어휘_전체", note: "해설", count: 450,
  },
  {
    set: "T", file: "시원스쿨_토익_어휘_실전TEST_200.xlsx", sheet: "실전_TEST_200", unit: "TEST", no: "문항",
    terms: "해설지_주요어휘_전체", note: "핵심 해설", count: 200,
  },
  { set: "V", file: VOCA_FILE, sheet: "기출_변형문제_90", unit: "Day", no: "문항", terms: null, note: null, count: 90 },
];

const hasSheet = (file: Buffer, sheet: string): boolean => {
  try {
    readSheet(file, sheet);
    return true;
  } catch (error) {
    if (error instanceof XlsxError) return false;
    throw error;
  }
};

/**
 * 교재마다 파일을 고른다. 내려받으면서 파일 이름의 `+`나 띄어쓰기가 바뀔 수 있어 안에 든 시트로 찾고,
 * 같은 시트가 든 파일이 여럿이면 정해 둔 이름의 것을 쓴다.
 */
export function pickFiles(
  files: readonly { name: string; content: Buffer }[], books = BOOKS,
): Record<SetCode, Buffer> {
  const issues: string[] = [];
  const picked = books.map(({ set, file, sheet }) => {
    const found = files.filter(({ content }) => hasSheet(content, sheet));
    const one = found.length === 1 ? found[0] : found.find(({ name }) => name.normalize("NFC") === file);
    if (!one) {
      issues.push(found.length === 0
        ? `${sheet} 시트가 든 엑셀 파일이 없습니다. (${file})`
        : `${sheet} 시트가 든 엑셀 파일이 ${found.length}개입니다. ${file} 하나만 남겨 주세요.`);
    }
    return [set, one?.content] as const;
  });
  if (issues.length > 0) throw new SourceError(issues);
  return Object.fromEntries(picked) as Record<SetCode, Buffer>;
}

const tidy = (text: string | undefined) => (text ?? "").normalize("NFC").replace(/[ \t]+/g, " ").trim();

/** 첫 행의 이름으로 칸을 찾아 준다. 빈 행은 건너뛴다. */
function rowsOf(file: Buffer, sheet: string, titles: readonly string[]) {
  const [header = [], ...body] = readSheet(file, sheet).map((row) => row.map(tidy));
  const missing = titles.filter((title) => !header.includes(title));
  if (missing.length > 0) throw new XlsxError(`${sheet}: 첫 행에 ${missing.join(", ")} 열이 없습니다.`);
  return body.flatMap((row, index) =>
    row.every((cell) => cell === "")
      ? []
      : [{ place: `${sheet} ${index + 2}행`, cell: (title: string) => row[header.indexOf(title)] ?? "" }],
  );
}

const numberIn = (text: string) => Number(/\d+/.exec(text)?.[0] ?? NaN);
const idOf = (set: SetCode, unit: string, no: string) =>
  `${set}-${String(numberIn(unit)).padStart(2, "0")}-${String(numberIn(no)).padStart(3, "0")}`;

/** `A 를`처럼 떨어진 조사를 붙인다. */
const joinParticles = (text: string) =>
  text.replace(/([A-Z]) (?=(?:를|을|로|으로|에게|에|와|과|의|도|는|은|가|이)(?:[\s,)~]|$))/g, "$1");

/**
 * 해설 어휘는 PDF에서 한글이 처음 나오는 곳을 잘라 옮긴 것이라, 괄호나 A, B가 앞말에 남은 줄이 있다.
 * 뜻으로 되돌린다. 두 줄이 붙어 되돌릴 수 없는 것은 버린다.
 */
export function repairTerm(text: string, meaning: string): { text: string; meaning: string } | null {
  let [front, back] = [text.replace(/[’‘]/g, "'").replace(/–/g, "-"), meaning];
  if (front.includes(" = ")) return null;
  const colon = /^(.*?)\s*:\s*(\S.*)$/.exec(front);
  const loose = /^(.*\))\s+(\(?[A-Z])$/.exec(front);
  const amount = /^(.*[a-z])\s+(\d+)$/.exec(front);
  if (colon) [front, back] = [colon[1], `${colon[2]}${/^(?:또는|둘)/.test(back) ? " " : ""}${back}`];
  else if (loose) [front, back] = [loose[1], `${loose[2]}${back}`];
  else if (amount) [front, back] = [amount[1], `${amount[2]}${back}`];
  else if (/\s*\($/.test(front)) [front, back] = [front.replace(/\s*\($/, ""), `(${back}`];
  front = front.replace(/\s*[:.]\s*$/, "").trim();
  back = joinParticles(back).replace(/\(\s+/g, "(").replace(/\s+\)/g, ")").trim();
  return front && back ? { text: front, meaning: back } : null;
}

/** `campa ign`처럼 줄이 바뀌며 갈라진 낱말을, 붙인 낱말이 문제에 있을 때만 붙인다. */
export function mendWords(text: string, passage: string): string {
  const known = new Set(passage.toLowerCase().match(/[a-z]+/g));
  return text.replace(/\b([A-Za-z]+) ([a-z]+)\b/g, (whole, first: string, second: string) =>
    known.has(`${first}${second}`.toLowerCase()) && !(known.has(first.toLowerCase()) && known.has(second))
      ? `${first}${second}`
      : whole,
  );
}

const bare = (word: string) => word.replace(/^[^가-힣A-Za-z]+|[^가-힣A-Za-z]+$/g, "");

/**
 * 해석과 해설은 PDF의 줄이 바뀌는 곳에서 `필 요한데`처럼 갈라져 있다. 원본 전체를 말뭉치로 삼아 붙인다.
 * 붙인 말이 다른 곳에 그대로 있고, 조각이 이 자리에만 나오거나 한 글자일 때만 붙인다.
 */
export function mendSpacing(texts: readonly string[]): string[] {
  const words = new Map<string, number>();
  const pairs = new Map<string, number>();
  const count = (map: Map<string, number>, key: string) => map.set(key, (map.get(key) ?? 0) + 1);
  const joinable = (a: string, b: string) => /[가-힣]$/.test(a) && /^[가-힣]/.test(b);
  const split = texts.map((text) => text.split(" "));
  for (const parts of split) {
    parts.forEach((part, index) => {
      count(words, bare(part));
      const next = parts[index + 1];
      if (next && joinable(part, next)) count(pairs, `${bare(part)} ${bare(next)}`);
    });
  }
  const isBroken = (a: string, b: string): boolean => {
    if (!joinable(a, b)) return false;
    const [first, second] = [bare(a), bare(b)];
    const together = pairs.get(`${first} ${second}`)!;
    const joined = words.get(first + second) ?? 0;
    const onlyHere = words.get(first) === together || words.get(second) === together;
    const syllable = first.length === 1 || second.length === 1;
    return joined >= together && (onlyHere || (syllable && joined >= 20 && joined > 10 * together));
  };
  return split.map((parts) =>
    parts.reduce((text, part, index) =>
      index === 0 ? part : `${text}${isBroken(parts[index - 1], part) ? "" : " "}${part}`, ""));
}

function readTermsSheet({ set, terms, unit, no }: Book, file: Buffer): Map<string, Term[]> {
  const byQuestion = new Map<string, Term[]>();
  if (!terms) return byQuestion;
  for (const { cell } of rowsOf(file, terms, [unit, no, "표현/어휘", "뜻", "구분"])) {
    const id = idOf(set, cell(unit), cell(no));
    const repaired = repairTerm(cell("표현/어휘"), cell("뜻"));
    if (!repaired) continue;
    const list = byQuestion.get(id) ?? [];
    const known = list.find((each) => each.text === repaired.text);
    if (known) known.isKey ||= cell("구분") !== "";
    else list.push({ ...repaired, isKey: cell("구분") !== "" });
    byQuestion.set(id, list);
  }
  return byQuestion;
}

function readBook(book: Book, file: Buffer, issues: string[]): Question[] {
  const { set, unit, no, note, count } = book;
  const terms = readTermsSheet(book, file);
  const optionTitles = LETTERS.map((letter) => `(${letter})`);
  const answers = ["정답", "정답 어휘"];
  const extra = note ? ["해석", note] : [];
  const questions = rowsOf(file, book.sheet, [unit, no, "문제", ...optionTitles, ...answers, ...extra]).flatMap(
    ({ place, cell }): Question[] => {
      const question_id = idOf(set, cell(unit), cell(no));
      const slot = SLOTS.get(question_id);
      const text = cell("문제").replace(/[-_]{4,}/g, "-------");
      const options = optionTitles.map(cell) as unknown as Question["options"];
      const answer = LETTERS.findIndex((letter) => cell("정답") === `(${letter})`);
      const problems = [
        ...(slot ? [] : ["Day를 정하지 않은 번호입니다"]),
        ...(promptOf(text) ? [] : ["빈칸이나 묻는 단어를 찾을 수 없습니다"]),
        ...(slot && (partOf(slot.kind) === 7) !== text.includes("[Q]") ? ["유형이 문제와 다릅니다"] : []),
        ...(options.every(Boolean) && new Set(options).size === 4 ? [] : ["보기가 비었거나 겹칩니다"]),
        ...(options[answer] === cell("정답 어휘") ? [] : ["정답과 정답 어휘가 다릅니다"]),
      ];
      for (const problem of problems) issues.push(`${place}: ${problem}.`);
      if (problems.length > 0) return [];
      return [{
        question_id, ...slot!, text, options, answer,
        ko: note ? cell("해석") : "",
        note: note ? cell(note) : "",
        terms: (terms.get(question_id) ?? []).map((term) => ({ ...term, text: mendWords(term.text, `${text} ${options.join(" ")}`) })),
        archived: false,
      }];
    },
  );
  const ids = new Set(questions.map(({ question_id }) => question_id));
  if (ids.size !== count) issues.push(`${book.sheet}: ${count}문제여야 하는데 ${ids.size}문제입니다.`);
  return questions;
}

/** 세 파일을 모두 읽는다. 하나라도 약속과 다르면 오류를 낸다. 문제 내용은 메시지에 넣지 않는다. */
export function readQuestions(files: Readonly<Record<SetCode, Buffer>>, books = BOOKS): Question[] {
  const issues: string[] = [];
  const questions = books.flatMap((book) => {
    try {
      return readBook(book, files[book.set], issues);
    } catch (error) {
      if (!(error instanceof XlsxError)) throw error;
      issues.push(error.message);
      return [];
    }
  });
  if (issues.length > 0) throw new SourceError(issues);
  const mended = mendSpacing(questions.flatMap(({ ko, note }) => [ko, note]));
  return questions
    .map((question, index) => ({ ...question, ko: mended[index * 2], note: mended[index * 2 + 1] }))
    .sort((a, b) => a.day - b.day || a.no - b.no);
}
