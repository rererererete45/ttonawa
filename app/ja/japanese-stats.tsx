"use client";

import { useMemo, type CSSProperties } from "react";
import { Fold } from "@/app/fold";
import { TYPE_NAMES } from "@/app/quiz/quiz-result";
import { levelStats, typeStats } from "@/lib/japanese/stats";
import type { History } from "@/lib/study/history";
import type { Word } from "@/lib/words/rules";
import { useJapanese } from "./japanese-context";

const number = new Intl.NumberFormat("ko-KR");
const length = (value: number) => ({ "--length": value }) as CSSProperties;

/** 일본어에만 있는 두 묶음: JLPT 급수마다 얼마나 봤는지, 읽기와 뜻 가운데 무엇이 약한지 */
export function JapaneseStats({ history, words }: { history: History; words: readonly Word[] }) {
  const { kanji } = useJapanese();
  const levels = useMemo(() => {
    const byDay = new Map(kanji.map(({ day, level }) => [day, level]));
    return levelStats(history, words, (day) => byDay.get(day) ?? "");
  }, [history, words, kanji]);
  const types = useMemo(() => typeStats(history), [history]);
  return (
    <>
      <Fold id="stats.ja.levels" title="JLPT 급수" note={`${number.format(levels.reduce((sum, { seen }) => sum + seen, 0))}개 봤어요`}>
        <ul className="topics">
          {levels.map(({ level, words: total, seen }) => (
            <li key={level}>
              <span>{level}</span>
              <span>
                <b>{Math.floor((seen / total) * 100)}%</b> {number.format(total)}개 중 {number.format(seen)}개 봄
              </span>
              <i style={length(seen / total)} aria-hidden="true" />
            </li>
          ))}
        </ul>
      </Fold>
      {types.length > 0 && (
        <Fold id="stats.ja.types" title="문제 유형" note={`${TYPE_NAMES[types[0].type]}가 약해요`}>
          <p className="hint">처음 냈을 때 틀린 비율이에요. 약한 유형부터 보여요.</p>
          <ul className="topics">
            {types.map(({ type, solved, wrongs }) => (
              <li key={type}>
                <span>{TYPE_NAMES[type]}</span>
                <span>
                  <b>{Math.round((wrongs / solved) * 100)}%</b> {number.format(solved)}번 중 {number.format(wrongs)}번 틀림
                </span>
                <i style={length(wrongs / solved)} aria-hidden="true" />
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </>
  );
}
