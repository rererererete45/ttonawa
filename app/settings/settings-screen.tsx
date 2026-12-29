"use client";

import { useState, type FormEvent } from "react";
import { RecordStatus, useRecords } from "@/app/records";
import { useSettings, useStudy } from "@/app/study";
import { LoadStatus, SignInLink } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import type { ApiFailure } from "@/lib/logs/client";
import {
  MAX_DAILY, MAX_QUESTIONS, MIN_DAILY, MIN_QUESTIONS, readSettingChanges, type SettingChanges, type Settings,
} from "@/lib/settings/rules";
import type { SettingsStore } from "@/lib/settings/store";
import type { CopyState } from "@/lib/study/study";
import { InputError } from "@/lib/words/input";
import type { Book, Word } from "@/lib/words/rules";
import { BOOK_NAMES, BOOKS, booksIn } from "@/lib/words/view";

const number = new Intl.NumberFormat("ko-KR");

export function SettingsScreen() {
  const { data, offline } = useWords();
  const { settings, known, problem, store } = useSettings();
  return (
    <main className="page settings">
      <h1>설정</h1>
      <LoadStatus />
      {data && store && (known || problem) && (
        <SettingsForm settings={settings} words={data.words} store={store} offline={offline} />
      )}
      {data && store && !known && !problem && (
        <p className="status" role="status">
          설정을 읽는 중이에요…
        </p>
      )}
      <SyncStatus />
      <Rebuild offline={offline} />
    </main>
  );
}

function problemText(problem: ApiFailure): string {
  switch (problem.kind) {
    case "signed_out": return "로그인이 만료돼 저장하지 못했어요.";
    case "other_account": return "다른 계정으로 로그인돼 있어 저장하지 못했어요.";
    case "failed": return `저장하지 못했어요. ${problem.message}`;
    case "unknown": return "저장됐는지 확인하지 못했어요. 지금 보이는 값을 확인하고 다시 저장해 주세요.";
  }
}

function SettingsForm({
  settings, words, store, offline,
}: {
  settings: Settings;
  words: readonly Word[];
  store: SettingsStore;
  offline: boolean;
}) {
  const [result, setResult] = useState<"busy" | "saved" | ApiFailure | null>(null);
  const failure = typeof result === "object" ? result : null;
  return (
    <div>
      <SettingsFields
        // 저장했거나 다른 기기에서 바꾼 설정이 오면 칸을 새로 채운다.
        key={JSON.stringify(settings)}
        settings={settings}
        words={words}
        offline={offline}
        busy={result === "busy"}
        onEdit={() => setResult(null)}
        onSave={async (changes) => {
          setResult("busy");
          setResult((await store.save(changes)) ?? "saved");
        }}
      />
      {offline && <p className="hint">설정은 인터넷에 연결되면 바꿀 수 있어요. 지금은 저장된 설정을 써요.</p>}
      <p role="status">{result === "saved" && "저장했어요. 다른 기기에도 적용돼요."}</p>
      {failure && (
        <div className="problem" role="alert">
          <p>{problemText(failure)}</p>
          {failure.kind === "signed_out" && <SignInLink newTab />}
        </div>
      )}
    </div>
  );
}

