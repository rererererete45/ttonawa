import { spotIn } from "@/lib/japanese/example";
import type { Word } from "@/lib/words/rules";

/** 예문과 해석. 문장 속의 그 단어를 굵게 적는다. */
export function Example({ word, className = "" }: { word: Word; className?: string }) {
  const { example } = word.ja!;
  if (!example) return null;
  const [before, own, after] = spotIn(example.ja, word);
  return (
    <p className={`example ${className}`.trim()}>
      <span lang="ja">{before}{own && <b>{own}</b>}{after}</span>
      <small>{example.ko}</small>
    </p>
  );
}
