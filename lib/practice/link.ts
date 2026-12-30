// 실전 문제의 단어를 단어장에서 찾는다 (명세서 6.5).
import type { Word } from "@/lib/words/rules";
import type { PracticeHistory } from "./history";
import { promptOf, type Question } from "./rules";

/** 비교할 모양. 괄호와 A, B 같은 자리, 기호는 보지 않는다. */
const plain = (text: string): string =>
  text.replace(/\([^)]*\)/g, " ").replace(/\b[AB]\b/g, " ").toLowerCase().replace(/[^a-z]+/g, " ").trim();

/** 문장에서 바뀐 어미를 되돌린 모양들. 앞의 것부터 찾는다. */
function basesOf(text: string): string[] {
  const word = plain(text);
  const bases = [word];
  const add = (ending: RegExp, ...others: string[]) => {
    if (ending.test(word)) bases.push(...others.map((other) => word.replace(ending, other)));
  };
  add(/ies$/, "y");
  add(/ied$/, "y");
  add(/(?<=[^s])s$/, "");
  add(/es$/, "");
  add(/ed$/, "", "e");
  add(/ing$/, "", "e");
  // planned, planning
  add(/([b-df-hj-np-tv-z])\1(?:ed|ing)$/, "$1");
  return bases.filter((each) => each.length > 1);
}

export type WordFinder = (text: string) => Word | null;

/** 낱말이나 표현을 단어장에서 찾는 함수를 만든다. 보관한 단어는 찾지 않는다. */
export function createWordFinder(words: readonly Word[]): WordFinder {
  const byText = new Map<string, Word>();
  for (const word of words) {
    const key = plain(word.word);
    // 같은 철자가 여럿이면 앞 책의 것을 쓴다.
    if (key && !word.archived && !byText.has(key)) byText.set(key, word);
  }
  return (text) => {
    for (const base of basesOf(text)) {
      const found = byText.get(base);
      if (found) return found;
    }
    return null;
  };
}

/** 뜻을 알아야 푸는 문제에서 알아야 할 말. 문법 문제면 null */
export function askedWord({ kind, options, answer, text }: Question): string | null {
  if (kind === "part7") return promptOf(text)?.target ?? null;
  return kind === "vocab" || kind === "part6" ? options[answer] : null;
}

/** 실전 문제에서 뜻을 몰라 틀리거나 찍은 단어와 그 시각. 그 뒤에 단어 시험으로 답했는지는 부르는 쪽이 본다. */
export function missedInPractice(
  questions: readonly Question[], history: PracticeHistory, find: WordFinder,
): ReadonlyMap<string, number> {
  const missed = new Map<string, number>();
  for (const question of questions) {
    const study = history.get(question.question_id);
    // 틀린 뒤 두 번 맞힌 문제는 뜻을 안 것으로 본다.
    const wrong = study?.retry ? study.tries.findLast(({ correct }) => !correct) : undefined;
    // 까닭을 골랐으면 그것을 따른다. 문법 문제라도 단어를 몰랐으면 답이 된 단어를 배우고, 잘못 본 것이면 배울 단어가 없다.
    const asked = wrong && (wrong.cause === "word"
      ? askedWord(question) ?? question.options[question.answer]
      : wrong.cause ? null : askedWord(question));
    const word = asked && find(asked);
    if (word) missed.set(word.word_id, Math.max(wrong.time, missed.get(word.word_id) ?? 0));
  }
  return missed;
}
