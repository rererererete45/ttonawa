// 로그인하지 않아도 열리는 파일에 단어, 이메일, 기록이 들어 있는지 찾는다 (명세서 12장).
// 찾은 값은 돌려주지 않는다. 실패 문장에 이메일이나 단어가 찍히지 않게 종류만 알린다.

export interface Secrets {
  /** 원본의 단어. 원본이 없으면 비워 둔다. */
  words: readonly { word: string; meaning: string }[];
  /** 허용 이메일처럼 정확히 알고 있는 값 */
  exact: readonly string[];
}

/** 단어와 뜻이 이만큼 가까이 있으면 단어장에서 온 것으로 본다. */
const NEAR = 80;
/** 화면 문구에 우연히 있는 뜻은 `저장`처럼 짧다. 이보다 길면 뜻만 있어도 단어장에서 온 것이다. */
const LONG_MEANING = 5;
/** 코드에도 `file`, `order`가 있지만, 단어장의 단어만 이만큼 다르게 이어지지는 않는다. */
const LIST = 8;

const RECORDS = [
  /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?\+09:00/,
  /["']?log_id["']?\s*[:=,]\s*["'][0-9a-f]{8}-/i,
];
/** 교재의 단어 번호. 안내 문구에 쓰는 `D-00-001`은 내 단어장의 번호라 뺀다. */
const WORD_ID = /\b[ABC]-\d\d-\d{3}\b/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i;

/** 코드에 넣으며 바뀐 글자를 되돌린다: \uXXXX, &#xXXXX;, %XX */
function decode(text: string): string {
  return text
    .replace(/\\u\{?([0-9a-f]{4,6})\}?/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#x([0-9a-f]{2,6});/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/(?:%[0-9a-f]{2})+/gi, (all) => {
      try {
        return decodeURIComponent(all);
      } catch {
        return all;
      }
    });
}

/** 찾은 것의 종류. 없으면 빈 배열 */
export function createLeakFinder({ words, exact }: Secrets) {
  const byMeaning = new Map<string, string[]>();
  for (const { word, meaning } of words) {
    byMeaning.set(meaning, [...(byMeaning.get(meaning) ?? []), word.toLowerCase()]);
  }
  const vocabulary = new Set(words.map(({ word }) => word.toLowerCase()));

  /** `저장했어요`의 `저장`이나 `profile`의 `file`은 세지 않는다. */
  const alone = (text: string, at: number, length: number) =>
    !/[a-z가-힣]/.test(text.charAt(at - 1)) && !/[a-z가-힣]/.test(text.charAt(at + length));

  function has(text: string, value: string): number {
    let at = text.indexOf(value);
    while (at >= 0 && !alone(text, at, value.length)) at = text.indexOf(value, at + 1);
    return at;
  }

  function hasMeaning(text: string): boolean {
    for (const [meaning, english] of byMeaning) {
      let at = text.indexOf(meaning);
      if (at >= 0 && meaning.length >= LONG_MEANING) return true;
      for (; at >= 0; at = text.indexOf(meaning, at + 1)) {
        if (!alone(text, at, meaning.length)) continue;
        const around = text.slice(Math.max(0, at - NEAR), at + meaning.length + NEAR);
        if (english.some((word) => has(around, word) >= 0)) return true;
      }
    }
    return false;
  }

  function hasList(text: string): boolean {
    let run = new Set<string>();
    for (const [word] of text.matchAll(/[a-z][a-z'-]*/g)) {
      if (!vocabulary.has(word)) run = new Set();
      else if (run.add(word).size >= LIST) return true;
    }
    return false;
  }

  return (bytes: Uint8Array, isText: boolean): string[] => {
    const raw = new TextDecoder().decode(bytes);
    const text = decode(raw).toLowerCase();
    const found: string[] = [];
    if (exact.some((value) => value && text.includes(value.toLowerCase()))) found.push("허용 이메일");
    if (hasMeaning(text)) found.push("단어의 뜻");
    // 글꼴과 그림은 글자가 아니라서 우연히 비슷한 모양이 나올 수 있다.
    if (!isText) return found;
    if (EMAIL.test(text)) found.push("이메일 주소");
    if (hasList(text)) found.push("단어 목록");
    if (WORD_ID.test(decode(raw))) found.push("단어 번호");
    if (RECORDS.some((pattern) => pattern.test(decode(raw)))) found.push("답안 기록");
    return found;
  };
}
