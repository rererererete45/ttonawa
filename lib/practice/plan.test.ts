import { describe, expect, test } from "vitest";
import type { LogEntry } from "@/lib/logs/rules";
import { addDays } from "@/lib/time";
import { makeQuestions, practiceLog } from "./fixture";
import { practiceHistoryOf } from "./history";
import { planPractice, type PracticePlan, type Why } from "./plan";
import { dayOf, type Kind, type Question } from "./rules";
import { dayProgress, inDay, missedQuestions, ofKinds, setsIn } from "./select";

const TODAY = "2026-12-28";
const KINDS: Kind[] = ["vocab", "vocab", "vocab", "vocab", "vocab", "pos", "pos", "link", "verb", "pronoun"];
const book = makeQuestions(30, KINDS);

const plan = (logs: readonly LogEntry[], { questions = book as readonly Question[], goal = 10, today = TODAY } = {}) =>
  planPractice({ questions, history: practiceHistoryOf(logs), goal, today });
const count = ({ picks }: PracticePlan, kind: Why["kind"]) => picks.filter(({ why }) => why.kind === kind).length;
const solve = (questions: readonly Question[], day: string, isRight: (question: Question) => boolean = () => true) =>
  questions.map((question) => practiceLog(question, day, isRight(question)));

describe("오늘의 실전 문제", () => {
  test("처음에는 Day 1을 순서대로 낸다", () => {
    const first = plan([]);
    expect(first.picks.map(({ question }) => question.question_id)).toEqual(inDay(book, 1).map(({ question_id }) => question_id));
    expect(first).toMatchObject({ goal: 10, done: 0, left: 10, next: { day: 1 }, waiting: 0, unsolved: 300, weakKinds: [] });
    // 300문제를 10문제씩 풀면 오늘을 넣어 30일이다.
    expect(first.finishOn).toBe(addDays(TODAY, 29));
  });

  test("매일 몫만큼 풀면 정답률과 관계없이 30일에 모두 한 번씩 푼다", () => {
    for (const rate of [2, 3, 10]) {
      let logs: LogEntry[] = [];
      for (let day = 0; day < 30; day += 1) {
        const today = addDays(TODAY, day);
        const { picks, left } = plan(logs, { today });
        expect(picks).toHaveLength(left);
        expect(new Set(picks.map(({ question }) => question.question_id)).size).toBe(left);
        logs = [...logs, ...picks.map(({ question }, index) => practiceLog(question, today, (index + day) % rate > 0))];
      }
      expect(plan(logs, { today: addDays(TODAY, 30) })).toMatchObject({ unsolved: 0, next: null, finishOn: null });
    }
  });

  test("푼 만큼 몫이 줄고, 마치면 한 묶음을 더 낸다", () => {
    const logs = solve(inDay(book, 1).slice(0, 4), TODAY);
    expect(plan(logs)).toMatchObject({ done: 4, left: 6, next: { day: 1 }, unsolved: 296 });
    const finished = plan(solve(inDay(book, 1), TODAY));
    expect(finished).toMatchObject({ done: 10, left: 0, next: { day: 2 } });
    expect(finished.picks).toHaveLength(10);
  });

  test("다시 풀 날이 된 문제를 새 문제에 더해서, 새 문제의 40%까지 낸다", () => {
    const wrong = solve(book.filter(({ day }) => day <= 2), addDays(TODAY, -3), ({ no }) => no > 3);
    const found = plan(wrong);
    expect(found).toMatchObject({ waiting: 6, left: 14 });
    expect([count(found, "again"), found.picks.length]).toEqual([4, 14]);
    expect(found.picks.find(({ why }) => why.kind === "again")!.why).toEqual({ kind: "again", days: 3 });
    // 하루 이르면 아직 내지 않는다.
    expect(plan(wrong, { today: addDays(TODAY, -1) }).waiting).toBe(0);
  });

  test("다시 풀 문제가 많이 밀리면 80%까지 늘리고, 새 문제의 수는 줄이지 않는다", () => {
    const wrong = (count: number) => solve(book.slice(0, count), addDays(TODAY, -3), () => false);
    const amounts = (count: number) => {
      const found = plan(wrong(count));
      return [found.picks.filter(({ why }) => why.kind === "again").length, found.left];
    };
    expect(amounts(8)).toEqual([4, 14]);
    expect(amounts(9)).toEqual([8, 18]);
    // 오늘 푼 것까지 세므로, 풀수록 몫이 줄었다 늘었다 하지 않는다.
    const logs = wrong(9);
    const half = [...logs, ...plan(logs).picks.slice(0, 9).map(({ question }) => practiceLog(question, TODAY))];
    expect(plan(half)).toMatchObject({ done: 9, left: 9 });
  });

  test("한 번도 다시 맞히지 못한 문제가 먼저다", () => {
    const [a, b] = inDay(book, 1);
    const logs = [
      practiceLog(a, addDays(TODAY, -20), false), practiceLog(a, addDays(TODAY, -15)),
      practiceLog(b, addDays(TODAY, -3), false),
    ];
    const again = (goal: number) => plan(logs, { goal }).picks.filter(({ why }) => why.kind === "again").map(({ question }) => question);
    expect(again(10)).toEqual([b, a]);
    expect(again(4)).toEqual([b]);
  });

  test("새 문제를 다 풀면 그 자리도 다시 풀 문제로 채운다", () => {
    const logs = solve(book, addDays(TODAY, -5), ({ no }) => no > 1);
    expect(plan(logs)).toMatchObject({ unsolved: 0, waiting: 30, left: 18, next: null });
  });

  test("약한 유형은 뒤의 Day에서 앞당기되, 하루 몫의 20%와 남은 날에 나눈 만큼을 넘지 않는다", () => {
    // 대명사 문제만 모두 틀렸다. 다시 풀 날은 아직이다.
    const logs = solve(book.filter(({ day }) => day <= 8), addDays(TODAY, -1), ({ kind }) => kind !== "pronoun");
    const found = plan(logs);
    expect(found.weakKinds).toEqual(["pronoun"]);
    const weak = found.picks.filter(({ why }) => why.kind === "weak").map(({ question }) => question);
    expect(weak.map(({ kind, day }) => [kind, day])).toEqual([["pronoun", 9]]);
    expect(count(found, "day")).toBe(9);
    // 하루 몫이 크면 더 앞당긴다.
    const large = plan(logs, { goal: 40 }).picks.filter(({ why }) => why.kind === "weak");
    expect(large.map(({ question }) => question.kind)).toEqual(["pronoun", "pronoun", "pronoun", "pronoun"]);
  });

  test("보관한 문제는 내지 않는다", () => {
    const questions = book.map((question) => ({ ...question, archived: question.day === 1 }));
    expect(plan(solve(inDay(book, 1), addDays(TODAY, -9), () => false), { questions })).toMatchObject({ next: { day: 2 }, waiting: 0, unsolved: 290 });
  });
});

