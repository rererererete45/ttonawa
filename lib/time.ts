const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 시트에 적는 시각. 예: `2026-12-28T09:00:00.000+09:00` */
export function toKstIso(epochMs: number): string {
  return new Date(epochMs + KST_OFFSET_MS).toISOString().replace("Z", "+09:00");
}

/** 한국 시간의 날짜. 자정에 바뀐다. 예: `2026-12-28` */
export const kstDay = (epochMs: number): string => toKstIso(epochMs).slice(0, 10);

const DAY_MS = 24 * 60 * 60 * 1000;
const midnight = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** `2026-12-28`에 며칠을 더한 날짜 */
export const addDays = (day: string, days: number): string =>
  new Date(midnight(day) + days * DAY_MS).toISOString().slice(0, 10);

/** from에서 to까지의 날 수. to가 앞이면 음수 */
export const daysBetween = (from: string, to: string): number =>
  Math.round((midnight(to) - midnight(from)) / DAY_MS);

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** 0이 일요일 */
export const weekdayIndex = (day: string): number => new Date(midnight(day)).getUTCDay();
export const weekdayOf = (day: string): string => WEEKDAYS[weekdayIndex(day)];

/** 화면에 보일 날짜. 예: `12월 28일 (월)` */
export function dayLabel(day: string): string {
  const [, month, date] = day.split("-").map(Number);
  return `${month}월 ${date}일 (${weekdayOf(day)})`;
}
