import type { Word } from "@/lib/words/rules";

/** 문장에서는 끝이 바뀌는 낱말의 끝 글자. 走る는 走りました로, 早い는 早く로 나온다. */
const CHANGING = /[うくぐすつぬぶむるい]$/;

/** 문장을 단어의 앞, 단어, 뒤로 나눈다. 끝이 바뀐 낱말은 바뀌지 않은 데까지만 찾는다. 못 찾으면 모두 앞에 둔다. */
export function spotIn(sentence: string, { word, ja }: Word): [before: string, own: string, after: string] {
  const stem = word.length > 1 ? word.replace(CHANGING, "") : word;
  const kanji = /^\p{Script=Han}+/u.exec(word)?.[0];
  for (const each of [word, stem, ja!.reading, ...(kanji ? [kanji] : [])]) {
    const at = each ? sentence.indexOf(each) : -1;
    if (at >= 0) return [sentence.slice(0, at), each, sentence.slice(at + each.length)];
  }
  return [sentence, "", ""];
}
