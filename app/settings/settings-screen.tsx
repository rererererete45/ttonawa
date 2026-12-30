"use client";

import {
  useEffect, useEffectEvent, useId, useMemo, useRef, useState, type ComponentType, type FormEvent, type MouseEvent,
  type PointerEvent,
} from "react";
import { NoSheet } from "@/app/ja/no-sheet";
import { useLanguage } from "@/app/language";
import { NewVersion, OfflineStatus } from "@/app/offline";
import { Effects, ExtraTypes } from "@/app/quiz/effects";
import { RecordStatus, useRecords } from "@/app/records";
import { SignOutButton } from "@/app/sign-out-button";
import { Bone, Skeleton } from "@/app/skeleton";
import { useSettings, useStudy } from "@/app/study";
import { CopyDiagnosis } from "@/app/trouble";
import { LoadStatus, SignInLink } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import type { ApiFailure } from "@/lib/logs/client";
import {
  MAX_DAILY, MAX_QUESTIONS, MIN_DAILY, MIN_QUESTIONS, readSettingChanges, type SettingChanges, type Settings,
} from "@/lib/settings/rules";
import type { SettingsStore } from "@/lib/settings/store";
import { PACES, type Pace } from "@/lib/japanese/pace";
import type { CopyState } from "@/lib/study/study";
import { InputError } from "@/lib/words/input";
import { placesOf } from "@/lib/words/places";
import type { Book, Word } from "@/lib/words/rules";
import { BOOK_NAMES, BOOKS, booksIn } from "@/lib/words/view";

const number = new Intl.NumberFormat("ko-KR");

export function SettingsScreen() {
  const { data, offline } = useWords();
  const { settings, known, problem, store } = useSettings();
  const isJapanese = useLanguage() === "ja";
  const Fields = isJapanese ? PaceFields : SettingsFields;
  return (
    <main className="page settings">
      <h1>{isJapanese ? "일본어 설정" : "설정"}</h1>
      <LoadStatus waiting={<FormSkeleton />} />
      {data && store && (known || problem) && (
        <SettingsForm Fields={Fields} settings={settings} words={data.words} store={store} offline={offline} />
      )}
      {data && store && !known && !problem && (
        <FormSkeleton />
      )}
      {data && (
        <section aria-labelledby="extras-title">
          <h2 id="extras-title">{isJapanese ? "일본어 시험" : "단어 시험"}</h2>
          <ExtraTypes />
        </section>
      )}
      {data && (
        <section aria-labelledby="effects-title">
          <h2 id="effects-title">채점할 때</h2>
          <Effects />
        </section>
      )}
      <section aria-labelledby="sync-title">
        <h2 id="sync-title">기록</h2>
        <SyncStatus />
        <Rebuild offline={offline} />
      </section>
      <Shortcuts />
      <About />
      <SignOutButton />
    </main>
  );
}