function SettingsFields({
  settings, words, offline, busy, onEdit, onSave,
}: {
  settings: Settings;
  words: readonly Word[];
  offline: boolean;
  busy: boolean;
  onEdit: () => void;
  onSave: (changes: SettingChanges) => Promise<void>;
}) {
  const available = booksIn(words);
  const [daily, setDaily] = useState(`${settings.dailyWords}`);
  const [questions, setQuestions] = useState(`${settings.dailyQuestions}`);
  const [books, setBooks] = useState<readonly Book[]>(settings.books ?? available);
  const [fields, setFields] = useState<Record<string, string>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const picked = available.filter((book) => books.includes(book));
    try {
      setFields({});
      void onSave(
        readSettingChanges({
          dailyWords: daily.trim() === "" ? null : Number(daily),
          dailyQuestions: questions.trim() === "" ? null : Number(questions),
          // 모두 골랐으면 나중에 생기는 책도 넣는다.
          books: picked.length > 0 && picked.length === available.length ? null : picked,
        }),
      );
    } catch (error) {
      if (!(error instanceof InputError)) throw error;
      setFields(error.fields);
    }
  }

  return (
    <form className="settings-form" onSubmit={submit} noValidate>
      <fieldset disabled={busy || offline}>
        <legend className="hidden">오늘의 추천</legend>
        <div>
          <div className="cells">
            <div className="cell">
              <label htmlFor="daily">하루 단어 수</label>
              <input
                id="daily"
                type="number"
                inputMode="numeric"
                min={MIN_DAILY}
                max={MAX_DAILY}
                value={daily}
                aria-invalid={fields.dailyWords ? true : undefined}
                aria-describedby="daily-hint"
                onChange={(event) => {
                  onEdit();
                  setDaily(event.target.value);
                }}
              />
            </div>
          </div>
          <p id="daily-hint" className={fields.dailyWords ? "field-problem" : "hint"}>
            {fields.dailyWords ?? `${MIN_DAILY}개부터 ${MAX_DAILY}개까지 정할 수 있어요.`}
          </p>
        </div>
        <fieldset className="choice" aria-describedby="books-hint">
          <legend>새 단어를 낼 책</legend>
          <div className="picks many">
            {available.map((book) => (
              <label key={book}>
                <input
                  type="checkbox"
                  className="hidden"
                  checked={books.includes(book)}
                  onChange={() => {
                    onEdit();
                    setBooks((before) =>
                      BOOKS.filter((each) => before.includes(each) !== (each === book)),
                    );
                  }}
                />
                {BOOK_NAMES[book]}
              </label>
            ))}
          </div>
          <p id="books-hint" className={fields.books ? "field-problem" : "hint"}>
            {fields.books ?? "복습할 단어는 고르지 않은 책에서도 나와요."}
          </p>
        </fieldset>
        <div>
          <div className="cells">
            <div className="cell">
              <label htmlFor="questions">하루에 새로 풀 실전 문제 수</label>
              <input
                id="questions"
                type="number"
                inputMode="numeric"
                min={MIN_QUESTIONS}
                max={MAX_QUESTIONS}
                value={questions}
                aria-invalid={fields.dailyQuestions ? true : undefined}
                aria-describedby="questions-hint"
                onChange={(event) => {
                  onEdit();
                  setQuestions(event.target.value);
                }}
              />
            </div>
          </div>
          <p id="questions-hint" className={fields.dailyQuestions ? "field-problem" : "hint"}>
            {fields.dailyQuestions ??
              "25문제면 하루에 한 Day씩 30일에 모두 풀어요. 전에 틀린 문제는 여기에 더해서 나와요."}
          </p>
        </div>
      </fieldset>
      <button type="submit" className="primary start" disabled={busy || offline}>
        {busy ? "저장하는 중…" : "저장하기"}
      </button>
    </form>
  );
}

function copyText(copy: CopyState): string {
  switch (copy.kind) {
    case "idle": return "시트의 복습 상태도 맞춰 두었어요.";
    case "writing": return "시트에 복습 상태를 적는 중이에요.";
    case "waiting": return "복습 상태는 시험이 끝나고 기록을 다 올리면 시트에 적어요.";
    case "failed":
      return `시트에 복습 상태를 적지 못했어요. ${copy.message} 추천은 그대로 쓸 수 있고, 다음에 다시 적어요.`;
  }
}

function SyncStatus() {
  const { copy } = useStudy();
  const { records } = useRecords();
  return (
    <section className="panel" aria-labelledby="sync-title">
      <h2 id="sync-title">동기화 상태</h2>
      <RecordStatus />
      {records.ready && (
        <p className="hint">
          이 기기가 아는 기록 {number.format(records.entries.length)}개 ·{" "}
          {copyText(copy)}
        </p>
      )}
    </section>
  );
}

const RESULTS = {
  done: "다시 계산했어요.",
  not_read: "기록을 다시 읽지 못했어요. 전에 읽은 기록은 그대로 있어요. 위의 동기화 상태를 확인하고 다시 눌러 주세요.",
  not_copied: "다시 계산했지만 시트에 복습 상태를 적지 못했어요. 추천은 그대로 쓸 수 있고, 다음에 다시 적어요.",
};

function Rebuild({ offline }: { offline: boolean }) {
  const { study, history } = useStudy();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<keyof typeof RESULTS | null>(null);
  return (
    <section className="panel" aria-labelledby="rebuild-title">
      <h2 id="rebuild-title">전체 다시 계산</h2>
      <p className="hint">
        시트의 기록을 처음부터 다시 읽어 복습 상태를 새로 계산해요. 시트에서 기록을 직접 고쳤을 때
        쓰세요. 못 올린 기록은 지워지지 않아요.
      </p>
      <button
        type="button"
        disabled={busy || offline || !study}
        onClick={async () => {
          setBusy(true);
          setResult(null);
          setResult(await study!.rebuild());
          setBusy(false);
        }}
      >
        {busy ? "다시 계산하는 중…" : "전체 다시 계산"}
      </button>
      <p role="status">
        {result && RESULTS[result]}
        {result === "done" && ` 단어 ${number.format(history.size)}개의 복습 상태를 시트에 적었어요.`}
      </p>
    </section>
  );
}
