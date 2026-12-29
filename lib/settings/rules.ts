// 설정의 모양과 검사 (명세서 8장 settings). 화면과 서버가 함께 쓴다.
import { InputError } from "@/lib/words/input";
import type { Book } from "@/lib/words/rules";
import { BOOKS } from "@/lib/words/view";

export interface Settings {
  /** 하루 단어 수 */
  dailyWords: number;
  /** 새 단어를 낼 책. null이면 단어가 있는 모든 책 */
  books: readonly Book[] | null;
}
export type SettingChanges = Partial<Settings>;

export const MIN_DAILY = 10;
export const MAX_DAILY = 100;
export const DEFAULT_SETTINGS: Settings = { dailyWords: 20, books: null };

/** 시트의 key 칸에 적는 이름 */
export const SETTING_KEYS = { dailyWords: "daily_words", books: "books" } as const;
const ALL_BOOKS = "all";

const isDaily = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= MIN_DAILY && (value as number) <= MAX_DAILY;

/** 책 코드 목록. 순서와 겹침은 정리한다. 비었거나 모르는 책이 있으면 undefined */
function readBooks(value: unknown): Settings["books"] | undefined {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length === 0) return undefined;
  if (value.some((each) => !BOOKS.includes(each as Book))) return undefined;
  return BOOKS.filter((book) => value.includes(book));
}

/** PATCH로 받은 값. 정한 키만 받는다. */
export function readSettingChanges(body: Record<string, unknown>): SettingChanges {
  const problems: Record<string, string> = {};
  const changes: SettingChanges = {};
  for (const [name, value] of Object.entries(body)) {
    if (name === "dailyWords") {
      if (isDaily(value)) changes.dailyWords = value;
      else problems.dailyWords = `${MIN_DAILY}부터 ${MAX_DAILY}까지의 수를 적어 주세요.`;
    } else if (name === "books") {
      const books = readBooks(value);
      if (books !== undefined) changes.books = books;
      else problems.books = "책을 하나 이상 골라 주세요.";
    } else problems._ = "dailyWords, books만 보낼 수 있어요.";
  }
  if (Object.keys(body).length === 0) problems._ = "바꿀 내용이 없어요.";
  if (Object.keys(problems).length > 0) throw new InputError(problems);
  return changes;
}

/** 시트에 적을 key와 value */
export function toSettingRows({ dailyWords, books }: SettingChanges): [string, string | number][] {
  return [
    ...(dailyWords === undefined ? [] : [[SETTING_KEYS.dailyWords, dailyWords] as [string, number]]),
    ...(books === undefined ? [] : [[SETTING_KEYS.books, books?.join(",") ?? ALL_BOOKS] as [string, string]]),
  ];
}

/** 시트의 값을 읽는다. 없거나 잘못 적은 것은 기본값으로 본다. */
export function parseSettings(values: ReadonlyMap<string, string>): Settings {
  const daily = Number(values.get(SETTING_KEYS.dailyWords)?.trim() || NaN);
  const text = values.get(SETTING_KEYS.books)?.trim() || ALL_BOOKS;
  const books = text === ALL_BOOKS ? null : readBooks(text.split(",").map((each) => each.trim()));
  return {
    dailyWords: isDaily(daily) ? daily : DEFAULT_SETTINGS.dailyWords,
    books: books ?? DEFAULT_SETTINGS.books,
  };
}

/** 응답이나 기기에서 읽은 것이 설정의 모양인가 */
export function isSettings(value: unknown): value is Settings {
  const { dailyWords, books } = (value ?? {}) as Partial<Record<keyof Settings, unknown>>;
  return isDaily(dailyWords) && books !== undefined && readBooks(books) !== undefined;
}
