// 추천에 쓰는 숫자는 모두 여기에 둔다 (명세서 6장). 2주 쓴 뒤 조정한다.

/**
 * FSRS가 목표로 하는 기억률. 이 아래로 내려갈 때쯤 다시 낸다. 일본어는 가볍게 하므로 조금 더 잊은 뒤에 본다.
 * 영어와 같게 두면 복습이 늘어 날마다 해도 커리큘럼이 제날에 끝나지 않는다 (명세서 6.6).
 */
export const TARGET_RETENTION = { en: 0.9, ja: 0.85 } as const;
/**
 * 다음 복습까지 가장 길게 두는 날 수. 틀리지 않고 떠올린 날이 하루, 이틀, 사흘, 나흘째일 때다. 넷 중에 고르는
 * 문제는 짐작으로도 맞힐 수 있어서, 서로 다른 날에 여러 번 떠올리기 전에는 계산보다 일찍 확인한다.
 */
export const LONGEST = [3, 14, 45, 180] as const;
/** 처음 보자마자 맞혀 이미 아는 것으로 보는 단어. 하루 일찍부터 멀리 둔다. */
export const KNOWN_LONGEST = [10, 45, 180] as const;

/**
 * 복습일을 흩는 폭. 하루에 많이 본 단어의 복습이 한날에 몰리지 않게, 간격을 이 사이에서 단어마다 다르게 잡는다.
 * 무작위가 아니라 단어 번호로 정하므로 어느 기기에서나 같다. 사흘보다 짧은 간격은 흩지 않는다.
 */
export const SPREAD = { from: 0.85, to: 1.25, least: 3 } as const;

/** 처음 본 단어를 이 안에 맞히면 이미 아는 단어로 본다. */
export const KNOWN_MS = 3_000;
/** 보기를 가리고 냈을 때, 이 안에 떠올렸다고 하고 맞히면 이미 아는 단어로 본다. 보기를 읽는 시간이 들지 않아 더 짧다. */
export const RECALLED_MS = 2_500;

/** 오늘 이만큼 틀린 단어는 더 붙들지 않고 내일로 넘긴다. */
export const TOO_HARD = 5;
/** 외웠는지 확인할 단어는 한 묶음에 이만큼까지 섞는다. */
export const CHECKS_IN_SET = 10;

/** 우선순위 = 0.5 × 망각 + 0.3 × 오답 + 0.2 × 약점 */
export const WEIGHTS = { forgetting: 0.5, misses: 0.3, topic: 0.2 } as const;
/** 오답과 약점을 셀 기간. 오늘을 넣어 센다. */
export const RECENT_DAYS = 30;
/** 기록이 적은 단어의 오답률이 0%나 100%로 튀지 않게 더하는 수 */
export const SMOOTHING = { wrongs: 1, attempts: 2 } as const;

/**
 * 주제의 약점은 내 평균에서 시작해 푼 만큼 움직인다. 평균만큼 틀린 답을 prior번 한 것으로 치고 센다. least번은
 * 풀어 보고 내 평균보다 margin만큼 높아야 약하다고 한다. 한두 번 푼 주제를 약하다고 하지 않게 한다.
 */
export const TOPIC = { prior: 8, least: 5, margin: 0.05 } as const;

/** 하루에 보는 복습은 새 단어 수의 이 배까지다. 넘친 것은 다음 날로 미룬다. */
export const REVIEW_TIMES = 3;
/** 한 번에 푸는 단어 수. 하루 몫이 많아도 이만큼씩 끊는다. */
export const SET_SIZE = 30;
