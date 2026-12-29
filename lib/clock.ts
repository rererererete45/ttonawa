// 기기의 시계가 서버와 다르면 맞춰서 센다 (명세서 15장). 기기 설정은 바꾸지 않고, 이미 적은 기록도 고치지 않는다.

/** 이보다 적게 다르면 그대로 쓴다. */
const LIMIT_MS = 60_000;
/** 답이 이보다 늦게 오면 서버가 언제 적은 시각인지 알 수 없어 쓰지 않는다. */
const SLOW_MS = 10_000;
const KEY = "ttonawa.clock";

export interface Clock {
  /** 맞춘 지금 시각(밀리초) */
  now: () => number;
  /** 서버가 응답의 Date 머리글에 적은 시각으로 차이를 잰다. */
  observe: (date: string | null, sentAt: number, receivedAt: number) => void;
}

/** 잰 차이는 기기에 적어 둔다. 인터넷 없이 앱을 다시 열어도 맞춘 시각을 쓴다. */
export function createClock(
  device: () => number,
  kept: { read: () => string | null; write: (value: string) => void },
): Clock {
  let offset: number | null = null;
  const read = () => {
    const saved = Number(kept.read());
    return Number.isFinite(saved) && Math.abs(saved) >= LIMIT_MS ? saved : 0;
  };
  return {
    now: () => device() + (offset ??= read()),
    observe(date, sentAt, receivedAt) {
      const server = Date.parse(date ?? "");
      const took = receivedAt - sentAt;
      if (Number.isNaN(server) || took < 0 || took > SLOW_MS) return;
      // 머리글은 초까지만 적으므로 평균인 0.5초를 더한다.
      const difference = Math.round(server + 500 - (sentAt + receivedAt) / 2);
      const next = Math.abs(difference) >= LIMIT_MS ? difference : 0;
      if (next === (offset ??= read())) return;
      offset = next;
      kept.write(String(next));
    },
  };
}

export const clock = createClock(Date.now, {
  read() {
    try {
      return localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  write(value) {
    try {
      localStorage.setItem(KEY, value);
    } catch {
      // 이 화면을 닫을 때까지는 맞춘 시각을 쓴다.
    }
  },
});
