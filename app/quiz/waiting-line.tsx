import type { CSSProperties } from "react";
import type { Session } from "@/lib/quiz/session";

/** 좁은 화면 한 줄에 들어가는 수 */
const SHOWN = 14;

/**
 * 남은 문제를 동그라미 줄로 보여 준다. 틀리면 맨 앞의 동그라미가 뒤로 옮겨 간다 (명세서 11장).
 * 자리를 transform으로 정하므로 같은 단어의 동그라미가 제자리에서 새 자리로 움직인다.
 */
export function WaitingLine({ session: { question, queue, phase } }: { session: Session }) {
  // 틀린 단어는 이미 줄에 다시 들어가 있다.
  const current = question && phase !== "wrong" ? [{ word: question.word, missed: question.again }] : [];
  const line = [
    ...current,
    ...queue.map(({ word, missedAt }) => ({ word, missed: missedAt !== null })),
  ];
  const left = line.length - (phase === "right" ? 1 : 0);
  return (
    <div className="waiting">
      <div className="dots" aria-hidden="true">
        {line.slice(0, SHOWN).map(({ word, missed }, index) => (
          <span
            key={word.word_id}
            data-now={word.word_id === question?.word.word_id}
            data-missed={missed}
            style={{ "--at": index } as CSSProperties}
          />
        ))}
      </div>
      <p>남은 단어 {left}개</p>
    </div>
  );
}
