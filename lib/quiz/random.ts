// 씨앗이 같으면 같은 순서가 나오는 무작위 (mulberry32). 시험을 그대로 다시 만들 수 있다.

export interface Random {
  /** 0 이상 1 미만 */
  next: () => number;
  /** 지금까지 뽑은 자리. 이 값으로 다시 만들면 이어서 나온다. */
  seed: () => number;
}

export function createRandom(seed: number): Random {
  let state = seed >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let mixed = Math.imul(state ^ (state >>> 15), state | 1);
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    },
    seed: () => state,
  };
}

export const pick = <T>(items: readonly T[], random: Random): T =>
  items[Math.floor(random.next() * items.length)];

export function shuffle<T>(items: readonly T[], random: Random): T[] {
  const mixed = [...items];
  for (let last = mixed.length - 1; last > 0; last -= 1) {
    const other = Math.floor(random.next() * (last + 1));
    [mixed[last], mixed[other]] = [mixed[other], mixed[last]];
  }
  return mixed;
}
