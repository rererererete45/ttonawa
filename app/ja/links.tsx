import { ShallowLink } from "@/app/words/shallow-link";
import type { Kanji } from "@/lib/japanese/rules";

export const JAPANESE_LIST = "/ja/words";
/** 한자 한 자나 단어의 번호로 여는 상세 */
export const pathOf = (id: string) => `${JAPANESE_LIST}/${encodeURIComponent(id)}`;

/** 뜻과 음을 단 한자들 */
export function KanjiLinks({ kanji }: { kanji: readonly Kanji[] }) {
  return (
    <ul className="kanji-grid">
      {kanji.map((each) => (
        <li key={each.kanji}>
          <ShallowLink href={pathOf(each.kanji)}>
            <b lang="ja">{each.kanji}</b>
            <span>{each.hun} {each.eum}</span>
          </ShallowLink>
        </li>
      ))}
    </ul>
  );
}
