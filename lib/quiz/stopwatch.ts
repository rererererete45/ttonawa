/** 답하는 데 걸린 시간. 앱이 가려진 동안은 세지 않는다. */
export interface Stopwatch {
  restart: () => void;
  pause: () => void;
  resume: () => void;
  read: () => number;
}

export function createStopwatch(now: () => number): Stopwatch {
  let passed = 0;
  let since: number | null = null;
  const read = () => passed + (since === null ? 0 : now() - since);
  return {
    restart() {
      passed = 0;
      since = now();
    },
    pause() {
      passed = read();
      since = null;
    },
    resume() {
      since ??= now();
    },
    read,
  };
}
