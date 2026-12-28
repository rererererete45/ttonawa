// 시트 요청의 제한 시간과 재시도
import "server-only";

/** 테스트에서 바꿔 끼우는 외부 의존성과 한도 */
export interface HttpOptions {
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  /** 작업 한 번에 허용하는 실패 횟수 */
  maxAttempts: number;
  /** 작업 한 번의 전체 제한 시간 */
  totalTimeoutMs: number;
  /** HTTP 요청 하나의 제한 시간 */
  requestTimeoutMs: number;
}

export const DEFAULT_HTTP_OPTIONS: HttpOptions = {
  fetch: (url, init) => fetch(url, init),
  now: Date.now,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
  maxAttempts: 5,
  totalTimeoutMs: 30_000,
  requestTimeoutMs: 10_000,
};

const BASE_DELAY_MS = 500;
const MAX_DELAY_MS = 8_000;
const TEMPORARY_STATUSES = [500, 502, 503, 504];

/** 다시 시도하면 나아질 수 있는 실패 */
export class TemporaryFailure extends Error {
  constructor(
    /** 서버가 처리하지 않고 거절한 것이 확실한가. 아니면 처리됐을 수도 있다. */
    readonly rejected: boolean,
    readonly retryAfterMs = 0,
  ) {
    super("일시적인 실패");
    this.name = "TemporaryFailure";
  }
}

export interface HttpResult {
  status: number;
  body: unknown;
}

function parseRetryAfter(value: string | null, now: number): number {
  if (!value) return 0;
  const seconds = Number(value);
  const ms = Number.isNaN(seconds) ? Date.parse(value) - now : seconds * 1000;
  return Number.isNaN(ms) ? 0 : Math.max(0, ms);
}

/** 작업 한 번이 쓸 수 있는 시간과 횟수. 그 안의 요청이 모두 나눠 쓴다. */
export class Budget {
  private failures = 0;
  private readonly deadline: number;

  constructor(
    private readonly options: HttpOptions,
    /** 한도를 넘어 포기할 때 던질 오류 */
    private readonly exhausted: () => Error,
  ) {
    this.deadline = options.now() + options.totalTimeoutMs;
  }

  /** 일시적인 실패면 기다렸다가 다시 한다. 한도를 넘으면 포기한다. */
  async retry<T>(
    run: () => Promise<T>,
    canRetry: (failure: TemporaryFailure) => boolean = () => true,
  ): Promise<T> {
    for (;;) {
      try {
        return await run();
      } catch (error) {
        if (!(error instanceof TemporaryFailure) || !canRetry(error)) throw error;
        await this.backOff(error);
      }
    }
  }

  /**
   * 요청을 한 번 보낸다. 본문까지 제한 시간 안에 받아야 한다.
   * 오류를 정해진 모양의 본문으로 알리는 서비스는 findError로 그 오류를 골라낸다.
   * 상태 코드나 JSON 여부보다 먼저 본다.
   */
  async send(
    url: string,
    init: RequestInit,
    findError: (raw: string) => Error | null = () => null,
  ): Promise<HttpResult> {
    const { now, requestTimeoutMs } = this.options;
    const remaining = this.deadline - now();
    if (remaining <= 0) throw this.exhausted();

    let response: Response;
    let body: unknown;
    let found: Error | null;
    try {
      response = await this.options.fetch(url, {
        ...init,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(
          Math.ceil(Math.min(remaining, requestTimeoutMs)),
        ),
      });
      const raw = await response.text();
      found = findError(raw);
      // 오류 응답은 JSON이 아닐 수 있다. 성공 응답은 JSON이어야 한다.
      try {
        body = JSON.parse(raw);
      } catch (error) {
        if (response.ok && !found) throw error;
      }
    } catch {
      // 시간 초과나 연결 끊김. 원래 오류는 요청 내용을 담을 수 있어 버린다.
      throw new TemporaryFailure(false);
    }

    if (found) throw found;
    const { status } = response;
    if (status === 429 || TEMPORARY_STATUSES.includes(status)) {
      throw new TemporaryFailure(
        status === 429,
        parseRetryAfter(response.headers.get("retry-after"), now()),
      );
    }
    return { status, body };
  }

  private async backOff(failure: TemporaryFailure): Promise<void> {
    const { now, sleep, random, maxAttempts } = this.options;
    this.failures += 1;

    const ceiling = Math.min(
      MAX_DELAY_MS,
      BASE_DELAY_MS * 2 ** (this.failures - 1),
    );
    const jittered = ceiling / 2 + (ceiling / 2) * random();
    const delay = Math.max(jittered, failure.retryAfterMs);
    if (this.failures >= maxAttempts || now() + delay >= this.deadline) {
      throw this.exhausted();
    }
    await sleep(delay);
  }
}
