// 단어끼리 뜻과 철자를 비교한다 (명세서 5.2). 보기를 만들 때와 여러 책의 같은 단어를 합칠 때 쓴다.

/**
 * `변경[수정]하다`는 `변경하다`와 `수정하다`로, `수정/변경하다`는 `수정`과 `변경하다`로 나눈다.
 * 대괄호는 바로 앞의 낱말과 바꿔 읽는다.
 */
function variantsOf(sense: string): string[] {
  const bracket = /^([^[]*)\[([^\]]*)\](.*)$/.exec(sense);
  if (bracket) {
    const [, before, inside, after] = bracket;
    const lead = before.replace(/\S+$/, "");
    return [`${before}${after}`, ...inside.split("/").map((each) => `${lead}${each}${after}`)].flatMap(variantsOf);
  }
  return sense.includes("/") ? [sense, ...sense.split("/")] : [sense];
}

/**
 * 뜻은 괄호 안을 지우고 쉼표로 나눠 비교한다. 띄어쓰기만 다른 뜻은 같은 뜻이다.
 * 원본에는 쌍반점(;)으로 나눈 뜻도 있어 함께 나눈다.
 */
export function sensesOf(meaning: string): Set<string> {
  const split = (text: string) =>
    text.split(/[,，;]/).flatMap(variantsOf).map((part) => part.replace(/\s+/g, "")).filter(Boolean);
  const text = meaning.normalize("NFC");
  const senses = split(text.replace(/\([^)]*\)/g, ""));
  // 뜻 전체가 괄호 안에 있으면 지우지 않고 비교한다.
  return new Set(senses.length > 0 ? senses : split(text));
}

/** 철자 비교와 쓰기 채점에 쓴다. 대소문자, 띄어쓰기, 기호는 보지 않는다. */
export const letters = (text: string): string =>
  text.toLowerCase().replace(/\([^)]*\)/g, "").replace(/[^a-z]/g, "");

/** 영문자가 없는 내 단어는 적은 그대로 비교한다. */
export const spellingOf = (word: string): string => letters(word) || word.normalize("NFC").trim();

export const posParts = (pos: string): string[] =>
  pos.split(",").map((part) => part.trim()).filter(Boolean);
