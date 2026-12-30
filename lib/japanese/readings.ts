// 읽기 문제의 틀린 보기를 만든다 (명세서 5.9). 아무 읽기나 늘어놓으면 모양만 보고 고를 수 있어,
// 한국 사람이 실제로 헷갈리는 읽기를 만든다.
import { shuffle, type Random } from "@/lib/quiz/random";
import type { Word } from "@/lib/words/rules";
import { isKana, parseRuby, readingOf, type Kanji, type Segment } from "./rules";

const VOICED = pairs("かが きぎ くぐ けげ こご さざ しじ すず せぜ そぞ ただ ちじ つず てで とど はば ひび ふぶ へべ ほぼ");
const HALF = pairs("はぱ ひぴ ふぷ へぺ ほぽ ばぱ びぴ ぶぷ べぺ ぼぽ");
/** 뒤에 う를 붙이면 길어지는 소리. しょ는 しょう가 되지만, がつ는 がつう가 되지 않는다. */
const SHORT = /^[おこそとのほもよろごぞどぼぽくすつふゆ]$|[ゅょ]$/;

function pairs(text: string): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, string[]>();
  for (const [a, b] of text.split(" ")) {
    map.set(a, [...(map.get(a) ?? []), b]);
    map.set(b, [...(map.get(b) ?? []), a]);
  }
  return map;
}

/** 길고 짧은 소리, 맑고 흐린 소리, 받침처럼 끊는 소리를 하나 바꾼 것 */
export function soundalikes(reading: string, isLast: boolean): string[] {
  const [first, rest] = [reading[0], reading.slice(1)];
  const found = [...(VOICED.get(first) ?? []), ...(HALF.get(first) ?? [])].map((each) => each + rest);
  if (reading.length > 1 && reading.endsWith("う")) found.push(reading.slice(0, -1));
  else if (SHORT.test(reading)) found.push(`${reading}う`);
  if (/[えけせてねへめれげぜでべぺ]い$/.test(reading)) found.push(reading.slice(0, -1));
  if (reading.includes("ょ")) found.push(reading.replace("ょ", "ゅ"));
  if (reading.includes("ゅ")) found.push(reading.replace("ゅ", "ょ"));
  if (reading.length > 1 && reading.endsWith("っ")) found.push(`${reading.slice(0, -1)}つ`, `${reading.slice(0, -1)}く`);
  if (!isLast && reading.length > 1 && /[つくちき]$/.test(reading)) found.push(`${reading.slice(0, -1)}っ`);
  return found;
}

/** 일본어에 있을 수 있는 소리의 이음인가. っ 뒤에는 か, さ, た, ぱ행만 온다. */
const isPossible = (reading: string) => isKana(reading) && !/^[んっゃゅょ]|っ(?![かきくけこさしすせそたちつてとぱぴぷぺぽ])|うう/.test(reading);

/** 가나만 남기고 한자의 자리를 비운 틀. `憎む`과 `悩む`는 둘 다 `_む`다. */
const frameOf = (segments: readonly Segment[]) => segments.map(({ text, reading }) => (reading ? "_" : text)).join("");
const segmentsOf = (word: Word) => parseRuby(word.ja!.ruby) ?? [];

export interface ReadingSource {
  /** 한자마다, 한자가 둘 이상인 낱말에서 읽는 방법 모두 */
  ways: ReadonlyMap<string, ReadonlySet<string>>;
  /** 한국어 음이 같은 한자들의 음독. 정: せい, てい, じょう, しょう… */
  sameSound: ReadonlyMap<string, readonly string[]>;
  kanji: ReadonlyMap<string, Kanji>;
  /** 틀이 같은 낱말 */
  frames: ReadonlyMap<string, readonly Word[]>;
}

export function createReadingSource(words: readonly Word[], kanji: readonly Kanji[]): ReadingSource {
  const ways = new Map<string, Set<string>>();
  const frames = new Map<string, Word[]>();
  for (const word of words) {
    if (word.archived) continue;
    const segments = segmentsOf(word);
    const isCompound = segments.filter(({ reading }) => reading).length > 1;
    for (const { text, reading } of segments) {
      if (isCompound && reading && text.length === 1) ways.set(text, (ways.get(text) ?? new Set()).add(reading));
    }
    const frame = frameOf(segments);
    const list = frames.get(frame);
    if (list) list.push(word);
    else frames.set(frame, [word]);
  }
  return {
    ways, frames,
    kanji: new Map(kanji.map((each) => [each.kanji, each])),
    sameSound: new Map(
      [...Map.groupBy(kanji.filter(({ on }) => isKana(on)), ({ eum }) => eum)]
        .map(([eum, list]) => [eum, [...new Set(list.map(({ on }) => on))]]),
    ),
  };
}

