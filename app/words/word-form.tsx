"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useLeaveGuard } from "@/app/leave-guard";
import { Switch } from "@/app/switch";
import type { SaveResult } from "@/lib/words/client";
import { InputError } from "@/lib/words/input";
import type { NewWord, Word } from "@/lib/words/rules";
import { SignInLink } from "./load-status";
import { useWords } from "./words-context";

export type FormValues = NewWord & Pick<Word, "archived">;
/** 저장 여부를 모를 때 목록을 새로 읽어 확인한 결과 */
export type CheckResult = "saved" | "not_saved" | "signed_out" | "failed";

type Phase = "idle" | "saving" | "unknown" | "checking" | "saved";

const TEXT_FIELDS = [
  { name: "word", label: "영어 단어", lang: "en" },
  { name: "pos", label: "품사", hint: "예: 명사, 동사, 숙어" },
  { name: "meaning", label: "뜻", hint: "여러 개면 쉼표로 나눠 주세요." },
  { name: "topic", label: "주제", optional: true },
  { name: "memo", label: "메모", optional: true },
] as const;

export function WordForm({
  initial, showTopic, showArchived, submitLabel, onCancel, onSave, onCheck,
}: {
  initial: FormValues;
  showTopic: boolean;
  showArchived: boolean;
  submitLabel: string;
  /** 저장하지 않은 내용이 있으면 확인을 받은 뒤에 부른다. */
  onCancel: () => void;
  /** 값이 틀리면 InputError를 던진다. 저장되면 부르는 쪽이 이 화면을 닫는다. */
  onSave: (values: FormValues) => Promise<SaveResult>;
  onCheck: (values: FormValues) => Promise<CheckResult>;
}) {
  const id = useId();
  const { offline } = useWords();
  const [values, setValues] = useState(initial);
  const [phase, setPhase] = useState<Phase>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; signIn?: boolean } | null>(null);
  const dirty =
    phase !== "saved" &&
    (Object.keys(initial) as (keyof FormValues)[]).some((name) => values[name] !== initial[name]);
  const { dialog, leave } = useLeaveGuard(dirty, undefined, undefined, onCancel);
  // 화면이 다시 그려지기 전에 두 번 눌러도 한 번만 보낸다.
  const busy = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const alert = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wrong = form.current!.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (wrong) wrong.focus();
    else if (message) alert.current?.focus();
  }, [errors, message]);

  async function run(next: Phase, work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPhase(next);
    setMessage(null);
    setErrors({});
    try {
      await work();
    } finally {
      busy.current = false;
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    // 저장 여부를 모르는 동안에는 다시 보내지 않는다.
    if (phase !== "idle" || offline) return;
    void run("saving", async () => {
      let result: SaveResult;
      try {
        result = await onSave(values);
      } catch (error) {
        if (!(error instanceof InputError)) throw error;
        result = { kind: "invalid", fields: error.fields };
      }
      if (result.kind === "saved") return setPhase("saved");
      setPhase(result.kind === "unknown" ? "unknown" : "idle");
      if (result.kind === "invalid") {
        setErrors(result.fields);
        if (result.fields._) setMessage({ text: result.fields._ });
      } else if (result.kind === "signed_out") {
        setMessage({
          text: "로그인이 만료돼 저장하지 못했어요. 새 탭에서 로그인한 뒤 돌아와 다시 저장해 주세요. 적은 내용은 그대로 있어요.",
          signIn: true,
        });
      } else if (result.kind === "failed") {
        setMessage({ text: `저장하지 못했어요. ${result.message}` });
      } else {
        setMessage({
          text: "저장됐는지 알 수 없어요. 다시 저장하기 전에 목록을 새로 읽어 확인해 주세요.",
        });
      }
    });
  }

  const check = () =>
    void run("checking", async () => {
      const result = await onCheck(values);
      if (result === "saved") return setPhase("saved");
      setPhase(result === "not_saved" ? "idle" : "unknown");
      setMessage(
        result === "not_saved"
          ? { text: "확인해 보니 저장되지 않았어요. 다시 저장해 주세요." }
          : result === "signed_out"
            ? { text: "로그인이 만료됐어요. 새 탭에서 로그인한 뒤 다시 확인해 주세요.", signIn: true }
            : { text: "목록을 읽지 못해 아직 확인하지 못했어요. 잠시 뒤 다시 확인해 주세요." },
      );
    });

  return (
    <>
      <form ref={form} className="word-form" onSubmit={submit} noValidate>
        <fieldset disabled={phase !== "idle"}>
          <div className="cells">
            {TEXT_FIELDS.filter(({ name }) => name !== "topic" || showTopic).map((field) => {
              const { name, label } = field;
              const error = errors[name];
              const hint = "hint" in field ? field.hint : undefined;
              const props = {
                id: `${id}-${name}`,
                value: values[name],
                placeholder: "optional" in field ? "선택" : "필수",
                "aria-invalid": error ? true : undefined,
                "aria-describedby": error || hint ? `${id}-${name}-note` : undefined,
                onChange: (event: { target: { value: string } }) =>
                  setValues((before) => ({ ...before, [name]: event.target.value })),
              };
              return (
                <div key={name} className="field">
                  <label htmlFor={props.id}>{label}</label>
                  {name === "memo" ? (
                    <textarea rows={3} {...props} />
                  ) : (
                    <input
                      type="text"
                      autoComplete="off"
                      {...("lang" in field && {
                        lang: field.lang,
                        autoCapitalize: "none",
                        spellCheck: false,
                      })}
                      {...props}
                    />
                  )}
                  {(error || hint) && (
                    <p id={`${id}-${name}-note`} className={error ? "field-error" : "hint"}>
                      {error ?? hint}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {showArchived && (
            <div>
              <div className="cells">
                <Switch
                  label="보관하기" on={values.archived}
                  onChange={(archived) => setValues((before) => ({ ...before, archived }))}
                />
              </div>
              <p className="hint">보관한 단어는 시험에 내지 않아요.</p>
            </div>
          )}
        </fieldset>
        {message && (
          <div ref={alert} className="status problem" role="alert" tabIndex={-1}>
            <p>{message.text}</p>
            {message.signIn && <SignInLink newTab />}
          </div>
        )}
        {offline && phase === "idle" && (
          <p className="offline-note" role="status">
            인터넷이 끊겨서 지금은 저장할 수 없어요. 연결되면 이어서 저장해 주세요.
          </p>
        )}
        <div className="actions">
          {phase === "unknown" || phase === "checking" ? (
            <button type="button" className="primary" disabled={phase === "checking"} onClick={check}>
              {phase === "checking" ? "확인하는 중…" : "목록 새로 읽기"}
            </button>
          ) : (
            <button type="submit" className="primary" disabled={phase !== "idle" || offline}>
              {phase === "idle" ? submitLabel : "저장하는 중…"}
            </button>
          )}
          <button type="button" onClick={() => leave(onCancel)}>
            취소
          </button>
        </div>
      </form>
      {dialog}
    </>
  );
}
