// 추천에 쓰는 숫자는 모두 여기에 둔다 (명세서 6장). 2주 쓴 뒤 조정한다.

/** FSRS가 목표로 하는 기억률. 이 아래로 내려갈 때쯤 다시 낸다. */
export const TARGET_RETENTION = 0.9;
/** 가장 긴 복습 간격(일). ts-fsrs의 기본값과 같다. */
export const MAX_INTERVAL_DAYS = 36_500;

/** 우선순위 = 0.5 × 망각 + 0.3 × 오답 + 0.2 × 약점 */
export const WEIGHTS = { forgetting: 0.5, misses: 0.3, topic: 0.2 } as const;
/** 오답과 약점을 셀 기간. 오늘을 넣어 센다. */
export const RECENT_DAYS = 30;
/** 기록이 적은 단어의 오답률이 0%나 100%로 튀지 않게 더하는 수 */
export const SMOOTHING = { wrongs: 1, attempts: 2 } as const;

/** 하루 몫 가운데 복습의 비율(%). 나머지는 새 단어다. */
export const REVIEW_PERCENT = 70;
/** 밀린 복습이 이보다 많으면 새 단어를 내지 않는다. */
export const MAX_OVERDUE = 100;
