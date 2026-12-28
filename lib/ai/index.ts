/**
 * AI 예문을 만드는 곳과 앱 사이의 약속 (명세서 7장, 15장).
 * M4에서 HF ZeroGPU Space를 부르는 구현을 이 폴더에 만들고, 다른 코드는 이 타입만 본다.
 * 아직 구현이 없으므로 외부를 부르는 코드도, 키를 읽는 코드도 없다.
 */
import type { Word } from "@/lib/words/rules";

/** AI에 보내는 것은 이것뿐이다. 답안 기록과 메모는 보내지 않는다 (명세서 12장). */
export interface ExampleRequest extends Pick<Word, "word_id" | "word" | "pos" | "topic"> {
  meaning_ko: Word["meaning"];
}

export interface Example {
  en: string;
  ko: string;
  /** en에 나온 그대로의 단어나 표현. 화면에서 강조한다. */
  target: string;
}

export interface UsagePattern {
  en: string;
  ko: string;
}

/** 단어 하나의 결과. 7.5의 출력 형식과 같다. */
export interface GeneratedExamples {
  word_id: string;
  /** 뜻이 여럿일 때 예문에 쓴 뜻 */
  sense_ko: string;
  /** 2개 */
  examples: Example[];
  /** 1~2개 */
  patterns: UsagePattern[];
  /** 없으면 빈 문자열 */
  tip_ko: string;
}

export type GenerationFailure =
  /** 주소나 키가 비어 있음 */
  | "not_configured"
  /** 오늘의 한도를 다 씀. 다음 날 이어서 한다 */
  | "quota_exceeded"
  /** 응답이 없거나 오류가 남. 나중에 다시 해 볼 수 있음 */
  | "unavailable"
  /** 답을 읽을 수 없음 */
  | "invalid_output";

export type GenerationResult =
  | {
      ok: true;
      /** 아직 7.6의 검증을 거치지 않았다. 저장하기 전에 검증해야 한다. */
      items: GeneratedExamples[];
      model: string;
      prompt_version: string;
      gpu_seconds: number;
    }
  | {
      ok: false;
      reason: GenerationFailure;
      /** 실패해도 쓴 시간은 하루 한도에 넣는다. */
      gpu_seconds: number;
    };

export interface ExampleGenerator {
  /** 여러 단어를 한 번에 만든다. AI가 멈춰도 앱은 계속 동작해야 하므로 던지지 않고 실패를 돌려준다. */
  generate(
    items: readonly ExampleRequest[],
    options?: { signal?: AbortSignal },
  ): Promise<GenerationResult>;
}