/** 자판으로 푸는 방법. 자판과 마우스를 쓰는 기기에서만 보인다. */
function Shortcuts() {
  const isJapanese = useLanguage() === "ja";
  return (
    <section className="shortcuts" aria-labelledby="shortcuts-title">
      <h2 id="shortcuts-title">자판으로 풀기</h2>
      <dl className="panel facts">
        {SHORTCUTS.filter(([what]) => !isJapanese || !what.includes("듣기에서") && !what.includes("(듣기)")).map(([what, ...keys]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>
              {keys.map((key) => (
                <kbd key={key}>{key}</kbd>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
const SHORTCUTS = [
  ["떠올렸으면 보기 열기", "Enter"],
  ["답 고르기", "1", "2", "3", "4"],
  ["보기에 없어요", "5"],
  ["실전 문제와 듣기에서 답 고르기", "A", "B", "C", "D"],
  ["다음으로", "Enter"],
  ["발음 듣기 (단어 시험)", "P"],
  ["다시 듣기 (듣기)", "R"],
] as const;

/** 문제가 생겼을 때 알려 줄 것과, 빌려 쓴 것의 출처 */
function About() {
  return (
    <section aria-labelledby="about-title">
      <h2 id="about-title">앱 정보</h2>
      <div className="panel about">
        <dl className="facts">
          <div>
            <dt>버전</dt>
            <dd>{process.env.APP_BUILD}</dd>
          </div>
          <div>
            <dt>글꼴</dt>
            <dd>
              Pretendard
              <br />
              Atkinson Hyperlegible Next
              <br />
              BIZ UDPGothic
            </dd>
          </div>
          <div>
            <dt>그림</dt>
            <dd>이라스토야</dd>
          </div>
        </dl>
        <CopyDiagnosis />
        <p className="hint">문제를 알릴 때 붙여 넣으세요. 단어, 기록, 이메일은 들어 있지 않아요.</p>
      </div>
    </section>
  );
}

const FormSkeleton = () => (
  <Skeleton label="설정을 읽는 중이에요" className="form-skeleton">
    <Bone width={6} />
    <div className="cells">
      {[0, 1].map((index) => (
        <div key={index} className="cell form-bone">
          <Bone width={5} height={1.25} />
          <Bone width={8.5} height={2.75} />
        </div>
      ))}
    </div>
    <Bone height={2.75} />
    <Bone height={2.75} />
  </Skeleton>
);

function problemText(problem: ApiFailure): string {
  switch (problem.kind) {
    case "signed_out": return "로그인이 만료돼 저장하지 못했어요.";
    case "other_account": return "다른 계정으로 로그인돼 있어 저장하지 못했어요.";
    case "failed": return `저장하지 못했어요. ${problem.message}`;
    case "unknown": return "저장됐는지 확인하지 못했어요. 지금 보이는 값을 확인하고 다시 저장해 주세요.";
  }
}

interface FieldsProps {
  settings: Settings;
  words: readonly Word[];
  offline: boolean;
  busy: boolean;
  onEdit: () => void;
  onSave: (changes: SettingChanges) => Promise<void>;
}

function SettingsForm({
  Fields, settings, words, store, offline,
}: {
  Fields: ComponentType<FieldsProps>;
  settings: Settings;
  words: readonly Word[];
  store: SettingsStore;
  offline: boolean;
}) {
  const [result, setResult] = useState<"busy" | "saved" | ApiFailure | null>(null);
  const failure = typeof result === "object" ? result : null;
  return (
    <div>
      <Fields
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

/** 30일 커리큘럼을 며칠에 나눠 볼지. 고르면 바로 저장한다. */
function PaceFields({ settings: { japanesePace }, words, offline, busy, onEdit, onSave }: FieldsProps) {
  const total = words.filter(({ archived }) => !archived).length;
  if (total === 0) return <NoSheet />;
  return (
    <form className="settings-form">
      <fieldset className="choice" disabled={busy || offline} aria-describedby="pace-hint">
        <legend>커리큘럼을 끝내는 기간</legend>
        <div className="picks">
          {PACES.map((pace) => (
            <label key={pace}>
              <input
                type="radio" name="pace" className="hidden" checked={pace === japanesePace}
                onChange={() => {
                  onEdit();
                  void onSave({ japanesePace: pace });
                }}
              />
              {pace}일
            </label>
          ))}
        </div>
        <p id="pace-hint" className="hint">
          {PACE_NOTES[japanesePace].plan} 하루에 새 단어 약 {Math.round(total / japanesePace)}개이고, 복습까지 하면{" "}
          {PACE_NOTES[japanesePace].time}쯤 걸려요. 도중에 바꿔도 하던 자리에서 이어져요.
        </p>
      </fieldset>
    </form>
  );
}
/** 걸리는 시간은 커리큘럼을 처음부터 끝까지 흉내 낸 하루 평균이다 (명세서 6.6). */
const PACE_NOTES: Record<Pace, { plan: string; time: string }> = {
  30: { plan: "하루에 한 일차씩 봐요.", time: "1시간" },
  60: { plan: "한 일차를 이틀에 나눠 봐요.", time: "40분" },
  90: { plan: "한 일차를 사흘에 나눠 봐요.", time: "30분" },
};

function SettingsFields({ settings, words, offline, busy, onEdit, onSave }: FieldsProps) {
  const available = booksIn(words);
  const [daily, setDaily] = useState(`${settings.dailyWords}`);
  const [questions, setQuestions] = useState(`${settings.dailyQuestions}`);
  const [books, setBooks] = useState<readonly Book[]>(settings.books ?? available);
  const [fields, setFields] = useState<Record<string, string>>({});
  const { history } = useStudy();
  const unseen = useMemo(
    () => words.filter((word) =>
      !word.archived && !history.has(word.word_id) && placesOf(word).some(({ book }) => books.includes(book))).length,
    [words, history, books],
  );
  const isSame = daily === `${settings.dailyWords}` && questions === `${settings.dailyQuestions}`
    && books.join() === (settings.books ?? available).join();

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
        <legend className="hidden">하루에 풀 양</legend>
        <section aria-labelledby="daily-title">
          <h2 id="daily-title">하루에 풀 양</h2>
          <div className="cells">
            <Stepper
              label="새 단어" value={daily} least={MIN_DAILY} most={MAX_DAILY} problem={fields.dailyWords}
              hint={`${MIN_DAILY}개부터 ${MAX_DAILY}개까지`}
              onChange={(value) => {
                onEdit();
                setDaily(value);
              }}
            />
            <Stepper
              label="새 실전 문제" value={questions} least={MIN_QUESTIONS} most={MAX_QUESTIONS} problem={fields.dailyQuestions}
              hint="25문제면 하루에 한 Day"
              onChange={(value) => {
                onEdit();
                setQuestions(value);
              }}
            />
          </div>
          <p className="hint">
            {unseen > 0 && Number(daily) > 0 &&
              `고른 책에 안 본 단어가 ${number.format(unseen)}개 있어요. 하루 ${daily}개면 ${number.format(Math.ceil(unseen / Number(daily)))}일에 모두 봐요. `}
            복습할 단어와 전에 틀린 문제는 여기에 더해서 나와요.
          </p>
        </section>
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
      </fieldset>
      {/* 바꾼 것이 있을 때만 나온다. */}
      {(!isSame || busy) && (
        <button type="submit" className="primary start" disabled={busy || offline}>
          {busy ? "저장하는 중…" : "저장하기"}
        </button>
      )}
    </form>
  );
}

const STEP = 5;
const HOLD_MS = 400;
const REPEAT_MS = 90;

/** 다섯씩 올리고 내리는 수. 누르고 있으면 이어서 바뀌고, 가운데를 눌러 바로 적을 수도 있다. */
function Stepper({
  label, value, least, most, hint, problem, onChange,
}: {
  label: string;
  value: string;
  least: number;
  most: number;
  hint: string;
  problem?: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const now = Number(value) || 0;
  // 12에서 올리면 17이 아니라 15가 된다.
  const move = (by: 1 | -1) => {
    const next = by > 0 ? Math.floor(now / STEP) * STEP + STEP : Math.ceil(now / STEP) * STEP - STEP;
    onChange(`${Math.min(most, Math.max(least, next))}`);
  };

  const [held, setHeld] = useState<1 | -1 | null>(null);
  // 누르고 있는 동안 바뀐 뒤에 손을 떼면 click이 한 번 더 온다.
  const repeated = useRef(false);
  const repeat = useEffectEvent((by: 1 | -1) => {
    // 끝에 닿으면 단추가 꺼져 손을 뗀 것도, click도 오지 않는다.
    const ended = by > 0 ? now >= most : now <= least;
    repeated.current = !ended;
    if (ended) setHeld(null);
    else move(by);
  });
  useEffect(() => {
    if (held === null) return;
    let timer = setTimeout(function again() {
      repeat(held);
      timer = setTimeout(again, REPEAT_MS);
    }, HOLD_MS);
    return () => clearTimeout(timer);
  }, [held]);
  const release = () => setHeld(null);
  const hold = (by: 1 | -1) => ({
    onPointerDown: (event: PointerEvent) => {
      repeated.current = false;
      if (event.button === 0) setHeld(by);
    },
    onPointerUp: release,
    onPointerLeave: release,
    onPointerCancel: release,
    onContextMenu: (event: MouseEvent) => event.preventDefault(),
    onClick: () => {
      if (!repeated.current) move(by);
      repeated.current = false;
    },
  });
  return (
    <div className="cell">
      <label htmlFor={id}>
        {label}
        <small id={`${id}-hint`} className={problem ? "field-problem" : undefined}>
          {problem ?? hint}
        </small>
      </label>
      <div className="stepper">
        <button type="button" aria-label={`${label} 줄이기`} disabled={now <= least} {...hold(-1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14" />
          </svg>
        </button>
        <input
          id={id} type="number" inputMode="numeric" min={least} max={most} value={value}
          aria-invalid={problem ? true : undefined} aria-describedby={`${id}-hint`}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="button" aria-label={`${label} 늘리기`} disabled={now >= most} {...hold(1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 12h14M12 5v14" />
          </svg>
        </button>
      </div>
    </div>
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
    <div className="panel sync">
      <RecordStatus />
      {records.ready && (
        <p className="hint">
          이 기기가 아는 기록은 {number.format(records.entries.length)}개예요. {copyText(copy)}
        </p>
      )}
      <NewVersion />
      <OfflineStatus />
    </div>
  );
}

const RESULTS = {
  done: "다시 계산했어요.",
  not_read: "기록을 다시 읽지 못했어요. 전에 읽은 기록은 그대로 있어요. 위의 기록 상태를 확인하고 다시 눌러 주세요.",
  not_copied: "다시 계산했지만 시트에 복습 상태를 적지 못했어요. 추천은 그대로 쓸 수 있고, 다음에 다시 적어요.",
};

function Rebuild({ offline }: { offline: boolean }) {
  const { study, history } = useStudy();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<keyof typeof RESULTS | null>(null);
  return (
    <div className="panel sync">
      <h3>전체 다시 계산</h3>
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
    </div>
  );
}
