// 한자 화면에서 쓰는 계산. 화면 코드와 떼어 두어 따로 시험한다.
import type { History } from "@/lib/study/history";
import { masteryOf, type Level } from "@/lib/study/memory";
import type { Word } from "@/lib/words/rules";
import { kanjiIn, type Kanji } from "./rules";

/** 한자마다 그 한자로 배우는 단어. words의 순서를 지킨다. */
export const wordsByHead = (words: readonly Word[]): ReadonlyMap<string, readonly Word[]> =>
  Map.groupBy(words.filter(({ archived }) => !archived), ({ ja }) => ja!.kanji);

/** 그 한자가 들었지만 다른 한자로 배우는 단어 */
export const alsoIn = (words: readonly Word[], kanji: string): Word[] =>
  words.filter(({ archived, word, ja }) => !archived && ja!.kanji !== kanji && kanjiIn(word).includes(kanji));

/** 외운 정도. 배울 단어 가운데 가장 덜 외운 것을 따르고, 하나라도 안 봤으면 아직 모른다. */
export function levelOfKanji(own: readonly Word[], history: History): Level | "unseen" {
  const levels = own.map(({ word_id }) => {
    const study = history.get(word_id);
    return study ? masteryOf(study) : "unseen";
  });
  return (["unseen", "short", "middle"] as const).find((each) => levels.includes(each)) ?? (levels.length > 0 ? "long" : "unseen");
}

const plain = (text: string) => text.normalize("NFC").replace(/\s+/g, "").toLowerCase();
const toHiragana = (text: string) => text.replace(/[ァ-ヶ]/g, (each) => String.fromCharCode(each.charCodeAt(0) - 0x60));

/** 한자, 한국어 뜻과 음(필 발), 읽기, 단어와 그 뜻에서 찾는다. 한자 자체가 맞은 것이 앞에 온다. */
export function searchKanji(
  kanji: readonly Kanji[], byHead: ReadonlyMap<string, readonly Word[]>, text: string,
): Kanji[] {
  const query = toHiragana(plain(text));
  if (!query) return [];
  const rank = ({ kanji: each, hun, eum, kun, on }: Kanji): number => {
    if (query.includes(each)) return 0;
    if ([eum, plain(hun + eum), on, kun.replace(/[()]/g, "")].includes(query)) return 1;
    if (plain(hun).includes(query)) return 2;
    const found = (byHead.get(each) ?? []).some(({ word, meaning, ja }) =>
      word.includes(query) || ja!.reading.startsWith(query) || plain(meaning).includes(query));
    return found ? 3 : 4;
  };
  return kanji
    .map((each) => ({ each, at: rank(each) }))
    .filter(({ at }) => at < 4)
    .sort((a, b) => a.at - b.at)
    .map(({ each }) => each);
}

/** 단어에서 찾는다. 단어나 읽기, 뜻이 그대로 맞은 것, 그것으로 시작하는 것, 뜻에 든 것 순서다. */
export function searchWords(words: readonly Word[], text: string): Word[] {
  const query = toHiragana(plain(text));
  if (!query) return [];
  const rank = ({ word, meaning, ja, archived }: Word): number => {
    if (archived) return 3;
    const [written, read] = [toHiragana(word), toHiragana(ja!.reading)];
    if (written === query || read === query || meaning.split(",").some((sense) => plain(sense) === query)) return 0;
    if (written.startsWith(query) || read.startsWith(query)) return 1;
    return written.includes(query) || plain(meaning).includes(query) ? 2 : 3;
  };
  return words
    .map((each) => ({ each, at: rank(each) }))
    .filter(({ at }) => at < 3)
    .sort((a, b) => a.at - b.at)
    .map(({ each }) => each);
}
