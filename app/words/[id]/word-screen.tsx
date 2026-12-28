"use client";

import { useEffect, useRef, useState } from "react";
import { hasValues, updateWord } from "@/lib/words/client";
import { readWordChanges } from "@/lib/words/input";
import type { Word, WordChanges } from "@/lib/words/rules";
import { BOOK_NAMES, topicOf } from "@/lib/words/view";
import { LoadStatus } from "../load-status";
import { PaneHeading } from "../pane-heading";
import { WordForm, type FormValues } from "../word-form";
import { useWords } from "../words-context";

export function WordScreen({ id }: { id: string }) {
  const { data } = useWords();
  if (!data) {
    return (
      <div className="detail">
        <PaneHeading>단어</PaneHeading>
        <LoadStatus />
      </div>
    );
  }
  const word = data.words.find(({ word_id }) => word_id === id);
  if (!word) {
    return (
      <div className="detail">
        <PaneHeading>단어를 찾을 수 없어요</PaneHeading>
        <p className="status">시트에서 지웠거나 번호가 바뀌었을 수 있어요.</p>
      </div>
    );
  }
  return <WordDetail word={word} />;
}

function WordDetail({ word }: { word: Word }) {
  const { topics, notice, setNotice } = useWords();
  const [editing, setEditing] = useState(false);
  const edit = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);

  // 수정을 마치면 누르던 자리로 초점을 돌려준다.
  useEffect(() => {
    if (!editing && returning.current) edit.current?.focus();
    returning.current = editing;
  }, [editing]);

  if (editing) return <EditWord original={word} onClose={() => setEditing(false)} />;

  const topic = topicOf(word, topics);
  return (
    <div className="detail">
      <PaneHeading lang="en">{word.word}</PaneHeading>
      <p className="meaning">{word.meaning}</p>
      {notice?.id === word.word_id && (
        <p className="notice" role="status">
          {notice.text}
        </p>
      )}
      <dl>
        <Info name="품사">{word.pos}</Info>
        <Info name="책">{BOOK_NAMES[word.book]}</Info>
        {word.book !== "D" && <Info name="Day">{String(word.day)}</Info>}
        <Info name="주제">{topic}</Info>
        <Info name="번호">{word.word_id}</Info>
        <Info name="메모">{word.memo}</Info>
        {word.archived && <Info name="상태">보관함 (시험에 내지 않아요)</Info>}
      </dl>
      <div className="actions">
        <button
          ref={edit}
          type="button"
          className="primary"
          onClick={() => {
            setNotice(null);
            setEditing(true);
          }}
        >
          수정하기
        </button>
      </div>
    </div>
  );
}

function Info({ name, children }: { name: string; children: string }) {
  return (
    children && (
      <div>
        <dt>{name}</dt>
        <dd>{children}</dd>
      </div>
    )
  );
}

function EditWord({ original, onClose }: { original: Word; onClose: () => void }) {
  const { refresh, put, setNotice } = useWords();
  // 수정하는 동안 목록이 새로 와도, 처음 본 값과 비교해 내가 바꾼 칸만 보낸다.
  const [first] = useState(original);
  const { word_id, book } = first;

  function changesOf(values: FormValues): WordChanges | null {
    const changed = Object.fromEntries(
      Object.entries(values).filter(([name, value]) => first[name as keyof FormValues] !== value),
    );
    return Object.keys(changed).length > 0 ? readWordChanges(changed, book) : null;
  }

  function close(text: string) {
    setNotice({ id: word_id, text });
    onClose();
  }

  const { word, pos, meaning, topic, memo, archived } = first;
  return (
    <div className="detail">
      <PaneHeading>단어 수정</PaneHeading>
      <WordForm
        initial={{ word, pos, meaning, topic, memo, archived }}
        showTopic={book === "D"}
        showArchived
        submitLabel="저장하기"
        cancel={
          <button type="button" onClick={onClose}>
            취소
          </button>
        }
        onSave={async (values) => {
          const changes = changesOf(values);
          if (!changes) {
            close("바꾼 내용이 없어요.");
            return { kind: "saved", word: first };
          }
          const result = await updateWord(word_id, changes);
          if (result.kind === "saved") {
            put(result.word);
            close("저장했어요.");
          }
          return result;
        }}
        onCheck={async (values) => {
          const result = await refresh();
          if ("problem" in result) {
            return result.problem.kind === "signed_out" ? "signed_out" : "failed";
          }
          const now = result.words.find((each) => each.word_id === word_id);
          if (!now || !hasValues(now, changesOf(values) ?? {})) return "not_saved";
          close("저장했어요.");
          return "saved";
        }}
      />
    </div>
  );
}
