"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";
import { createWord, findCreated } from "@/lib/words/client";
import { readNewWord } from "@/lib/words/input";
import type { NewWord, Word } from "@/lib/words/rules";
import { LoadStatus } from "../load-status";
import { PaneHeading } from "../pane-heading";
import { WordForm, type FormValues } from "../word-form";
import { useWords } from "../words-context";

const EMPTY: FormValues = { word: "", pos: "", meaning: "", topic: "", memo: "", archived: false };

const toNewWord = ({ word, pos, meaning, topic, memo }: FormValues): NewWord =>
  readNewWord({ word, pos, meaning, topic, memo });

export function NewWordScreen() {
  const router = useRouter();
  const { data, refresh, put, setNotice } = useWords();
  /** 보내기 전에 있던 단어. 저장 여부를 모를 때 새로 생긴 것을 가려낸다. */
  const before = useRef<ReadonlySet<string>>(new Set());

  function open({ word_id }: Word) {
    setNotice({ id: word_id, text: "단어를 추가했어요." });
    // 뒤로 가면 빈 추가 화면이 아니라 목록이 나온다.
    router.replace(`/words/${word_id}`);
  }

  return (
    <div className="detail">
      <PaneHeading>단어 추가</PaneHeading>
      {data ? (
        <WordForm
          initial={EMPTY}
          showTopic
          showArchived={false}
          submitLabel="추가하기"
          cancel={
            <Link className="button" href="/words">
              취소
            </Link>
          }
          onSave={async (values) => {
            const word = toNewWord(values);
            before.current = new Set(data.words.map(({ word_id }) => word_id));
            const result = await createWord(word);
            if (result.kind === "saved") {
              put(result.word);
              open(result.word);
            }
            return result;
          }}
          onCheck={async (values) => {
            const result = await refresh();
            if ("problem" in result) {
              return result.problem.kind === "signed_out" ? "signed_out" : "failed";
            }
            const created = findCreated(result.words, before.current, toNewWord(values));
            if (!created) return "not_saved";
            open(created);
            return "saved";
          }}
        />
      ) : (
        <LoadStatus />
      )}
    </div>
  );
}
