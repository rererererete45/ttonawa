// 실전 문제의 추천에 쓰는 숫자 (명세서 6.5). 2주 쓴 뒤 조정한다.

/** 틀린 문제를 다시 낼 때까지의 날 수. 처음은 틀린 날부터, 다음은 다시 맞힌 날부터 센다. */
export const RETRY_DAYS = [3, 10] as const;
/** 하루에 다시 푸는 문제는 새 문제 수의 이 비율(%)까지다. 다시 풀 문제가 그 두 배를 넘게 밀리면 busy까지 늘린다. */
export const RETRY_PERCENT = { usual: 40, busy: 80 } as const;
/** 새 문제 가운데 약한 유형을 뒤의 Day에서 앞당겨 내는 비율(%) */
export const WEAK_PERCENT = 20;

/** 유형의 약점은 처음 푼 문제만, 최근 이만큼으로 센다. */
export const KIND_WINDOW = 30;
/** 내 평균은 유형을 가리지 않고 최근 이만큼으로 센다. */
export const ALL_WINDOW = 100;
/** 적게 푼 유형이 튀지 않게, 내 평균만큼 틀린 문제를 이만큼 더 푼 것으로 친다. */
export const KIND_PRIOR = 8;
/** 이만큼은 풀어 봐야 약하다고 하고, 내 평균보다 이만큼 높아야 한다. */
export const KIND_LEAST = 5;
export const KIND_MARGIN = 0.05;
/**
 * 한 문제에 쓸 시간(초). 시험에서는 Part 5의 30문제를 10분쯤에 풀어야 Part 7을 읽을 시간이 남는다.
 * 빈칸 앞뒤만 보면 되는 품사는 짧게, 뜻을 따져야 하는 어휘는 길게 잡는다. 독해는 지문을 읽는 시간까지 한 문제에 1분이다.
 */
export const GOAL_SECONDS = { vocab: 30, pos: 15, verb: 20, pronoun: 20, link: 20, part6: 40, part7: 40, reading: 60 } as const;
/** 맞혔어도 목표의 이 배보다 오래 걸렸으면 반만 맞힌 것으로 센다. */
export const SLOW_TIMES = 1.5;
