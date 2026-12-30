// 듣기의 모양과 번호 규칙 (명세서 5.8). 화면에서도 쓸 수 있게 서버 코드를 넣지 않는다.
import { LETTERS, readTerms, type Term } from "@/lib/practice/rules";

/** 토익 듣기에서 그 줄이 하는 일. 대화면 말하는 사람(남 M, 여 W), 문제면 묻는 말 Q와 보기 A~D */
export const ROLES = ["", "M", "W", "Q", ...LETTERS] as const;
export type Role = (typeof ROLES)[number];

/** 한 줄. 교재의 한 문장이고, 너무 긴 문장은 쉼표에서 나눴다. */
export interface Line {
  /** 예: 1권 2편의 3번째 줄은 `L1-02-003` */
  line_id: string;
  /** 빈칸인 자리를 [[ ]]로 감싼 영어 */
  en: string;
  ko: string;
  /** 음원에서의 시작과 끝(초) */
  start: number;
  end: number;
  /**
   * 띄어쓰기로 나눈 낱말마다의 시작과 끝을 시트에 적힌 글 그대로 둔다. 읽을 때는 timesOf를 쓴다.
   * 낱말 10만 개의 시각을 미리 나눠 두면 기기에서 꺼내는 시간이 네 배가 넘는다.
   */
  times: string;
  role: Role;
}

/** 듣고 푸는 문제 하나. 묻는 말도 음원에 있는 한 줄이라 그 줄의 번호로 부른다. */
export interface ListenQuestion {
  line_id: string;
  /** Part 3과 4의 보기 넷. Part 2의 보기는 소리로만 나오므로 비어 있다. */
  choices: readonly string[];
  /** 정답이 몇 번째 보기인지. 0부터 */
  answer: number;
  /** Part 2의 연습에는 답이 둘인 문제가 있다. answer가 아닌 다른 정답 */
  also: readonly number[];
  /** 답을 알려 주는 줄들의 번호 */
  evidence: readonly string[];
  /** 표나 지도를 보고 푸는 문제의 자료. 한 줄에 한 칸씩 `이름 | 값` */
  graphic: string;
  note: string;
}

export interface Article {
  /** 예: 1권 2편은 `1-02` */
  id: string;
  book: number;
  no: number;
  /** 기사의 갈래. 토익이면 `표현`이나 `Part 1`~`Part 4` */
  section: string;
  /** 토익 교재의 단원. `교재 / 단원 이름`이고, 뉴스면 비어 있다. */
  unit: string;
  /** 같은 음원을 나눠 쓰는 편 가운데 첫 편의 번호. 음원은 이 번호로 받고 저장한다. */
  track: string;
  title: string;
  title_ko: string;
  lines: readonly Line[];
  /** 교재에 실린 어휘와 핵심 표현 */
  terms: readonly Term[];
  /** 듣고 푸는 문제. 없으면 비어 있다. */
  questions: readonly ListenQuestion[];
}

/** GET /api/listening의 응답 */
export interface ListeningResponse {
  articles: Article[];
  /** 시트에 있지만 읽지 못해 뺀 행 */
  skipped: { row: number; problem: string }[];
  /** 시트에 listening 탭이 있는가 */
  ready: boolean;
}

/** 예전 앱이 기기에 둔 글을 지금의 모양으로 고친다. 토익을 넣기 전의 글에는 새로 더한 값이 없다. 인터넷이 없어도 전에 듣던 편을 틀 수 있게 채운다. */
export const filled = <T extends ListeningResponse>(kept: T): T => ({
  ...kept,
  articles: kept.articles.map((article) => ({
    ...{ unit: "", track: article.id },
    ...article,
    questions: (article.questions ?? []).map((question) => ({ ...{ also: [] }, ...question })),
    // 전에는 시각을 나눠서 두었다.
    lines: article.lines.map((line) => (typeof line.times === "string" ? line : { ...line, times: writeTimes(line.times as Times) })),
  })),
});

export interface LineKey {
  book: number;
  no: number;
  line: number;
}

export function parseLineId(id: string): LineKey | null {
  const [, book, no, line] = /^L([1-9]\d?)-(\d{2})-(\d{3})$/.exec(id)?.map(Number) ?? [];
  return no >= 1 && line >= 1 ? { book, no, line } : null;
}

