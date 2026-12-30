// 기록을 보고 단어마다 알맞은 문제를 내게 한다 (명세서 5.1, 5.2).
import type { Coach } from "@/lib/quiz/session";
import { placesOf } from "@/lib/words/places";
import type { Word } from "@/lib/words/rules";
import { shuffle, type Random } from "@/lib/quiz/random";
import type { History } from "./history";
import { levelOf } from "./memory";
import { NO_PROOF, type Proof } from "./proof";

/** 뜻이나 철자로 단어를 찾는 표. 기록에는 고른 보기의 글자만 남아 있다. */
function byAnswer(words: readonly Word[]): ReadonlyMap<string, string> {
  const ids = new Map<string, string>();
  for (const word of words) {
    for (const text of [word.word, ...placesOf(word).map(({ meaning }) => meaning)]) {
      if (!ids.has(text)) ids.set(text, word.word_id);
    }
  }
  return ids;
}

export function createCoach(history: History, words: readonly Word[], { doubts }: Proof = NO_PROOF): Coach {
  let answers: ReadonlyMap<string, string> | null = null;
  /** 이 단어를 틀렸을 때 고른 보기들. 최근 것부터 */
  const picked = (id: string, test: (q_type: string) => boolean): string[] => {
    const study = history.get(id);
    if (!study || study.wrongs === 0) return [];
    return [...study.logs.values()]
      .filter(({ attempt, correct, q_type, user_answer }) => attempt === 1 && !correct && test(q_type) && user_answer !== "")
      .sort((a, b) => (a.answered_at < b.answered_at ? 1 : -1))
      .map(({ user_answer }) => user_answer);
  };
  return {
    checking: (id) => doubts.get(id)?.type ?? null,
    unread: (id) => doubts.get(id)?.unread ?? false,
    misread: (id) => [...new Set(picked(id, (q_type) => q_type === "ja_read"))],
    stageOf: (id) => {
      const study = history.get(id);
      if (!study) return "new";
      return levelOf(study.schedule) === "short" ? "learning" : "known";
    },
    confusedWith: (id) => {
      const texts = picked(id, (q_type) => q_type !== "type" && q_type !== "ja_read");
      if (texts.length === 0) return [];
      answers ??= byAnswer(words);
      return [...new Set(texts.flatMap((text) => answers!.get(text) ?? []))].filter((each) => each !== id);
    },
  };
}

/**
 * 고른 범위에서 count개를 고른다. 0이면 모두다. 같은 범위를 여러 번 풀어도 본 단어만 되풀이하지 않게,
 * 안 본 단어, 복습일이 된 단어, 나머지, 오늘 이미 본 단어 순서로 고른다. 묶음 안에서는 섞는다.
 */
export function chooseFrom(
  chosen: readonly Word[], count: number, history: History, today: string, random: Random,
): Word[] {
  const rank = ({ word_id }: Word): number => {
    const study = history.get(word_id);
    if (!study) return 0;
    if (study.tries.some(({ day, isImport }) => day === today && !isImport)) return 3;
    return study.schedule.due <= today ? 1 : 2;
  };
  const groups = Map.groupBy(chosen, rank);
  const inOrder = [0, 1, 2, 3].flatMap((each) => shuffle(groups.get(each) ?? [], random));
  return count > 0 ? inOrder.slice(0, count) : inOrder;
}
