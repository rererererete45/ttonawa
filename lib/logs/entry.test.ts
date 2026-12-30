import { expect, test } from "vitest";
import { choose, giveUp, NO_COACH, startSession, submitTyped, type Session, NONE, NONE_TEXT, reveal } from "@/lib/quiz/session";
import type { Word } from "@/lib/words/rules";
import { deviceOf, toLogEntry } from "./entry";
import { readEntries } from "./input";

const word = (no: number, meaning: string): Word =>
  ({
    word_id: `A-01-${String(no).padStart(3, "0")}`, book: "A", day: 1, no, topic: "채용",
    word: `madeup${"abcdefgh"[no]}`, pos: "명사", meaning, memo: "", archived: false, updated_at: "",
  }) as Word;
const words = ["가", "나", "다", "라", "마"].map((meaning, no) => word(no + 1, meaning));

/** 원하는 유형의 문제가 나오는 씨앗을 찾는다. */
function ask(type: string): Session {
  for (let seed = 1; ; seed++) {
    const session = startSession(words, words, seed, {
      coach: { ...NO_COACH, stageOf: () => "known" }, extras: { hear: true, type: true, recall: false },
    });
    if (session.question!.type === type) return session;
  }
}
const RUN = { session_id: crypto.randomUUID(), scope: "range", device: "mac" } as const;
const log = (session: Session, now = 0) =>
  toLogEntry(session.answers.at(-1)!, session.pool.entries.get(session.answers.at(-1)!.word_id)!.word, RUN, now, crypto.randomUUID());

test("시험에서 나온 답은 서버의 검사를 모두 통과한다", () => {
  const choice = ask("en2ko");
  const right = choice.question!.options.findIndex(({ word_id }) => word_id === choice.question!.word.word_id);
  const typing = ask("type");
  const entries = [
    // 등급이 갈리는 시간의 앞뒤에서도 기록된 시간과 등급이 맞아야 한다.
    ...[6999.6, 7000, 7000.3, 7000.6, 9e9].map((ms) => log(choose(choice, right, ms))),
    log(choose(choice, (right + 1) % 4, 10)),
    log(giveUp(typing, 15000.4)),
    log(submitTyped(typing, typing.question!.word.word, 15000.4)),
    log(submitTyped(typing, `wrong\tanswer ${"x".repeat(600)}`, 5)),
  ];
  expect(readEntries(entries)).toEqual({ entries, rejected: [] });
  expect(entries.map(({ grade }) => grade)).toEqual([3, 3, 3, 2, 2, 1, 1, 3, 1]);
});

test("보기를 가리고 낸 문제와 보기에 없다는 답도 서버가 받는다", () => {
  const entries: ReturnType<typeof log>[] = [];
  for (let seed = 1; entries.length < 40; seed++) {
    const asked = startSession(words, words, seed, { coach: NO_COACH, extras: { hear: false, type: false, recall: true } });
    entries.push(log(choose(reveal(asked, 900), seed % 2 ? NONE : 0, 2000)));
  }
  expect(readEntries(entries)).toEqual({ entries, rejected: [] });
  expect(entries.some(({ user_answer }) => user_answer === NONE_TEXT)).toBe(true);
});

test("날짜는 한국 시간 자정에 바뀐다", () => {
  const session = choose(ask("en2ko"), 0, 1);
  const at = (utc: string) => log(session, Date.parse(utc)).answered_at;
  expect(at("2026-12-27T14:59:59.999Z")).toBe("2026-12-27T23:59:59.999+09:00");
  expect(at("2026-12-27T15:00:00.000Z")).toBe("2026-12-28T00:00:00.000+09:00");
});

test.each([
  ["Mozilla/5.0 (Linux; Android 16; SM-S926N) Chrome/140 Mobile", "android"],
  ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140", "windows"],
  ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/140", "mac"],
  ["Mozilla/5.0 (X11; Linux x86_64) Chrome/140", "other"],
])("기기를 알아본다: %s", (agent, device) => expect(deviceOf(agent)).toBe(device));

test("일본어 유형은 일본어 번호에만, 영어 유형은 영어 번호에만 받는다", () => {
  const at = (word_id: string, q_type: "ja_read" | "en2ko", grade: 3 | null = 3) => ({
    ...log(choose(ask("en2ko"), 0, 1)), word_id, q_type, correct: true, grade, log_id: crypto.randomUUID(),
  });
  const [ja, en] = [at("J-01-001", "ja_read"), at("A-01-001", "en2ko")];
  expect(readEntries([ja, en]).entries).toHaveLength(2);
  expect(readEntries([at("A-01-001", "ja_read"), at("J-01-001", "en2ko"), at("J-01-001", "ja_read", null)])).toMatchObject({ entries: [] });
});
