import "server-only";
import { COURSE_DAYS, isKana, parseRuby, readingOf, type JapaneseResponse, type Kanji, type SkippedLine } from "@/lib/japanese/rules";
import { parseWordId, type Word } from "@/lib/words/rules";
import { StoreError } from "./errors";
import { TAB_COLUMNS } from "./schema";
import type { Cell, SheetsClient } from "./sheets/client";

type Tab = "japanese" | "kanji";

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

export function readJapaneseTable(
  values: readonly Cell[][], topicOf: (day: number) => string,
): { words: Word[]; skipped: SkippedLine[] } {
  const words = new Map<string, Word>();
  const skipped: SkippedLine[] = [];
  for (const { row, text } of readRows("japanese", values)) {
    const word_id = text("word_id");
    const key = parseWordId(word_id);
    const [word, reading, ruby] = [text("word"), text("reading"), text("ruby")];
    const segments = parseRuby(ruby);
    const archived = { true: true, false: false, "": false }[text("archived").toLowerCase()];
    const wrong = [
      ...(key?.book === "J" && isDay(key.day) ? [] : ["word_id"]),
      // 빈칸이면 번호에 적힌 것으로 본다.
      ...(["day", "no"] as const).filter((name) => text(name) !== "" && Number(text(name)) !== key?.[name]),
      ...(["word", "meaning"] as const).filter((name) => !text(name)),
      ...(isKana(reading) ? [] : ["reading"]),
      // 글자마다의 읽기를 이으면 낱말과 읽기가 돼야 한다. 다르면 틀린 읽기를 가르치게 된다.
      ...(segments && segments.map((each) => each.text).join("") === word && readingOf(segments) === reading ? [] : ["ruby"]),
      ...(archived === undefined ? ["archived"] : []),
    ];
    if (wrong.length > 0) skipped.push({ tab: "japanese", row, problem: problem(wrong) });
    else if (words.has(word_id)) skipped.push({ tab: "japanese", row, problem: `번호 ${word_id}가 앞에 또 있어요` });
    else {
      words.set(word_id, {
        word_id, ...key!, topic: topicOf(key!.day), word, pos: text("pos"), meaning: text("meaning"),
        memo: text("memo"), archived: archived!, updated_at: text("updated_at"),
        ja: {
          reading, ruby, kanji: text("kanji"),
          also: text("also").split(/[,、\s]+/).filter((each) => isKana(each) && each !== reading),
        },
      });
    }
  }
  return { words: [...words.values()].sort((a, b) => a.day - b.day || a.no - b.no), skipped };
}

/** 탭이 아직 없으면 ready가 false다. 일본어를 넣기 전에도 앱은 그대로 쓸 수 있어야 한다. */
export async function loadJapanese(client: SheetsClient): Promise<JapaneseResponse> {
  let values: Cell[][][];
  try {
    values = await client.batchGet(["kanji", "japanese"]);
  } catch (error) {
    if (error instanceof StoreError && error.code === "not_initialized") {
      return { kanji: [], words: [], skipped: [], ready: false };
    }
    throw error;
  }
  const table = readKanjiTable(values[0]);
  const topics = new Map(table.kanji.map(({ day, topic }) => [day, topic]));
  const { words, skipped } = readJapaneseTable(values[1], (day) => topics.get(day) ?? "");
  return { kanji: table.kanji, words, skipped: [...table.skipped, ...skipped], ready: true };
}
