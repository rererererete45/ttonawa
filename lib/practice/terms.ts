// 해설의 어휘를 내 단어장의 단어로 바꾼다 (명세서 5.7).
import type { NewWord } from "@/lib/words/rules";
import { sourceOf, type Question, type Term } from "./rules";

/** 내 단어장에서 이 단어들을 모아 볼 때 쓰는 주제 */
export const TERM_TOPIC = "실전 문제";

const MARKS: [RegExp, string][] = [
  [/\bv\.|\(동\)/, "동사"], [/\bn\.|\(명\)/, "명사"], [/\ba(?:dj)?\.|\(형\)/, "형용사"], [/\bad(?:v)?\.|\(부\)/, "부사"],
];
/** `뛰어난`, `빠른`, `합리적인`처럼 꾸미는 말의 끝. `제한`, `할인` 같은 명사는 넣지 않는다. */
const MODIFIER = /(?:[난른린런찬춘던운은는된쁜란킨온낸친띤]|있을|[려어해아혀빠처워]진|적 ?인|중인|(?<!정)의|(?<![제권기상하시])한)$/;

/**
 * 원본에 품사가 없어, 뜻에 적힌 표시나 뜻의 끝으로 짐작한다. 단어장에 있는 어휘로 재 보니 열에 아홉은 맞았다.
 * 틀리면 단어장에서 고칠 수 있다.
 */
export function guessPos({ text, meaning }: Pick<Term, "text" | "meaning">): string {
  if (/\s/.test(text.trim())) return "숙어";
  const marked = MARKS.filter(([mark]) => mark.test(meaning)).map(([, pos]) => pos);
  if (marked.length > 0) return marked.join(", ");
  const [first] = meaning.replace(/\([^)]*\)/g, "").split(/[,;/]/).map((each) => each.trim());
  if (/다$/.test(first)) return "동사";
  if (MODIFIER.test(first)) return "형용사";
  if (/ly$/.test(text) || /(?:하게|히|으로|에)$/.test(first)) return first.startsWith("~") ? "전치사" : "부사";
  return first.startsWith("~") ? "전치사" : "명사";
}

export const toNewWord = (term: Term, { question_id }: Pick<Question, "question_id">): NewWord => ({
  word: term.text,
  pos: guessPos(term),
  meaning: term.meaning,
  topic: TERM_TOPIC,
  memo: `${sourceOf(question_id)}의 해설`,
});
