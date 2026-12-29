"use client";

import { useEffect, useRef, useState } from "react";
import { headwordStyle } from "@/app/headword";
import { useRecords } from "@/app/records";
import { useStudy, useToday } from "@/app/study";
import { daysBetween, dayLabel } from "@/lib/time";
import { hasValues, updateWord } from "@/lib/words/client";
import { readWordChanges } from "@/lib/words/input";
import type { Word, WordChanges } from "@/lib/words/rules";
import { otherMeanings } from "@/lib/words/places";
import { BOOK_NAMES, topicOf } from "@/lib/words/view";
import { ForgettingCurve } from "./forgetting-curve";
import { LoadStatus } from "../load-status";
import { BackToList, PaneHeading, PaneTitle } from "../pane-heading";
import { WordForm, type FormValues } from "../word-form";
import { useWords } from "../words-context";

export function WordScreen({ id }: { id: string }) {
  const { data } = useWords();
  /** 수정을 시작할 때의 단어. 그사이 시트에서 지워져도 적던 화면은 남긴다. */
  const [editing, setEditing] = useState<Word | null>(null);
  const [edited, setEdited] = useState(false);

  if (editing) {
    return (
      <EditWord
        original={editing}
        onClose={() => {
          setEditing(null);
          setEdited(true);
        }}
      />
    );
  }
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
  return <WordDetail word={word} refocus={edited} onEdit={() => setEditing(word)} />;
}

function WordDetail({
  word, refocus, onEdit,
}: {
  word: Word;
  /** 수정을 마치고 돌아왔으면 누르던 자리로 초점을 돌려준다. */
  refocus: boolean;
  onEdit: () => void;
}) {
  const { topics, offline, notice, setNotice } = useWords();
  const edit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (refocus) edit.current?.focus();
  }, [refocus]);

  const topic = topicOf(word, topics);
  return (
    <div className="detail">
      <BackToList />
      <div className="flash">
        <PaneTitle className="headword" lang="en" style={headwordStyle(word.word)}>
          {word.word}
        </PaneTitle>
        <p className="gloss">{word.meaning}</p>
        {otherMeanings(word).map(({ book, meaning }) => (
          <p key={meaning} className="also">
            {BOOK_NAMES[book]}: {meaning}
          </p>
        ))}
        <p className="pos">{word.pos}</p>
      </div>
      {notice?.id === word.word_id && (
        <p className="notice" role="status">
          {notice.text}
        </p>
      )}
      <dl className="cells">
        <Info name="책">{BOOK_NAMES[word.book]}</Info>
        {word.book !== "D" && <Info name="Day">{String(word.day)}</Info>}
        <Info name="주제">{topic}</Info>
        <Info name="같은 단어">
          {(word.also ?? []).map(({ book, day }) => `${BOOK_NAMES[book]} Day ${day}`).join(", ")}
        </Info>
        <Info name="번호">{word.word_id}</Info>
        <Info name="메모">{word.memo}</Info>
        {word.archived && <Info name="상태">보관함 (시험에 내지 않아요)</Info>}
      </dl>
      <MyRecord id={word.word_id} archived={word.archived} />
      <div className="actions">
        <button
          ref={edit}
          type="button"
          className="primary"
          disabled={offline}
          aria-describedby={offline ? "edit-offline" : undefined}
          onClick={() => {
            setNotice(null);
            onEdit();
          }}
        >
          수정하기
        </button>
      </div>
      {offline && (
        <p id="edit-offline" className="offline-note">
          수정은 인터넷에 연결되면 할 수 있어요.
        </p>
      )}
    </div>
  );
}

/** 내 기록 (명세서 4장). 다음 복습일은 카드로 넘긴 것까지 넣어 계산한다. */
function MyRecord({ id, archived }: { id: string; archived: boolean }) {
  const { records } = useRecords();
  const { history, current } = useStudy();
  const today = useToday();
  const study = history.get(id);
  if (!today || (!study && !current)) return null;
  if (!study) {
    return (
      <section className="my-record panel" aria-labelledby="my-record">
        <h3 id="my-record">내 기록</h3>
        <p className="hint">{records.hasRead ? "아직 푼 적이 없어요." : "아직 기록을 읽지 못했어요."}</p>
      </section>
    );
  }
  const { attempts, wrongs, schedule, note } = study;
  const away = daysBetween(today, schedule.due);
  const when = away > 0 ? `${away}일 뒤` : away === 0 ? "오늘" : `${-away}일 지났어요`;
  return (
    <section className="my-record panel" aria-labelledby="my-record">
      <h3 id="my-record">내 기록</h3>
      <ForgettingCurve schedule={schedule} today={today} />
      <dl>
        <Info name="시험">{attempts > 0 ? `${attempts}번 중 ${wrongs}번 틀렸어요` : "아직 시험에 나오지 않았어요"}</Info>
        <Info name="마지막으로 푼 날">{dayLabel(schedule.day)}</Info>
        <Info name="다음 복습일">{archived ? "보관해서 내지 않아요" : `${dayLabel(schedule.due)} · ${when}`}</Info>
        <Info name="오답노트">{note ? "들어 있어요" : "없어요"}</Info>
      </dl>
    </section>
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
  const { word_id, book } = original;

  /** 수정하는 동안 목록이 새로 와도, 처음 본 값과 비교해 내가 바꾼 칸만 보낸다. */
  function changesOf(values: FormValues): WordChanges | null {
    const changed = Object.fromEntries(
      Object.entries(values).filter(([name, value]) => original[name as keyof FormValues] !== value),
    );
    return Object.keys(changed).length > 0 ? readWordChanges(changed, book) : null;
  }

  function close(text: string) {
    setNotice({ id: word_id, text });
    onClose();
  }

  const { word, pos, meaning, topic, memo, archived } = original;
  return (
    <div className="detail">
      <PaneHeading>단어 수정</PaneHeading>
      <WordForm
        initial={{ word, pos, meaning, topic, memo, archived }}
        showTopic={book === "D"}
        showArchived
        submitLabel="저장하기"
        onCancel={onClose}
        onSave={async (values) => {
          const changes = changesOf(values);
          if (!changes) {
            close("바꾼 내용이 없어요.");
            return { kind: "saved", word: original };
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