export const articleIdOf = ({ book, no }: Pick<LineKey, "book" | "no">): string => `${book}-${String(no).padStart(2, "0")}`;
export const isArticleId = (id: string): boolean => /^[1-9]\d?-\d{2}$/.test(id);

export type ToeicPart = 1 | 2 | 3 | 4;
/** 문제를 푸는 편이면 토익의 파트, 문장만 익히는 편이나 뉴스면 null */
export const toeicPartOf = ({ section }: Pick<Article, "section">): ToeicPart | null => {
  const part = /^Part ([1-4])$/.exec(section)?.[1];
  return part ? (Number(part) as ToeicPart) : null;
};
/** 처음부터 끝까지 들을 때의 마지막 줄. 대화와 담화 뒤에 이어지는 물음은 빼고 듣는다. */
export const lastToHear = (article: Article): number => {
  const part = toeicPartOf(article);
  const asked = part === 3 || part === 4 ? article.lines.findIndex(({ role }) => role === "Q") : -1;
  return (asked > 0 ? asked : article.lines.length) - 1;
};
/** 한 편을 듣는 데 걸리는 시간(초). 긴 음원의 가운데를 나눠 쓰는 편이 있어 첫 줄부터 잰다. */
export const secondsOf = (article: Article): number =>
  (article.lines[lastToHear(article)]?.end ?? 0) - (article.lines[0]?.start ?? 0);

export const isRight = ({ answer, also }: Pick<ListenQuestion, "answer" | "also">, picked: number | null): boolean =>
  picked !== null && (picked === answer || also.includes(picked));

/** 글의 한 조각. blank는 몇 번째 빈칸인지이고, 빈칸이 아니면 null */
export interface Piece {
  text: string;
  blank: number | null;
}

export function piecesOf(en: string): Piece[] {
  let blank = -1;
  return en.split(/(\[\[.*?\]\])/).filter(Boolean).map((text) => {
    if (!text.startsWith("[[")) return { text, blank: null };
    blank += 1;
    return { text: text.slice(2, -2), blank };
  });
}
export const blanksOf = (en: string): string[] =>
  piecesOf(en).flatMap(({ text, blank }) => (blank === null ? [] : [text]));
export const plainOf = (en: string): string => en.replace(/\[\[|\]\]/g, "");

/** 대소문자, 띄어쓰기, 문장 부호는 보지 않는다. `don't`와 `dont`도 같다. */
const letters = (text: string): string => text.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "");
export const isSame = (typed: string, answer: string): boolean => letters(typed) !== "" && letters(typed) === letters(answer);

/** 낱말마다의 시작과 끝. 소리가 없는 줄표 같은 것은 null */
export type Times = readonly (readonly [number, number] | null)[];
/** 시트의 한 칸에 적는 낱말의 시각. 예: `11.36:11.6 - 11.6:11.8` */
export const writeTimes = (times: Times): string =>
  times.map((each) => (each ? each.join(":") : "-")).join(" ");
export function readTimes(cell: string): Times | null {
  const times = cell.trim().split(/\s+/).map((each) => {
    if (each === "-") return null;
    const [start, end] = each.split(":").map(Number);
    return [start, end] as const;
  });
  return times.every((each) => each === null || (each[0] >= 0 && each[1] >= each[0])) ? times : null;
}
const known = new WeakMap<Line, Times>();
/** 한 줄의 시각. 화면을 그릴 때마다 부르므로 한 번 나눈 것은 기억한다. */
export function timesOf(line: Line): Times {
  const times = known.get(line) ?? readTimes(line.times) ?? [];
  known.set(line, times);
  return times;
}
export const readLineTerms = readTerms;

/** 음원의 한 부분만 쓰면 `파일 번호#첫 바이트-끝 바이트`로 적는다. 45분짜리 모의고사를 한 편 때문에 다 받지 않는다. */
export interface AudioPlace {
  file: string;
  bytes: readonly [number, number] | null;
}
/** 음원의 한 부분을 보낼 때 그 첫 바이트의 시각(초)을 적는 머리글 */
export const AUDIO_AT = "x-audio-at";
export function parseAudio(cell: string): AudioPlace | null {
  const [, file, from, to] = /^([\w-]{10,})(?:#(\d+)-(\d+))?$/.exec(cell.trim()) ?? [];
  if (!file) return null;
  if (from === undefined) return { file, bytes: null };
  return Number(to) > Number(from) ? { file, bytes: [Number(from), Number(to)] } : null;
}
