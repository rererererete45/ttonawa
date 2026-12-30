/** 30일 커리큘럼을 며칠에 끝내는가. 60일이면 한 일차를 이틀에, 90일이면 사흘에 나눠 본다. */
export const PACES = [30, 60, 90] as const;
export type Pace = (typeof PACES)[number];
export const DEFAULT_PACE: Pace = 30;
export const isPace = (value: unknown): value is Pace => PACES.includes(value as Pace);
