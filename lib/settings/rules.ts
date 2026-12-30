// 설정의 모양과 검사 (명세서 8장 settings). 화면과 서버가 함께 쓴다.
import { DEFAULT_PLAN, isPace, MAX_PACE, MIN_PACE, type CoursePlan } from "@/lib/japanese/pace";
import { DECKS } from "@/lib/japanese/rules";
import { isMemoryModel, type MemoryModel } from "@/lib/study/tune";
import { InputError } from "@/lib/words/input";
import type { Book } from "@/lib/words/rules";
import { BOOKS } from "@/lib/words/view";

export interface Settings {
  /** 하루 단어 수 */
  dailyWords: number;
  /** 새 단어를 낼 책. null이면 단어가 있는 모든 책 */
  books: readonly Book[] | null;
  /** 하루에 새로 푸는 실전 문제 수 */
  dailyQuestions: number;
  /** 일본어 급수마다 며칠에 끝낼지. 하나는 한다. */
  japanesePlan: CoursePlan;
  /** 내 기록에 맞춘 기억의 모양. 아직 맞추지 않았으면 null. 화면에서 고치지 않고 서버가 적는다. */
  memoryModel: MemoryModel | null;
}
export type SettingChanges = Partial<Omit<Settings, "memoryModel">> & { memoryModel?: MemoryModel };

export const MIN_DAILY = 10;
export const MAX_DAILY = 200;
export const MIN_QUESTIONS = 5;
export const MAX_QUESTIONS = 60;
/** 실전 문제는 한 Day가 24~25문제라, 25문제면 하루에 한 Day다. */
export const DEFAULT_SETTINGS: Settings = {
  dailyWords: 20, books: null, dailyQuestions: 25, japanesePlan: DEFAULT_PLAN, memoryModel: null,
};

/** 시트의 key 칸에 적는 이름 */
export const SETTING_KEYS = {
  dailyWords: "daily_words", books: "books", dailyQuestions: "daily_questions", japanesePlan: "japanese_plan",
  memoryModel: "memory_model",
} as const;
const ALL_BOOKS = "all";

const isWithin = (value: unknown, least: number, most: number): value is number =>
  Number.isInteger(value) && (value as number) >= least && (value as number) <= most;
const isDaily = (value: unknown) => isWithin(value, MIN_DAILY, MAX_DAILY);
const isQuestions = (value: unknown) => isWithin(value, MIN_QUESTIONS, MAX_QUESTIONS);

/** 책 코드 목록. 순서와 겹침은 정리한다. 비었거나 모르는 책이 있으면 undefined */
function readBooks(value: unknown): Settings["books"] | undefined {
  if (value === null) return null;
  if (!Array.isArray(value) || value.length === 0) return undefined;
  if (value.some((each) => !BOOKS.includes(each as Book))) return undefined;
  return BOOKS.filter((book) => value.includes(book));
}

/** 급수마다의 날수. 적지 않은 급수는 하지 않는다. 모두 하지 않거나 모르는 것이 있으면 undefined */
function readPlan(value: unknown): CoursePlan | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const given = new Map(Object.entries(value));
  const plan = Object.fromEntries(DECKS.map((deck) => [deck, given.get(deck) ?? 0])) as CoursePlan;
  const isKnown = [...given.keys()].every((deck) => deck in plan);
  const days = Object.values(plan);
  return isKnown && days.every((each) => each === 0 || isPace(each)) && days.some(isPace) ? plan : undefined;
}

/** `N5:30,N4:60`을 읽는다. 0일은 적지 않는다. */
const planFrom = (text: string) => readPlan(Object.fromEntries(text.split(",").map((each) => {
  const [deck, days] = each.split(":").map((part) => part.trim());
  return [deck, Number(days)];
})));
const planText = (plan: CoursePlan) => DECKS.filter((deck) => plan[deck] > 0).map((deck) => `${deck}:${plan[deck]}`).join(",");

