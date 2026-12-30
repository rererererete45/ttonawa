import type { WordStudy } from "@/lib/study/history";
import { LEVELS, masteryOf } from "@/lib/study/memory";
import { daysBetween } from "@/lib/time";

/** `하루 이상, 3일 뒤 복습`처럼 얼마나 외웠고 언제 다시 볼지 */
export function progressOf(study: WordStudy | undefined, today: string | null): string {
  if (!study || !today) return "아직 안 봤어요";
  const label = LEVELS.find(({ key }) => key === masteryOf(study))!.label;
  const away = daysBetween(today, study.schedule.due);
  return `${label}, ${away <= 0 ? "오늘 복습" : `${away}일 뒤 복습`}`;
}