describe("직접 고른 범위", () => {
  const logs = [
    ...solve(inDay(book, 1), "2026-12-20", ({ no }) => no > 2),
    ...solve(inDay(book, 2).slice(0, 1), "2026-12-27", () => false),
  ];
  const history = practiceHistoryOf(logs);

  test("Day마다 푼 수와 처음에 맞힌 수를 센다", () => {
    const days = dayProgress(book, history);
    expect(days).toHaveLength(30);
    expect(days.slice(0, 3)).toEqual([
      { day: 1, total: 10, solved: 10, rights: 8 }, { day: 2, total: 10, solved: 1, rights: 0 },
      { day: 3, total: 10, solved: 0, rights: 0 },
    ]);
  });

  test("시트에 더한 문제집은 처음부터 있던 문제를 다 푼 다음에 이어서 나온다", () => {
    const added = book.slice(0, 12).map((question, at) => ({ ...question, question_id: `가짜-01-${String(at + 1).padStart(3, "0")}`, set: "가짜", day: 1, no: at + 1 }));
    const all = [...added, ...book];
    expect(setsIn(all)).toEqual(["", "가짜"]);
    expect(dayProgress(all, history, "가짜")).toEqual([{ day: 1, total: 12, solved: 0, rights: 0 }]);
    expect(inDay(all, 1)).toHaveLength(10);
    const next = (logged: readonly LogEntry[]) => plan(logged, { questions: all }).next!;
    expect(dayOf(next([]))).toBe("Day 1");
    expect(dayOf(next(solve(book, "2026-12-01", () => true)))).toBe("가짜 Day 1");
  });

  test("유형을 고르면 안 푼 문제가 먼저, 푼 문제는 오래된 것부터다", () => {
    const found = ofKinds(book, history, ["vocab", "pronoun"]);
    expect(found).toHaveLength(180);
    expect([found[0], found.at(-1)].map((each) => each!.question_id)).toEqual(["P-02-002", "P-02-001"]);
    expect(found.at(-2)!.day).toBe(1);
  });

  test("틀린 문제는 다시 풀 날이 된 것부터 보인다", () => {
    expect(missedQuestions(book, history, TODAY).map(({ question_id }) => question_id)).toEqual(["P-01-001", "P-01-002", "P-02-001"]);
  });
});