/** PATCH로 받은 값. 정한 키만 받는다. */
export function readSettingChanges(body: Record<string, unknown>): SettingChanges {
  const problems: Record<string, string> = {};
  const changes: SettingChanges = {};
  for (const [name, value] of Object.entries(body)) {
    if (name === "dailyWords") {
      if (isDaily(value)) changes.dailyWords = value as number;
      else problems.dailyWords = `${MIN_DAILY}부터 ${MAX_DAILY}까지의 수를 적어 주세요.`;
    } else if (name === "books") {
      const books = readBooks(value);
      if (books !== undefined) changes.books = books;
      else problems.books = "책을 하나 이상 골라 주세요.";
    } else if (name === "dailyQuestions") {
      if (isQuestions(value)) changes.dailyQuestions = value as number;
      else problems.dailyQuestions = `${MIN_QUESTIONS}부터 ${MAX_QUESTIONS}까지의 수를 적어 주세요.`;
    } else if (name === "japanesePlan") {
      const plan = readPlan(value);
      if (plan) changes.japanesePlan = plan;
      else problems.japanesePlan = `급수를 하나 이상, ${MIN_PACE}일부터 ${MAX_PACE}일까지로 골라 주세요.`;
    } else problems._ = "dailyWords, books, dailyQuestions, japanesePlan만 보낼 수 있어요.";
  }
  if (Object.keys(body).length === 0) problems._ = "바꿀 내용이 없어요.";
  if (Object.keys(problems).length > 0) throw new InputError(problems);
  return changes;
}

/** 시트에 적을 key와 value */
export function toSettingRows({
  dailyWords, books, dailyQuestions, japanesePlan, memoryModel,
}: SettingChanges): [string, string | number][] {
  return [
    ...(dailyWords === undefined ? [] : [[SETTING_KEYS.dailyWords, dailyWords] as [string, number]]),
    ...(books === undefined ? [] : [[SETTING_KEYS.books, books?.join(",") ?? ALL_BOOKS] as [string, string]]),
    ...(dailyQuestions === undefined ? [] : [[SETTING_KEYS.dailyQuestions, dailyQuestions] as [string, number]]),
    ...(japanesePlan === undefined ? [] : [[SETTING_KEYS.japanesePlan, planText(japanesePlan)] as [string, string]]),
    ...(memoryModel === undefined ? [] : [[SETTING_KEYS.memoryModel, JSON.stringify(memoryModel)] as [string, string]]),
  ];
}

function modelFrom(text: string): MemoryModel | null {
  try {
    const model: unknown = JSON.parse(text);
    return isMemoryModel(model) ? model : null;
  } catch {
    return null;
  }
}

/** 시트의 값을 읽는다. 없거나 잘못 적은 것은 기본값으로 본다. */
export function parseSettings(values: ReadonlyMap<string, string>): Settings {
  const numberOf = (key: string) => Number(values.get(key)?.trim() || NaN);
  const daily = numberOf(SETTING_KEYS.dailyWords);
  const questions = numberOf(SETTING_KEYS.dailyQuestions);
  const text = values.get(SETTING_KEYS.books)?.trim() || ALL_BOOKS;
  const books = text === ALL_BOOKS ? null : readBooks(text.split(",").map((each) => each.trim()));
  return {
    dailyWords: isDaily(daily) ? daily : DEFAULT_SETTINGS.dailyWords,
    books: books ?? DEFAULT_SETTINGS.books,
    dailyQuestions: isQuestions(questions) ? questions : DEFAULT_SETTINGS.dailyQuestions,
    japanesePlan: planFrom(values.get(SETTING_KEYS.japanesePlan) ?? "") ?? DEFAULT_SETTINGS.japanesePlan,
    memoryModel: modelFrom(values.get(SETTING_KEYS.memoryModel) ?? ""),
  };
}

/** 응답이나 기기에서 읽은 것이 설정의 모양인가 */
export function isSettings(value: unknown): value is Settings {
  const { dailyWords, books, dailyQuestions, japanesePlan, memoryModel } = (value ?? {}) as Partial<Record<keyof Settings, unknown>>;
  return isDaily(dailyWords) && books !== undefined && readBooks(books) !== undefined && isQuestions(dailyQuestions)
    && readPlan(japanesePlan) !== undefined && (memoryModel === null || isMemoryModel(memoryModel));
}