/** 길이가 비슷한 것만. 하나만 길거나 짧으면 눈에 띈다. */
const stemOf = (kun: string) => kun.replace(/\(.*/, "");
const isNear = (a: string, b: string, most = 1) => Math.abs(a.length - b.length) <= most;

/** 한자 하나의 자리에 대신 넣을 읽기. 헷갈리는 까닭마다 묶는다. */
function swapsFor({ text, reading }: Segment, isLast: boolean, source: ReadingSource): string[][] {
  const now = reading!;
  const known = source.kanji.get(text);
  const onOf = (each: string) => source.kanji.get(each)?.on ?? "";
  return [
    // 훈독은 소리를 조금 바꾸면 말이 되지 않아 한눈에 틀린 것을 안다. 음독일 때만 바꾼다.
    known && now === stemOf(known.kun) ? [] : soundalikes(now, isLast),
    // 한국어로는 음이 같아서 섞이는 읽기
    (known && source.sameSound.get(known.eum)) ?? [],
    // 이 한자를 다른 낱말에서 읽는 방법. 음독 자리에 훈독이 오면 금방 티가 난다.
    [...(source.ways.get(text) ?? [])].filter((each) => !known || now === stemOf(known.kun) || each !== stemOf(known.kun)),
    // 모양이 닮은 한자의 읽기
    [...(known?.alike ?? "")].map(onOf),
  ].map((list) => [...new Set(list)].filter((each) => isKana(each) && each !== now && isNear(each, now)));
}

/**
 * 틀린 읽기 count개. 먼저 전에 잘못 골랐던 읽기를 넣는다.
 * 한자가 여럿이면 하나의 읽기만 바꾸고, 하나뿐이면 틀이 같은 다른 낱말의 읽기를 쓴다.
 */
export function misreadings(
  word: Word, count: number, source: ReadingSource, random: Random, misread: readonly string[] = [],
): string[] {
  const { reading, also, kanji } = word.ja!;
  const right = new Set([reading, ...also]);
  const found = new Set<string>();
  const add = (each: string | undefined) => {
    if (each && found.size < count && !right.has(each) && isPossible(each)) found.add(each);
  };
  misread.slice(0, 2).forEach(add);

  const segments = segmentsOf(word);
  const spots = segments.flatMap(({ reading: each }, index) => (each ? [index] : []));
  const put = (at: number, next: string) =>
    readingOf(segments.map((each, index) => (index === at ? { ...each, reading: next } : each)));

  if (spots.length === 1) {
    const at = spots[0];
    const alike = source.kanji.get(segments[at].text)?.alike ?? "";
    const peers = shuffle(source.frames.get(frameOf(segments)) ?? [], random).filter(
      ({ word_id, ja }) => word_id !== word.word_id && (!kanji || ja!.kanji !== kanji) && isNear(ja!.reading, reading),
    );
    const looks = (each: Word) => [...each.word].some((letter) => alike.includes(letter));
    peers.filter(looks).slice(0, 2).forEach(({ ja }) => add(ja!.reading));
    if (source.kanji.get(segments[at].text)?.on === segments[at].reading) {
      shuffle(soundalikes(segments[at].reading!, true), random).slice(0, 1).forEach((each) => add(put(at, each)));
    }
    peers.forEach(({ ja }) => add(ja!.reading));
    // 틀이 드문 낱말은 다른 훈독을 이 자리에 넣는다.
    if (found.size < count) {
      const stems = [...source.kanji.values()].flatMap(({ kun }) => stemOf(kun) || []);
      shuffle(stems.filter((each) => isNear(each, segments[at].reading!, 0)), random).forEach((each) => add(put(at, each)));
    }
    return [...found];
  }

  // 까닭마다 하나씩 돌아가며 고른다. 한 가지 방법으로만 틀리게 만들면 요령이 생긴다.
  const swaps = spots.map((at) => swapsFor(segments[at], at === spots.at(-1), source).map((list) => shuffle(list, random)));
  const groups = shuffle(swaps.flatMap((lists, index) => lists.map((list) => list.map((each) => put(spots[index], each)))), random);
  for (let turn = 0; found.size < count && groups.some((group) => group.length > turn); turn += 1) {
    groups.forEach((group) => add(group[turn]));
  }
  // 모자라면 앞의 두 글자를 함께 바꾼다.
  const [firsts, seconds] = [swaps[0].flat(), swaps[1].flat()];
  for (const first of firsts) {
    for (const second of seconds) {
      if (found.size === count) return [...found];
      add(readingOf(segments.map((each, index) => (index === spots[0] ? { ...each, reading: first } : index === spots[1] ? { ...each, reading: second } : each))));
    }
  }
  // 그래도 모자라면 틀이 같은 낱말의 읽기를 쓴다. 같은 한자가 든 낱말이 먼저다.
  const peers = shuffle(source.frames.get(frameOf(segments)) ?? [], random).filter(({ ja }) => isNear(ja!.reading, reading));
  const shares = (each: Word) => [...each.word].some((letter) => word.word.includes(letter));
  for (const { ja } of [...peers.filter(shares), ...peers]) {
    if (found.size === count) break;
    add(ja!.reading);
  }
  // 표에 없는 한자로만 된 낱말(馴れ馴れしい)은 바꿀 것도 틀이 같은 낱말도 없다. 끝이 같은 낱말의 읽기를 쓴다.
  if (found.size < count) {
    const ending = reading.slice(-2);
    const endings = [...source.frames.values()].flat().filter(({ ja }) => ja!.reading.endsWith(ending) && isNear(ja!.reading, reading));
    shuffle(endings, random).forEach(({ ja }) => add(ja!.reading));
  }
  return [...found];
}
