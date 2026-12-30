// 추천에 쓰는 숫자는 모두 여기에 둔다 (명세서 6장). 2주 쓴 뒤 조정한다.

/** FSRS가 목표로 하는 기억률. 이 아래로 내려갈 때쯤 다시 낸다. */
export const TARGET_RETENTION = 0.9;
/** 가장 긴 복습 간격(일). ts-fsrs의 기본값과 같다. */
export const MAX_INTERVAL_DAYS = 36_500;

/**
 * 복습일을 흩는 폭. 하루에 많이 본 단어의 복습이 한날에 몰리지 않게, 간격을 이 사이에서 단어마다 다르게 잡는다.
 * 무작위가 아니라 단어 번호로 정하므로 어느 기기에서나 같다. 사흘보다 짧은 간격은 흩지 않는다.
 */
export const SPREAD = { from: 0.85, to: 1.25, least: 3 } as const;

/** 처음 본 단어를 이 안에 맞히면 이미 아는 단어로 본다. */
export const KNOWN_MS = 3_000;

/** 우선순위 = 0.5 × 망각 + 0.3 × 오답 + 0.2 × 약점 */
export const WEIGHTS = { forgetting: 0.5, misses: 0.3, topic: 0.2 } as const;
/** 오답과 약점을 셀 기간. 오늘을 넣어 센다. */
export const RECENT_DAYS = 30;
/** 기록이 적은 단어의 오답률이 0%나 100%로 튀지 않게 더하는 수 */
export const SMOOTHING = { wrongs: 1, attempts: 2 } as const;

/** 하루에 보는 복습은 새 단어 수의 이 배까지다. 넘친 것은 다음 날로 미룬다. */
export const REVIEW_TIMES = 3;
/** 한 번에 푸는 단어 수. 하루 몫이 많아도 이만큼씩 끊는다. */
export const SET_SIZE = 30;
