// 일본어 낱말로 문제를 만든다 (명세서 5.9).
import { OPTION_COUNT, type Entry, type Pool } from "@/lib/quiz/pool";
import { shuffle, type Random } from "@/lib/quiz/random";
import { pickFrom, type Coach, type Course, type QuestionType, type Stage } from "@/lib/quiz/session";
import type { Word } from "@/lib/words/rules";
import { hanjaReading, isKana, kanjiIn, type Kanji } from "./rules";
import { createReadingSource, misreadings } from "./readings";

/**
 * 한자어는 한국어 음을 알면 뜻이 짐작된다. 어려운 것은 읽기라서 언제나 읽기부터 묻고, 가장 자주 묻는다.
 * 익을수록 읽기에서 한자를, 뜻에서 낱말을 떠올리는 쪽으로 옮긴다.
 */
const MIX: Record<Exclude<Stage, "new">, Partial<Record<QuestionType, number>>> = {
  learning: { ja_read: 3, ja2ko: 2, ko2ja: 1, ja_write: 1, ja_hear: 1 },
  known: { ja_read: 3, ja2ko: 1, ko2ja: 2, ja_write: 2, ja_hear: 2 },
};

const intersects = <T>(a: ReadonlySet<T>, b: ReadonlySet<T>) => [...a].some((each) => b.has(each));

/** 한자를 이어 읽은 한국어 음이 뜻과 같은가. 発言은 발언이라 뜻을 물어도 읽을 줄 아는지 알 수 없다. */
export function isSameInKorean({ word, meaning }: Word, kanji: ReadonlyMap<string, Kanji>): boolean {
  const sound = hanjaReading(word, (each) => kanji.get(each)?.eum);
  return sound !== null && meaning.split(/[,，]/).some((sense) => sense.replace(/\s+/g, "") === sound);
}

interface Lookup {
  byKanji: ReadonlyMap<string, readonly Entry[]>;
  all: readonly Entry[];
}

export function createJapaneseCourse(words: readonly Word[], table: readonly Kanji[]): Course {
  const kanji = new Map(table.map((each) => [each.kanji, each]));
  let source: ReturnType<typeof createReadingSource> | null = null;
  const lookups = new WeakMap<Pool, Lookup>();

  function lookupOf(pool: Pool): Lookup {
    const known = lookups.get(pool);
    if (known) return known;
    const byKanji = new Map<string, Entry[]>();
    const all = [...pool.entries.values()].filter(({ word }) => !word.archived);
    for (const entry of all) {
      for (const each of kanjiIn(entry.word.word)) {
        const list = byKanji.get(each);
        if (list) list.push(entry);
        else byKanji.set(each, [entry]);
      }
    }
    const lookup = { byKanji, all };
    lookups.set(pool, lookup);
    return lookup;
  }

  /** 읽기 보기는 단어장의 낱말이 아니라 지어낸 읽기다. */
  const asOption = (word: Word, reading: string): Word =>
    ({ ...word, word_id: `${word.word_id}:${reading}`, ja: { ...word.ja!, reading } });
  const misread = (word: Word, count: number, random: Random, coach: Coach) =>
    misreadings(word, count, (source ??= createReadingSource(words, table)), random, coach.misread(word.word_id))
      .map((each) => asOption(word, each));

  /**
   * 정답 대신 고를 만한 낱말. 헷갈렸던 것, 닮은 한자가 든 것, 같은 한자가 든 것, 같은 날 배운 것 순서로 채운다.
   * isFar면 뜻에 같은 말이 든 것도 뺀다.
   */
  function others(pool: Pool, answer: Word, type: QuestionType, count: number, random: Random, coach: Coach, isFar: boolean): Word[] {
    const { byKanji, all } = lookupOf(pool);
    const target = pool.entries.get(answer.word_id)!;
    const own = kanjiIn(answer.word);
    const near = (letters: readonly string[]) => letters.flatMap((each) => byKanji.get(each) ?? []);
    // 가나로만 쓰는 낱말 사이에 한자가 섞이면 모양만 보고 고른다.
    const isPeer = ({ word }: Entry) =>
      Math.abs(word.word.length - answer.word.length) <= 1 && isKana(word.word) === isKana(answer.word);
    const samePos = (entry: Entry) => intersects(entry.pos, target.pos);
    const chosen: Entry[] = [];
    const groups: { most: number; list: () => readonly Entry[] }[] = [
      { most: 1, list: () => coach.confusedWith(answer.word_id).flatMap((id) => pool.entries.get(id) ?? []) },
      { most: 2, list: () => near([...own.flatMap((each) => kanji.get(each)?.alike ?? "").join("")]).filter(samePos).filter(isPeer) },
      { most: 2, list: () => near(own).filter(samePos).filter(isPeer) },
      { most: count, list: () => all.filter((entry) => entry.word.day === answer.day && samePos(entry) && isPeer(entry)) },
      { most: count, list: () => all.filter((entry) => samePos(entry) && isPeer(entry)) },
      { most: count, list: () => all },
    ];
    for (const { most, list } of groups) {
      let added = 0;
      for (const entry of shuffle(list(), random)) {
        if (chosen.length === count || added === most) break;
        const { word, senses, stems } = entry;
        const clashes = word.archived || [target, ...chosen].some((each) => each.word.word === word.word || intersects(each.senses, senses))
          // 소리만 들려주는 문제에서 소리가 같은 낱말은 답이 둘이다.
          || (type === "ja_hear" && word.ja!.reading === answer.ja!.reading)
          || (isFar && intersects(stems, target.stems));
        if (clashes) continue;
        chosen.push(entry);
        added += 1;
      }
      if (chosen.length === count) break;
    }
    return chosen.map(({ word }) => word);
  }

  return {
    pickType({ word, stage, extras, said, checking, unread }, random) {
      // 가나로만 쓰는 낱말에는 물어볼 읽기가 없다. 뜻부터 묻는다.
      const isPlain = isKana(word.word);
      if (isPlain) {
        if (stage === "new" && said.length === 0 && !checking) return "ja2ko";
      } else if (said.length === 0) {
        if (stage === "new" || (checking && unread)) return "ja_read";
      } else {
        const since = said.slice(said.findLastIndex(({ correct }) => !correct) + 1);
        // 읽기를 틀렸으면 다른 모양으로 한 번 보여 준 뒤, 읽기를 꼭 다시 묻는다.
        if (said.at(-1)!.q_type !== "ja_read" && !since.some(({ q_type }) => q_type === "ja_read")) return "ja_read";
      }
      const last = said.at(-1)?.q_type ?? checking;
      const mix = { ...MIX[last || stage === "new" ? "learning" : stage] };
      if (last) delete mix[last];
      if (!extras.hear) delete mix.ja_hear;
      if (isPlain) {
        delete mix.ja_read;
        delete mix.ja_write;
      } else if (isSameInKorean(word, kanji)) delete mix.ja2ko;
      return pickFrom(mix, random);
    },
    options: (pool, word, type, random, coach) => shuffle(
      [word, ...(type === "ja_read"
        ? misread(word, OPTION_COUNT - 1, random, coach)
        : others(pool, word, type, OPTION_COUNT - 1, random, coach, false))],
      random,
    ),
    trap(pool, word, type, random, coach) {
      const wrong = type === "ja_read"
        ? misread(word, OPTION_COUNT, random, coach)
        : others(pool, word, type, OPTION_COUNT, random, coach, true);
      return wrong.length === OPTION_COUNT ? shuffle(wrong, random) : null;
    },
  };
}
