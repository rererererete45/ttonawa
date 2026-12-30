"use client";

import { kanjiIn } from "@/lib/japanese/rules";
import { useJapanese } from "./japanese-context";

/** 낱말에 든 한자마다의 한국어 뜻과 음. 発 필 발, 言 말씀 언 */
export function KanjiNames({ word }: { word: string }) {
  const { byKanji } = useJapanese();
  const found = kanjiIn(word).flatMap((each) => byKanji.get(each) ?? []);
  return (
    found.length > 0 && (
      <ul className="kanji-names">
        {found.map(({ kanji, hun, eum }) => (
          <li key={kanji}>
            <b lang="ja">{kanji}</b> {hun} {eum}
          </li>
        ))}
      </ul>
    )
  );
}
