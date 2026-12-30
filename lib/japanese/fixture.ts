// 테스트용 낱말. 교재를 옮기지 않고 누구나 아는 말로 새로 적었다. 뜻도 짧게 지었다.
import type { Word } from "@/lib/words/rules";
import { parseRuby, readingOf, type Kanji } from "./rules";

export const sampleKanji = (kanji: string, changes: Partial<Kanji> = {}): Kanji => ({
  kanji, day: 1, no: 1, level: "N5·N4", topic: "자연", hun: "뜻", eum: "음", kun: "", on: "", alike: "", note: "", ...changes,
});

/** ruby에서 낱말과 읽기를 만든다. head는 그 낱말로 배우는 한자 */
export function sampleWord(
  no: number, ruby: string, meaning: string, head: string, changes: Partial<Word> & { also?: string[] } = {},
): Word {
  const { also = [], day = 1, ...rest } = changes as Partial<Word> & { also?: string[] };
  const segments = parseRuby(ruby)!;
  return {
    word_id: `J-${String(day).padStart(2, "0")}-${String(no).padStart(3, "0")}`, book: "J", day, no, topic: "자연",
    word: segments.map(({ text }) => text).join(""), pos: "명사", meaning, memo: "", archived: false, updated_at: "",
    ja: { reading: readingOf(segments), ruby, also, kanji: head }, ...rest,
  };
}

export const KANJI: readonly Kanji[] = [
  sampleKanji("山", { no: 1, hun: "메", eum: "산", kun: "やま", on: "さん" }),
  sampleKanji("川", { no: 2, hun: "내", eum: "천", kun: "かわ", on: "せん" }),
  sampleKanji("天", { no: 3, hun: "하늘", eum: "천", kun: "", on: "てん", alike: "夫" }),
  sampleKanji("夫", { no: 4, hun: "지아비", eum: "부", kun: "おっと", on: "ふ", alike: "天" }),
  sampleKanji("富", { no: 5, hun: "부유할", eum: "부", kun: "とみ", on: "ふう" }),
  sampleKanji("才", { no: 6, hun: "재주", eum: "재", kun: "", on: "さい" }),
  sampleKanji("地", { no: 7, hun: "땅", eum: "지", kun: "", on: "ち" }),
  sampleKanji("赤", { no: 8, hun: "붉을", eum: "적", kun: "あか(い)", on: "せき" }),
  sampleKanji("青", { no: 9, hun: "푸를", eum: "청", kun: "あお(い)", on: "せい" }),
  sampleKanji("白", { no: 10, hun: "흰", eum: "백", kun: "しろ(い)", on: "はく" }),
  sampleKanji("黒", { no: 11, hun: "검을", eum: "흑", kun: "くろ(い)", on: "こく" }),
  sampleKanji("料", { day: 2, no: 1, hun: "헤아릴", eum: "료", on: "りょう" }),
  sampleKanji("理", { day: 2, no: 2, hun: "다스릴", eum: "리", on: "り" }),
];

const adjective = { pos: "い형용사" };
export const WORDS: readonly Word[] = [
  sampleWord(1, "山[やま]", "산", "山"),
  sampleWord(2, "火[か]山[ざん]", "화산", "山"),
  sampleWord(3, "川[かわ]", "강", "川"),
  sampleWord(4, "天[てん]才[さい]", "천재", "天"),
  sampleWord(5, "天[てん]地[ち]", "하늘과 땅", "天"),
  sampleWord(6, "夫[おっと]", "남편", "夫"),
  sampleWord(7, "富[とみ]", "재산", "富"),
  sampleWord(8, "土[と]地[ち]", "토지", "地"),
  sampleWord(9, "赤[あか]い", "빨갛다", "赤", adjective),
  sampleWord(10, "青[あお]い", "파랗다", "青", adjective),
  sampleWord(11, "白[しろ]い", "하얗다", "白", adjective),
  sampleWord(12, "黒[くろ]い", "까맣다", "黒", adjective),
  sampleWord(1, "料[りょう]理[り]", "요리", "料", { day: 2 }),
  sampleWord(2, "理[り]科[か]", "이과", "理", { day: 2 }),
];
