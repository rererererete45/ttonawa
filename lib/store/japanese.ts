import "server-only";
import {
  COURSE_DAYS, isKana, JLPT_LEVELS, parseRuby, readingOf, type JapaneseResponse, type JlptLevel, type Kanji, type SkippedLine,
} from "@/lib/japanese/rules";
import { parseWordId, type Word } from "@/lib/words/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Cell, SheetsClient } from "./sheets/client";

type Tab = "japanese" | "kanji" | "jlpt";

/** 머리글을 확인하고, 내용이 있는 행마다 칸을 이름으로 읽게 해 준다. */
function readRows<T extends Tab>(tab: T, [header = [], ...rows]: readonly Cell[][]) {
  const columns = TAB_COLUMNS[tab] as readonly string[];
  const wrong = columns.filter((name, index) => String(header[index] ?? "").trim() !== name);
  if (wrong.length > 0) {
    throw new StoreError("corrupt_data", `${tab} 탭의 첫 행이 명세서와 달라요: ${wrong.join(", ")}`);
  }
  return rows.flatMap((cells, index) =>
    cells.every((cell) => String(cell).trim() === "")
      ? []
      : [{
          row: index + 2,
          text: (name: (typeof TAB_COLUMNS)[T][number]) => String(cells[columns.indexOf(name)] ?? "").trim().normalize("NFC"),
        }]);
}

const isDay = (day: number) => Number.isInteger(day) && day >= 1 && day <= COURSE_DAYS;
const isCount = (no: number) => Number.isInteger(no) && no >= 1;
const problem = (names: readonly string[]) => `비었거나 읽을 수 없는 칸이 있어요: ${names.join(", ")}`;

export function readKanjiTable(values: readonly Cell[][]): { kanji: Kanji[]; skipped: SkippedLine[] } {
  const kanji = new Map<string, Kanji>();
  const skipped: SkippedLine[] = [];
  for (const { row, text } of readRows("kanji", values)) {
    const each = text("kanji");
    const [day, no] = [Number(text("day")), Number(text("no"))];
    const wrong = [
      ...([...each].length === 1 ? [] : ["kanji"]), ...(isDay(day) ? [] : ["day"]), ...(isCount(no) ? [] : ["no"]),
      ...(["hun", "eum"] as const).filter((name) => !text(name)),
    ];
    if (wrong.length > 0) skipped.push({ tab: "kanji", row, problem: problem(wrong) });
    else if (kanji.has(each)) skipped.push({ tab: "kanji", row, problem: `${each}가 앞에 또 있어요` });
    else {
      kanji.set(each, {
        kanji: each, day, no, level: text("level"), topic: text("topic"), hun: text("hun"), eum: text("eum"),
        kun: text("kun"), on: text("on"), alike: text("alike"), note: text("note"),
      });
    }
  }
  return { kanji: [...kanji.values()].sort((a, b) => a.day - b.day || a.no - b.no), skipped };
}

const readArchived = (text: string): boolean | undefined => ({ true: true, false: false, "": false })[text.toLowerCase()];
const readAlso = (text: string, reading: string): string[] =>
  text.split(/[,、\s]+/).filter((each) => isKana(each) && each !== reading);
/** 글자마다의 읽기를 이으면 낱말과 읽기가 돼야 한다. 다르면 틀린 읽기를 가르치게 된다. */
function isRuby(ruby: string, word: string, reading: string): boolean {
  const segments = parseRuby(ruby);
  return segments !== null && segments.map(({ text }) => text).join("") === word && readingOf(segments) === reading;
}

export function readJapaneseTable(
  values: readonly Cell[][], topicOf: (day: number) => string,
): { words: Word[]; skipped: SkippedLine[] } {
  const words = new Map<string, Word>();
  const skipped: SkippedLine[] = [];
  for (const { row, text } of readRows("japanese", values)) {
    const word_id = text("word_id");
    const key = parseWordId(word_id);
    const [word, reading, ruby] = [text("word"), text("reading"), text("ruby")];
    const archived = readArchived(text("archived"));
    const wrong = [
      ...(key?.book === "J" && isDay(key.day) ? [] : ["word_id"]),
      // 빈칸이면 번호에 적힌 것으로 본다.
      ...(["day", "no"] as const).filter((name) => text(name) !== "" && Number(text(name)) !== key?.[name]),
      ...(["word", "meaning"] as const).filter((name) => !text(name)),
      ...(isKana(reading) ? [] : ["reading"]),
      ...(isRuby(ruby, word, reading) ? [] : ["ruby"]),
      ...(archived === undefined ? ["archived"] : []),
    ];
    if (wrong.length > 0) skipped.push({ tab: "japanese", row, problem: problem(wrong) });
    else if (words.has(word_id)) skipped.push({ tab: "japanese", row, problem: `번호 ${word_id}가 앞에 또 있어요` });
    else {
      words.set(word_id, {
        word_id, ...key!, topic: topicOf(key!.day), word, pos: text("pos"), meaning: text("meaning"),
        memo: text("memo"), archived: archived!, updated_at: text("updated_at"),
        ja: { reading, ruby, kanji: text("kanji"), also: readAlso(text("also"), reading) },
      });
    }
  }
  return { words: [...words.values()].sort((a, b) => a.day - b.day || a.no - b.no), skipped };
}

