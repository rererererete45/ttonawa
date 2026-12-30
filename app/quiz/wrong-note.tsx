"use client";

import { useMemo } from "react";
import { Fold } from "@/app/fold";
import { useLanguage } from "@/app/language";
import { useRecords } from "@/app/records";
import { wrongNote, type WrongNoteItem } from "@/lib/logs/wrong-note";
import type { Word } from "@/lib/words/rules";
import { WordName } from "./word-name";

export type WrongWord = WrongNoteItem & { word: Word };

/** 못 올린 기록까지 넣어 계산한다. 보관했거나 단어장에서 지운 단어는 낼 수 없어 뺀다. */
export function useWrongWords(words: readonly Word[]): WrongWord[] {
  const { entries } = useRecords().records;
  return useMemo(() => {
    const byId = new Map(words.map((word) => [word.word_id, word]));
    return wrongNote(entries).flatMap((item) => {
      const word = byId.get(item.word_id);
      return word && !word.archived ? [{ ...item, word }] : [];
    });
  }, [entries, words]);
}

export function WrongNote({ items, onLeave }: { items: readonly WrongWord[]; onLeave: () => void }) {
  const { ready, hasRead, sync } = useRecords().records;
  const unit = useLanguage() === "ja" ? "일차" : "Day";
  if (items.length === 0 && !hasRead && (!ready || ["idle", "reading", "sending"].includes(sync.kind))) {
    return (
      <p className="status" role="status">
        기록을 읽는 중이에요…
      </p>
    );
  }
  if (items.length === 0) {
    return (
      <div className="empty-note panel">
        <h2>{hasRead ? "오답노트가 비었어요" : "아직 기록을 읽지 못했어요"}</h2>
        <p>
          {hasRead
            ? "시험에서 처음 냈을 때 틀린 단어가 여기에 모여요."
            : "시트의 기록을 한 번 읽어야 오답노트를 만들 수 있어요."}
        </p>
        <button type="button" className="primary" onClick={onLeave}>
          {unit} 범위로 시험 보기
        </button>
      </div>
    );
  }
  return (
    <div className="wrong-note">
      <p>서로 다른 날에 두 번 이어서 한 번에 맞히면 오답노트에서 빠져요.</p>
      <Fold id="quiz.wrong" title={`오답노트 단어 ${items.length}개`} startsOpen={false}>
        <ul className="word-rows">
          {items.map(({ word, misses, rightDay }) => (
            <li key={word.word_id}>
              <WordName word={word} />
              <span>{word.meaning}</span>
              <em>{misses}번 틀림</em>
              {rightDay && <small>다른 날 한 번 더 맞히면 빠져요</small>}
            </li>
          ))}
        </ul>
      </Fold>
    </div>
  );
}
