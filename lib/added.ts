// 시트에 탭으로 더한 자료의 이름 (명세서 3.7). `words_해커스 보카` 탭이면 `해커스_보카`가 책의 코드이고 번호의 앞부분이다.

/**
 * 두 글자부터라 한 글자인 처음부터 있던 책의 코드와 겹치지 않는다. 숫자만 있거나 `L1` 같은 이름은 듣기의
 * 번호와 헷갈려 쓰지 않는다. 정규식 속에 넣어 쓴다.
 */
export const ADDED_NAME = "(?!L?\\d+(?:-|$))[\\p{L}\\p{N}_]{2,20}";
const WHOLE = new RegExp(`^${ADDED_NAME}$`, "u");
export const isAddedName = (name: string): boolean => WHOLE.test(name);
/** 화면에 적는 이름 */
export const addedLabel = (name: string): string => name.replaceAll("_", " ");

export interface AddedTabs {
  /** 이름과 탭. 이름순이다. */
  tabs: readonly (readonly [name: string, tab: string])[];
  /** 이름을 쓸 수 없어 읽지 않는 탭과 까닭 */
  unusable: readonly { tab: string; problem: string }[];
}

/** 시트의 탭 가운데 prefix로 시작하는 것. 이름의 띄어쓰기와 기호는 _로 바꾼다. */
export function addedTabs(titles: readonly string[], prefix: string): AddedTabs {
  const tabs = new Map<string, string>();
  const unusable: { tab: string; problem: string }[] = [];
  for (const tab of titles.filter((title) => title.startsWith(prefix)).sort()) {
    const name = tab.slice(prefix.length).normalize("NFC").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "");
    if (!isAddedName(name)) {
      unusable.push({ tab, problem: `탭 이름을 바꿔 주세요. ${prefix} 뒤에 두 글자부터 스무 글자까지, 숫자만 쓰지 말고 적어야 해요` });
    } else if (tabs.has(name)) unusable.push({ tab, problem: `${tabs.get(name)} 탭과 이름이 같아요` });
    else tabs.set(name, tab);
  }
  return { tabs: [...tabs], unusable };
}