/** JLPT 단어의 번호. N5는 `J-95-001`, N1은 `J-91-001`이다. 한자의 일차와 겹치지 않는다. */
const jlptDay = (level: string) => 90 + Number(level.slice(1));

/**
 * JLPT 단어장. japanese 탭에도 있는 낱말은 그 번호를 적어 두었다. 뜻과 읽기는 거기 것을 쓰고, 급수와 예문만 더한다.
 * 그래서 한쪽에서 외운 것이 다른 쪽에서도 외운 것이 된다.
 */
export function readJlptTable(values: readonly Cell[][], known: readonly Word[]): { words: Word[]; skipped: SkippedLine[] } {
  const words = new Map(known.map((word) => [word.word_id, word]));
  const added: Word[] = [];
  const seen = new Set<string>();
  const skipped: SkippedLine[] = [];
  for (const { row, text } of readRows("jlpt", values)) {
    const word_id = text("word_id");
    const key = parseWordId(word_id);
    const [level, no] = [text("level"), Number(text("no"))];
    const isShared = key?.book === "J" && isDay(key.day);
    const [word, reading, ruby] = [text("word"), text("reading"), text("ruby")];
    const archived = readArchived(text("archived"));
    const isLevel = JLPT_LEVELS.includes(level as JlptLevel);
    const wrong = [
      ...(isShared || (key?.book === "J" && isLevel && key.day === jlptDay(level)) ? [] : ["word_id"]),
      ...(isLevel ? [] : ["level"]), ...(isCount(no) ? [] : ["no"]),
      ...(isShared ? [] : [
        ...(["word", "meaning"] as const).filter((name) => !text(name)),
        ...(isKana(reading) ? [] : ["reading"]), ...(isRuby(ruby, word, reading) ? [] : ["ruby"]),
      ]),
      ...(archived === undefined ? ["archived"] : []),
    ];
    const [ja, ko] = [text("example"), text("translation")];
    const more = { jlpt: { level: level as JlptLevel, no }, ...(ja && { example: { ja, ko } }) };
    if (wrong.length > 0) skipped.push({ tab: "jlpt", row, problem: problem(wrong) });
    else if (seen.has(word_id)) skipped.push({ tab: "jlpt", row, problem: `번호 ${word_id}가 앞에 또 있어요` });
    else if (isShared) {
      const shared = words.get(word_id);
      if (!shared) skipped.push({ tab: "jlpt", row, problem: `japanese 탭에 ${word_id}가 없어요` });
      // 이 단어장에서만 숨긴 낱말은 한자로는 계속 배운다.
      else if (!archived) words.set(word_id, { ...shared, ja: { ...shared.ja!, ...more } });
    } else {
      added.push({
        word_id, ...key!, topic: `JLPT ${level}`, word, pos: text("pos"), meaning: text("meaning"),
        memo: text("memo"), archived: archived!, updated_at: text("updated_at"),
        ja: { reading, ruby, kanji: "", also: readAlso(text("also"), reading), ...more },
      });
    }
    if (wrong.length === 0) seen.add(word_id);
  }
  // 쉬운 급수가 앞에 온다. 번호의 앞자리는 어려울수록 작다.
  added.sort((a, b) => b.day - a.day || a.no - b.no);
  return { words: [...words.values(), ...added], skipped };
}

/** 탭이 아직 없으면 null */
async function readTabs(client: SheetsClient, tabs: Tab[]): Promise<Cell[][][] | null> {
  try {
    return await client.batchGet(tabs);
  } catch (error) {
    if (error instanceof StoreError && error.code === "not_initialized") return null;
    throw error;
  }
}

/** 탭이 아직 없으면 ready가 false다. 일본어를 넣기 전에도 앱은 그대로 쓸 수 있어야 한다. */
export async function loadJapanese(client: SheetsClient): Promise<JapaneseResponse> {
  const [values, jlpt] = await Promise.all([readTabs(client, ["kanji", "japanese"]), readTabs(client, ["jlpt"])]);
  if (!values) return { kanji: [], words: [], skipped: [], ready: false };
  const table = readKanjiTable(values[0]);
  const topics = new Map(table.kanji.map(({ day, topic }) => [day, topic]));
  const japanese = readJapaneseTable(values[1], (day) => topics.get(day) ?? "");
  const all = jlpt ? readJlptTable(jlpt[0], japanese.words) : { words: japanese.words, skipped: [] };
  return {
    kanji: table.kanji, words: all.words, skipped: [...table.skipped, ...japanese.skipped, ...all.skipped], ready: true,
  };
}
