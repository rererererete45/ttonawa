// 여러 책에 있는 같은 단어를 한 단어로 다룬다 (명세서 3.3).
// 시트에는 책마다 한 줄씩 교재 그대로 두고, 화면에서만 합친다. 그래야 같은 단어의 기록이 갈라지지 않는다.
import { isAddedName } from "@/lib/added";
import { sensesOf } from "./compare";
import type { Book, Place, Word } from "./rules";

/** 다른 책과 철자가 같으면 따로 두지 않고 합치는 책. 비밀과외와 시트에 더한 교재다. A~C책은 원본대로 둔다. */
const isFolded = ({ book }: Word): boolean => book === "E" || isAddedName(book);

/** `turnout`과 `turn out`은 다른 단어라 띄어쓰기를 남긴다. 괄호와 `+명사` 같은 설명은 보지 않는다. */
const headwordOf = (word: string): string =>
  word.toLowerCase().replace(/\([^)]*\)/g, " ").replace(/[^a-z0-9]+/g, " ").trim() || word.normalize("NFC").trim();

const toPlace = ({ book, day, no, pos, meaning }: Place): Place => ({ book, day, no, pos, meaning });

/** 단어가 나오는 자리를 모두. 맨 앞은 단어의 번호가 가리키는 자리다. */
export const placesOf = (word: Word): readonly Place[] =>
  word.also ? [word, ...word.also] : [word];

/** 그 자리의 책에서 본 단어. 뜻과 품사가 그 책의 것으로 바뀌고, 번호와 기록은 그대로다. */
export function seenAt(word: Word, place: Place): Word {
  const places = placesOf(word);
  if (place === places[0]) return word;
  return { ...word, ...toPlace(place), also: places.filter((each) => each !== place).map(toPlace) };
}

/** 고른 책에 있으면 그 책에서 본 단어. 여러 자리면 앞의 것이고, 없으면 그대로다. */
export function seenIn(word: Word, books: readonly Book[] | null): Word {
  const place = books && placesOf(word).find(({ book }) => books.includes(book));
  return place ? seenAt(word, place) : word;
}

/** 뜻이 가장 많이 겹치는 단어. 보관한 단어는 다른 것이 없을 때만 고른다. */
function closest(candidates: readonly number[], kept: readonly Word[], meaning: string): number {
  const senses = sensesOf(meaning);
  const score = (index: number) => {
    const { archived } = kept[index];
    const shared = placesOf(kept[index]).flatMap((place) => [...sensesOf(place.meaning)]);
    return (archived ? 0 : 1000) + new Set(shared.filter((sense) => senses.has(sense))).size;
  };
  return candidates.reduce((best, index) => (score(index) > score(best) ? index : best));
}

/** 시트에서 읽은 순서(책, Day, 번호)대로 넘겨야 어느 기기에서나 같은 단어에 합친다. */
export function foldWords(words: readonly Word[]): readonly Word[] {
  if (!words.some(isFolded)) return words;
  const kept: Word[] = [];
  const byHeadword = new Map<string, number[]>();
  const keep = (word: Word) => {
    const key = headwordOf(word.word);
    byHeadword.set(key, [...(byHeadword.get(key) ?? []), kept.push(word) - 1]);
  };
  for (const word of words) if (!isFolded(word)) keep(word);
  for (const word of words) {
    if (!isFolded(word)) continue;
    const same = byHeadword.get(headwordOf(word.word));
    if (!same) keep(word);
    // 보관한 줄은 합치지 않는다. 앞의 단어는 그대로 나온다.
    else if (!word.archived) {
      const index = closest(same, kept, word.meaning);
      kept[index] = { ...kept[index], also: [...(kept[index].also ?? []), toPlace(word)] };
    }
  }
  return kept;
}

/** 다른 책에 적힌 뜻 가운데, 지금 보이는 뜻에 없는 것이 있는 것만 */
export function otherMeanings(word: Word): { book: Book; meaning: string }[] {
  const shown = sensesOf(word.meaning);
  const found: { book: Book; meaning: string }[] = [];
  for (const { book, meaning } of word.also ?? []) {
    const senses = [...sensesOf(meaning)];
    if (senses.every((sense) => shown.has(sense))) continue;
    for (const sense of senses) shown.add(sense);
    found.push({ book, meaning });
  }
  return found;
}
