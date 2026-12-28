const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 시트에 적는 시각. 예: `2026-12-28T09:00:00.000+09:00` */
export function toKstIso(epochMs: number): string {
  return new Date(epochMs + KST_OFFSET_MS).toISOString().replace("Z", "+09:00");
}
