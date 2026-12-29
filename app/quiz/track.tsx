import { progressOf, type Progress } from "@/lib/quiz/review";
import type { Session } from "@/lib/quiz/session";

const PARTS: { kind: keyof Progress; label: string }[] = [
  { kind: "clean", label: "한 번에 맞힘" },
  { kind: "recovered", label: "다시 맞힘" },
  { kind: "returning", label: "또 나올 단어" },
  { kind: "fresh", label: "아직 안 푼 단어" },
];

/** 이번 차례의 단어를 상태별로 이은 띠. 맞히면 채워지고, 틀리면 또 나올 몫이 늘어난다. */
export function Track({ session }: { session: Session }) {
  const progress = progressOf(session);
  const left = progress.returning + progress.fresh;
  return (
    <div className="track">
      <div
        className="track-bar"
        role="img"
        aria-label={PARTS.map(({ kind, label }) => `${label} ${progress[kind]}개`).join(", ")}
      >
        {PARTS.map(({ kind }) => (
          <i key={kind} data-kind={kind} style={{ flexGrow: progress[kind] }} />
        ))}
      </div>
      <p>
        <b>{left}개</b> 남음
        {progress.returning > 0 && <span className="returning">{progress.returning}개는 또 나와요</span>}
      </p>
    </div>
  );
}
