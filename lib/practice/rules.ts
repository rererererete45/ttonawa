// 실전 문제의 모양과 번호 규칙 (명세서 5.7). 화면에서도 쓸 수 있게 서버 코드를 넣지 않는다.

export type Part = 5 | 6 | 7;

/** 유형. 약한 유형을 찾을 때와 골라 풀 때 쓴다. */
export const KIND_NAMES = {
  vocab: "어휘",
  pos: "품사",
  verb: "동사 형태",
  pronoun: "대명사·관계사",
  link: "전치사·접속사",
  part6: "Part 6",
  part7: "Part 7 동의어",
  reading: "Part 7 독해",
} as const;
export type Kind = keyof typeof KIND_NAMES;
export const KINDS = Object.keys(KIND_NAMES) as Kind[];
export const partOf = (kind: Kind): Part => (kind === "part6" ? 6 : kind === "part7" || kind === "reading" ? 7 : 5);

/** 번호의 첫 글자가 교재다. */
export type SetCode = "P" | "T" | "V";
/** 시트에 `questions_이름` 탭으로 더한 문제집은 그 이름이 교재다. 두 글자부터라 위의 글자와 겹치지 않는다. */
const ADDED_NAME = "(?!L?\\d+(?:-|$))[\\p{L}\\p{N}_]{2,20}";
export const isAddedSet = (set: string): boolean => new RegExp(`^${ADDED_NAME}$`, "u").test(set);

export interface QuestionKey {
  set: string;
  /** 회차, TEST 번호, Day */
  unit: number;
  no: number;
}

/** 해설에 실린 어휘 */
export interface Term {
  text: string;
  meaning: string;
  /** 정답과 관련된 어휘인가 */
  isKey: boolean;
}

/** 실전 문제 하나 */
export interface Question {
  question_id: string;
  /** 시트에 더한 문제집의 이름. 처음부터 있던 문제면 없다. */
  set?: string;
  /** 문제집 안에서 나눈 자리. 처음부터 있던 문제는 30일로 나눴다. */
  day: number;
  no: number;
  kind: Kind;
  text: string;
  /** (A)~(D). 해설이 이 글자로 설명하므로 순서를 섞지 않는다. */
  options: readonly [string, string, string, string];
  /** 정답이 몇 번째 보기인지. 0부터 */
  answer: number;
  /** 해석과 해설. 없는 교재도 있다. */
  ko: string;
  note: string;
  terms: readonly Term[];
  archived: boolean;
}

/** GET /api/questions의 응답 */
export interface QuestionsResponse {
  questions: Question[];
  /** 시트에 있지만 읽지 못해 뺀 행 */
  skipped: { row: number; problem: string }[];
  /** 시트에 questions 탭이 있는가 */
  ready: boolean;
}

export const PRACTICE_DAYS = 30;
/** 처음부터 있던 문제를 먼저, 그다음 더한 문제집을 이름순으로 푼다. */
export const inOrder = (a: Question, b: Question): number =>
  ((a.set ?? "") < (b.set ?? "") ? -1 : (a.set ?? "") > (b.set ?? "") ? 1 : 0) || a.day - b.day || a.no - b.no;
export const setName = (set: string): string => set.replaceAll("_", " ");
/** 예: `Day 3`, `해커스 실전 Day 3` */
export const dayOf = ({ set, day }: Pick<Question, "set" | "day">): string => `${set ? `${setName(set)} ` : ""}Day ${day}`;
export const LETTERS = ["A", "B", "C", "D"] as const;

const QUESTION_ID = new RegExp(`^([PTV]|${ADDED_NAME})-(\\d{2})-(\\d{3})$`, "u");
/** 예: 750+ 1회의 101번은 `P-01-101`, `questions_해커스` 탭의 문제는 `해커스-01-101` */
export function parseQuestionId(id: string): QuestionKey | null {
  const match = QUESTION_ID.exec(id);
  if (!match) return null;
  const [set, unit, no] = [match[1], Number(match[2]), Number(match[3])];
  return unit >= 1 && no >= 1 ? { set, unit, no } : null;
}

/** 예: `750+ 1회 101번`, `어휘 TEST 3 10번`, `비밀과외 Day 2 1번` */
export function sourceOf(id: string): string {
  const key = parseQuestionId(id);
  if (!key) return "";
  const { set, unit, no } = key;
  const known: Record<string, string> = { P: `750+ ${unit}회`, T: `어휘 TEST ${unit}`, V: `비밀과외 Day ${unit}` };
  return `${known[set] ?? dayOf({ set, day: unit })} ${no}번`;
}

/** 문제의 글을 빈칸이나 뜻을 묻는 단어의 앞뒤로 나눈 것 */
export interface Prompt {
  before: string;
  /** Part 7에서 뜻을 묻는 단어. 빈칸 문제면 null */
  target: string | null;
  after: string;
  /** Part 7 독해의 묻는 말. 그때는 before가 지문 전체다. */
  ask?: string;
}

/** 빈칸이 하나가 아니거나 묻는 단어가 글에 없으면 null. 독해는 지문 뒤에 `[Q] 묻는 말`을 적는다. */
export function promptOf(text: string): Prompt | null {
  const asked = /^([^]+?)\s*\[Q\] The (?:word|phrase) "([^"]+)" is closest in meaning to\s*$/.exec(text);
  if (asked) {
    const [, passage, word] = asked;
    const found = new RegExp(`(?<![A-Za-z])${word.replace(/[^\w\s]/g, "\\$&")}(?![A-Za-z])`, "i").exec(passage);
    if (!found) return null;
    const end = found.index + found[0].length;
    return { before: passage.slice(0, found.index), target: found[0], after: passage.slice(end) };
  }
  const [, passage, ask] = /^([^]+?)\s*\[Q\]\s*([^]+?)\s*$/.exec(text) ?? [];
  if (passage) return { before: passage, target: null, after: "", ask };
  const parts = text.split(/-{4,}/);
  return parts.length === 2 ? { before: parts[0], target: null, after: parts[1] } : null;
}

/** 독해 문제의 지문. 독해가 아니면 null */
export function passageOf({ kind, text }: Pick<Question, "kind" | "text">): string | null {
  return kind === "reading" ? promptOf(text)!.before : null;
}

/** 시트의 한 칸에 적는 어휘. 한 줄에 하나이고, 정답과 관련된 것은 앞에 *를 붙인다. */
export const writeTerms = (terms: readonly Term[]): string =>
  terms.map(({ text, meaning, isKey }) => `${isKey ? "* " : ""}${text} | ${meaning}`).join("\n");

export function readTerms(cell: string): Term[] {
  return cell.split("\n").flatMap((line) => {
    const match = /^\s*(\*\s*)?([^|]+?)\s*\|\s*(.+?)\s*$/.exec(line);
    return match ? [{ text: match[2], meaning: match[3], isKey: match[1] !== undefined }] : [];
  });
}
