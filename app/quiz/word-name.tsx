import type { Word } from "@/lib/words/rules";

/** 목록에 적는 단어. 일본어는 읽기를 함께 적는다. */
export const WordName = ({ word: { word, ja } }: { word: Word }) =>
  ja ? (
    <b lang="ja">
      {word} <small>{ja.reading}</small>
    </b>
  ) : (
    <b lang="en">{word}</b>
  );
