import type { CSSProperties } from "react";
import { scoreOf, type Exam, type PartScore } from "@/lib/listening/exam";
import { dayLabel, kstDay } from "@/lib/time";

export const PART_NAMES = { 1: "사진 묘사", 2: "질의응답", 3: "대화", 4: "담화" } as const;
/** `345~420점`. LC 전체를 말하기에 모자라면 null */
export function scoreText(parts: readonly PartScore[]): string | null {
  const range = scoreOf(parts);
  return range && `${range[0]}~${range[1]}점`;
}

/** 한 번에 보이는 시험의 수 */
const SHOWN = 10;

/** 지난 시험들. 막대는 맞힌 비율이다. */
export function ScoreRows({ exams, named = false }: { exams: readonly Exam[]; named?: boolean }) {
  return (
    <ul className="topics">
      {exams.slice(0, SHOWN).map(({ id, form, time, right, total, parts }) => (
        <li key={id}>
          <span>
            {named && `${form === "lc" ? "LC" : `Part ${form}`}, `}
            {dayLabel(kstDay(time))}
          </span>
          <span>
            <b>{scoreText(parts) ?? `${Math.round((right / total) * 100)}%`}</b> {total}문제 중 {right}
          </span>
          <i style={{ "--length": right / total } as CSSProperties} aria-hidden="true" />
        </li>
      ))}
    </ul>
  );
}
