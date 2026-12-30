import { Fragment } from "react";
import { parseRuby } from "@/lib/japanese/rules";
import type { Word } from "@/lib/words/rules";

/** 한자 위에 읽기를 단 낱말 */
export function Ruby({ word: { word, ja } }: { word: Word }) {
  const segments = ja && parseRuby(ja.ruby);
  if (!segments) return word;
  return segments.map(({ text, reading }, index) =>
    reading ? (
      <ruby key={index}>
        {text}
        <rt>{reading}</rt>
      </ruby>
    ) : (
      <Fragment key={index}>{text}</Fragment>
    ),
  );
}
