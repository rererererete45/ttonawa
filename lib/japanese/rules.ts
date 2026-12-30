// 일본어 한자와 낱말의 모양 (명세서 3.6). 화면에서도 쓸 수 있게 서버 코드를 넣지 않는다.
import type { Word } from "@/lib/words/rules";

/** 한자 원본이 나눈 날수 */
export const COURSE_DAYS = 30;

/** 쉬운 급수부터 */
export const JLPT_LEVELS = ["N5", "N4", "N3", "N2", "N1"] as const;
export type JlptLevel = (typeof JLPT_LEVELS)[number];
/** 커리큘럼의 단계가 되는 단어장. 이 순서로 한다. 한자는 상용한자 2,136자로 배우는 단어다. */
export const DECKS = [...JLPT_LEVELS, "kanji"] as const;
export type Deck = (typeof DECKS)[number];
export const DECK_NAMES: Record<Deck, string> = { N5: "N5", N4: "N4", N3: "N3", N2: "N2", N1: "N1", kanji: "한자" };

export interface Kanji {
  kanji: string;
  /** 몇 일차에 배우는가 */
  day: number;
  no: number;
  /** JLPT 급수. `N5·N4` */
  level: string;
  /** 그날의 주제 */
  topic: string;
  /** 한국어 뜻과 음. `필`과 `발` */
  hun: string;
  eum: string;
  /** 대표 훈독과 음독. 없으면 비어 있다. */
  kun: string;
  on: string;
  /** 모양이 닮아 헷갈리기 쉬운 한자를 이어 적은 것 */
  alike: string;
  note: string;
}

export interface SkippedLine {
  tab: "kanji" | "japanese" | "jlpt";
  row: number;
  problem: string;
}

/** GET /api/japanese의 응답 */
export interface JapaneseResponse {
  kanji: Kanji[];
  words: Word[];
  skipped: SkippedLine[];
  /** 시트에 kanji와 japanese 탭이 모두 있는가. jlpt 탭은 없어도 된다. */
  ready: boolean;
}

/** 낱말을 읽는 단위로 나눈 조각. 가나는 reading이 없다. */
export interface Segment {
  text: string;
  reading: string | null;
}

const LEADING_KANA = /^[\p{Script=Hiragana}\p{Script=Katakana}ー~〜]+/u;
export const isKana = (text: string): boolean => /^[\p{Script=Hiragana}\p{Script=Katakana}ー]+$/u.test(text);

/** `天[あま]の川[がわ]`를 `天 あま`, `の`, `川 がわ`로 나눈다. 모양이 다르면 null */
export function parseRuby(ruby: string): Segment[] | null {
  const segments: Segment[] = [];
  let rest = ruby;
  while (rest) {
    const [whole, text, reading] = /^([^[\]]+)(?:\[([^[\]]+)\])?/.exec(rest) ?? [];
    if (!whole) return null;
    rest = rest.slice(whole.length);
    const [kana = ""] = LEADING_KANA.exec(text) ?? [];
    if (kana) segments.push({ text: kana, reading: null });
    const base = text.slice(kana.length);
    // 읽기가 붙지 않은 한자나, 가나에 붙은 읽기는 잘못 적은 것이다.
    if (base ? !reading || !isKana(reading) : reading) return null;
    if (base) segments.push({ text: base, reading });
  }
  return segments;
}

export const readingOf = (segments: readonly Segment[]): string =>
  segments.map(({ text, reading }) => reading ?? text).join("");

const HANJA = /\p{Script=Han}/u;
/** 낱말에 든 한자. 겹친 것은 한 번만 */
export const kanjiIn = (word: string): string[] => [...new Set([...word].filter((each) => HANJA.test(each) && each !== "々"))];

/** 낱말 첫머리의 ㄹ과 ㄴ은 한국어에서 바뀐다. 料理는 료리가 아니라 요리다. */
function atStart(syllable: string): string {
  const code = syllable.charCodeAt(0) - 0xac00;
  if (!(code >= 0 && code < 11_172)) return syllable;
  const [lead, vowel, tail] = [Math.floor(code / 588), Math.floor((code % 588) / 28), code % 28];
  const isSoft = [2, 3, 6, 7, 12, 17, 20].includes(vowel);
  const next = lead === 5 ? (isSoft ? 11 : 2) : lead === 2 && [6, 12, 17, 20].includes(vowel) ? 11 : lead;
  return String.fromCharCode(0xac00 + next * 588 + vowel * 28 + tail);
}

/** 한자마다의 한국어 음을 이어 읽은 것. 発言이면 발언. 가나나 모르는 한자가 들었으면 null */
export function hanjaReading(word: string, eumOf: (kanji: string) => string | undefined): string | null {
  const sounds = [...word].map(eumOf);
  if (sounds.length < 2 || sounds.includes(undefined)) return null;
  const [first, ...rest] = sounds as string[];
  return atStart(first) + rest.join("");
}
