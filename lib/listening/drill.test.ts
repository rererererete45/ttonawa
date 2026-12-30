import { expect, test } from "vitest";
import type { LogEntry } from "@/lib/logs/rules";
import { practiceHistoryOf } from "@/lib/practice/history";
import { createRandom } from "@/lib/quiz/random";
import { addDays } from "@/lib/time";
import { planDrill, poolOf, shareOut, spread, takeTurns } from "./drill";
import { composeExam, examsOf, examSession, minutesOf, mockTestsOf, partsOf, REAL, scoreOf, SIZES, withoutSealed } from "./exam";
import { sampleLine } from "./fixture";
import type { Article, Role, ToeicPart } from "./rules";
import { countOf, idsOf, isForExam, levelOf, studyOf, tasksOf, type Task } from "./tasks";

const TODAY = "2027-01-20";
const ASKED = ["When will the zorp open?", "Where is the quando?", "Who blimmed it?", "What is a zorp?", "Why is it late?",
  "How far is it?", "Is it open?", "Isn't it open?", "Now or later?", "Could you blim it?", "The zorp is late."];
const TALKED = ["What are the speakers discussing?", "What does the man ask the woman to do?", "What will the man do next?"];
const BOOKS = ["지어낸 START", "지어낸 교재", "지어낸 900+"];

/** 줄마다 역할과 글을 적어 편을 만든다. */
function article(book: number, part: ToeicPart, lines: [Role, string][], graphicAt = -1): Article {
  const id = `${book}-01`;
  const made = lines.map(([role, en], index) => {
    const line = sampleLine(index + 1, en, index * 6, `뜻 ${book}-${index}`);
    return { ...line, line_id: `L${id}-${String(index + 1).padStart(3, "0")}`, role };
  });
  return {
    id, book, no: 1, section: `Part ${part}`, unit: `${BOOKS[book % 3]} / 1강`, track: id, title: "지어낸 편", title_ko: "", terms: [], lines: made,
    questions: part === 1 ? [] : made.filter(({ role }) => role === "Q").map(({ line_id }, at) => ({
      line_id, choices: part === 2 ? [] : ["a", "b", "c", "d"], answer: 0, also: [], evidence: [], graphic: at === graphicAt ? "a | b" : "", note: "",
    })),
  };
}
const photos = (book: number) => article(book, 1, Array.from({ length: 12 }, (_, at) =>
  [(["A", "B", "C", "D"] as const)[at % 4], ["A man is blimming.", "A zorp is on a desk.", "A zorp has been blimmed.", "A zorp is being blimmed."][at % 4]]));
const replies = (book: number) => article(book, 2, ASKED.flatMap((asked): [Role, string][] => [["Q", asked], ["A", "Yes."], ["B", "No."], ["C", "Zorp."]]));
const talk = (book: number) => article(book, 3, [["M", "Hello zorp."], ["W", "Hello quando."], ...TALKED.map((asked): [Role, string] => ["Q", asked])], book % 4 === 0 ? 2 : -1);
const speech = (book: number) => article(book, 4, [["M", "Hello zorps."], ...TALKED.map((asked): [Role, string] => ["Q", asked])]);
const range = (from: number, count: number) => Array.from({ length: count }, (_, at) => from + at);
const tasks = tasksOf([
  ...range(1, 12).map(photos), ...range(20, 15).map(replies), ...range(40, 30).map(talk), ...range(70, 24).map(speech),
]);

let made = 0;
const entry = (word_id: string, day: string, correct: boolean, part: number, session_id = `s-${day}`): LogEntry => ({
  log_id: `log-${++made}`, session_id, answered_at: `${day}T10:00:00.${String(made % 1000).padStart(3, "0")}+09:00`, word_id, word: "zorp",
  q_type: `part${part}` as LogEntry["q_type"], scope: "range", attempt: 1, correct, user_answer: "", response_ms: 900, grade: null, device: "mac", example_id: "",
});
const historyOf = (entries: readonly LogEntry[]) => practiceHistoryOf(entries, () => true);
const plan = (part: ToeicPart, entries: readonly LogEntry[], options: Partial<Parameters<typeof planDrill>[0]> = {}) => {
  const heard = historyOf(entries);
  return planDrill({ ...poolOf(tasks, heard)[part], heard, today: TODAY, count: 20, random: createRandom(5), ...options });
};
const kindsOf = (list: readonly Task[]) => list.map(({ questions }) => questions[0].kind);

test("파트마다 문제를 모으고 교재의 이름으로 난이도를 정한다", () => {
  const { 1: one, 2: two, 3: three } = poolOf(tasks, new Map());
  // 사진 하나에서 네 문제가 나오지만 같은 묶음이다.
  expect([one.study.total, new Set(one.tasks.map(({ group }) => group)).size]).toEqual([144, 36]);
  expect(one.tasks[1]).toMatchObject({ from: 0, to: 3, isReal: true, questions: [{ kind: "thing" }] });
  expect([two.study.total, three.study.total, three.tasks.length]).toEqual([165, 90, 30]);
  expect(three.tasks[0]).toMatchObject({ from: 0, to: 1, questions: [{ kind: "topic" }, { kind: "ask" }, { kind: "graphic" }] });
  expect(["시원스쿨 550+ / 1강", "비밀과외 START / 1강", "비밀과외 / 1강", "시원스쿨 700+", "시원스쿨 900+"].map((unit) => levelOf({ unit }))).toEqual([1, 1, 2, 2, 3]);
});

test("비율대로 나누고, 남는 자리는 많이 모자란 것부터 준다", () => {
  expect(shareOut({ a: 1, b: 1, c: 2 }, 8)).toEqual(["a", "a", "b", "b", "c", "c", "c", "c"]);
  expect(shareOut({ a: 1, b: 3 }, 3)).toHaveLength(3);
});

test("처음에는 유형을 고루 섞고, 기초부터 내며, 시험에 쓸 것은 내지 않는다", () => {
  const { tasks: picks, fresh, again, weak } = plan(2, []);
  expect([picks.length, fresh, again, weak]).toEqual([20, 20, 0, 0]);
  expect(new Set(kindsOf(picks)).size).toBeGreaterThanOrEqual(9);
  expect(picks.some(isForExam)).toBe(false);
  expect(picks.filter(({ level }) => level === 1).length).toBeGreaterThan(10);
  // When 음원에 When만 모여 있어도 같은 유형이 이어지지 않는다.
  const kinds = kindsOf(picks);
  expect(kinds.filter((kind, at) => kind === kinds[at + 1])).toEqual([]);
  expect(new Set(picks.map(({ group }) => group)).size).toBe(20);
  // 한 사진에서는 한 문제만 낸다.
  expect(new Set(plan(1, []).tasks.map(({ group }) => group)).size).toBe(20);
});

test("틀린 문제는 사흘 뒤부터 다시 내고, 약한 유형을 더 낸다", () => {
  const two = tasks.filter(({ part }) => part === 2);
  const solve = (task: Task, day: string, correct: boolean) => entry(task.questions[0].id, day, correct, 2);
  const whens = two.filter((task) => task.questions[0].kind === "when" && !isForExam(task)).slice(0, 5);
  const others = two.filter((task) => task.questions[0].kind !== "when").slice(0, 40);
  const entries = [...whens.map((task) => solve(task, addDays(TODAY, -3), false)), ...others.map((task) => solve(task, addDays(TODAY, -3), true))];
  expect(studyOf(2, two, historyOf(entries)).weakKinds).toEqual(["when"]);
  const { tasks: picks, again, weak, waiting } = plan(2, entries);
  expect([picks.length, again, waiting]).toEqual([20, 5, 5]);
  expect(weak).toBeGreaterThan(0);
  expect(kindsOf(picks).filter((kind) => kind === "when").length).toBeGreaterThanOrEqual(7);
  // 이틀째에는 아직 내지 않는다.
  expect(plan(2, entries.map((each) => ({ ...each, answered_at: each.answered_at.replace(addDays(TODAY, -3), addDays(TODAY, -2)) }))).again).toBe(0);
  // 다시 풀 것이 많아도 새 문제의 자리를 남긴다.
  const many = two.slice(0, 60).map((task) => solve(task, addDays(TODAY, -5), false));
  expect(plan(2, many).again).toBe(12);
});

test("유형을 고르면 그 유형만 내고, 다 풀었으면 오래전에 푼 것부터 낸다", () => {
  expect(new Set(kindsOf(plan(2, [], { kinds: ["neg"], count: 5 }).tasks))).toEqual(new Set(["neg"]));
  const all = idsOf(tasks.filter(({ part }) => part === 3)).map((id, at) => entry(id, addDays(TODAY, at < 9 ? -40 : -20), true, 3));
  const { tasks: picks, old, fresh } = plan(3, all, { count: 9 });
  expect([countOf(picks), old, fresh]).toEqual([9, 9, 0]);
  expect(new Set(idsOf(picks))).toEqual(new Set(all.slice(0, 9).map(({ word_id }) => word_id)));
  // 오늘 푼 것은 다시 내지 않는다.
  expect(plan(3, all.map(({ word_id }) => entry(word_id, TODAY, true, 3)), { count: 9 }).tasks).toEqual([]);
});

test("열에 여덟을 맞히면 다음 단계로 올리고, 소리를 잊을 만큼 지나서 푼 답은 다시 센다", () => {
  const two = tasks.filter(({ part }) => part === 2);
  const easy = two.filter(({ level }) => level === 1).slice(0, 10);
  const study = (wrongs: number) => studyOf(2, two, historyOf(easy.map(({ questions: [{ id }] }, at) => entry(id, "2027-01-01", at >= wrongs, 2))));
  expect([study(2).level, study(3).level]).toEqual([2, 1]);
  // 한 번 오르면 조금 틀렸다고 내리지 않고, 반도 못 맞히면 내린다.
  const middle = two.filter(({ level }) => level === 2).slice(0, 10);
  const after = (rights: number) => studyOf(2, two, historyOf([
    ...easy.map(({ questions: [{ id }] }) => entry(id, "2027-01-01", true, 2)),
    ...middle.map(({ questions: [{ id }] }, at) => entry(id, "2027-01-02", at < rights, 2)),
  ])).level;
  expect([after(8), after(6), after(4)]).toEqual([3, 2, 1]);
  const [{ questions: [{ id }] }] = easy;
  const twice = (second: string) => studyOf(2, two, historyOf([entry(id, "2027-01-01", false, 2), entry(id, second, true, 2)]));
  expect([twice("2027-01-10").answers, twice("2027-01-15").answers, twice("2027-01-15").solved]).toEqual([1, 2, 1]);
});

test("시험은 실제 문제 수와 비율대로, 풀어 본 적 없는 문제로 낸다", () => {
  const compose = (form: Parameters<typeof composeExam>[0]["form"], size: number, entries: readonly LogEntry[] = []) =>
    composeExam({ tasks, heard: historyOf(entries), today: TODAY, form, size, random: createRandom(9) });
  const whole = compose("lc", 100);
  expect(([1, 2, 3, 4] as const).map((part) => countOf(whole.filter((task) => task.part === part)))).toEqual([6, 25, 39, 30]);
  expect(whole.map(({ part }) => part)).toEqual([...whole.map(({ part }) => part)].sort());
  const two = kindsOf(whole.filter(({ part }) => part === 2));
  expect(Object.fromEntries([...Map.groupBy(two, (kind) => kind)].map(([kind, list]) => [kind, list.length]))).toEqual({
    who: 2, when: 2, where: 2, what: 2, why: 2, how: 2, yes: 3, neg: 3, or: 2, offer: 2, state: 3,
  });
  // 시각 자료는 실제처럼 끝에 온다.
  const graphics = whole.filter(({ part }) => part === 3).map(({ questions }) => questions.some(({ kind }) => kind === "graphic"));
  expect(graphics).toEqual([...Array(10).fill(false), true, true, true]);
  expect(minutesOf(whole)).toBeGreaterThan(20);
  const first = compose(2, 25);
  const second = compose(2, 25, idsOf(first).map((id) => entry(id, "2027-01-19", true, 2)));
  expect(idsOf(second).filter((id) => idsOf(first).includes(id))).toEqual([]);
  for (const size of SIZES.lc) expect(Object.values(partsOf("lc", size)).reduce((sum, each) => sum + each, 0)).toBe(size);
  // 문제가 모자라면 있는 만큼만 낸다.
  expect(countOf(composeExam({ tasks: tasks.slice(0, 8), heard: new Map(), today: TODAY, form: 1, size: 12, random: createRandom(1) }))).toBe(2);
});

test("파트의 무게를 맞춰 점수의 범위를 낸다", () => {
  const all = (rate: number) => ([1, 2, 3, 4] as const).map((part) => ({ part, total: REAL[part], right: REAL[part] * rate }));
  expect([scoreOf(all(1)), scoreOf(all(0)), scoreOf(all(0.8))]).toEqual([[475, 495], [5, 35], [345, 420]]);
  // 적게 풀수록 운이 섞이므로 범위가 넓다.
  const [low, high] = scoreOf([{ part: 2, right: 20, total: 25 }])!;
  expect([low < 345, high > 420]).toEqual([true, true]);
  // 문제 수를 줄여도 파트의 무게는 실제와 같다: (6*0 + 25*1 + 39*1 + 30*1) / 100
  expect(scoreOf([{ part: 1, right: 0, total: 2 }, { part: 2, right: 8, total: 8 }, { part: 3, right: 9, total: 9 }, { part: 4, right: 6, total: 6 }])).toEqual([405, 495]);
  // Part 1만으로, 또는 몇 문제만으로는 LC 전체를 말하지 않는다.
  expect([scoreOf([]), scoreOf([{ part: 1, right: 24, total: 24 }]), scoreOf([{ part: 3, right: 9, total: 9 }])]).toEqual([null, null, null]);
});

test("시험의 번호만으로 지난 점수를 다시 내고, 끝내지 않은 시험과 연습은 뺀다", () => {
  const id = examSession(2, 3, crypto.randomUUID());
  expect(id).toMatch(/^7e572003-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  const lc = examSession("lc", 100, crypto.randomUUID());
  expect(lc).toMatch(/^7e570064-/);
  const answers = ["L20-01-001", "L20-01-005", "L20-01-009"].map((line, at) => entry(line, "2027-01-0" + (at + 1), at > 0, 2, id));
  const exams = examsOf([...answers, { ...answers[0], log_id: "again" }, entry("L20-01-001", TODAY, true, 2, lc), entry("L20-01-001", TODAY, true, 2)]);
  expect(exams).toHaveLength(1);
  expect(exams[0]).toMatchObject({ form: 2, total: 3, right: 2, parts: [{ part: 2, right: 2, total: 3 }] });
  // 표시는 같아도 파트가 다르면 시험이 아니다.
  expect(examsOf(answers.map((each) => ({ ...each, q_type: "part3" })))).toEqual([]);
});

test("밀린 문제가 한 파트에 몰려 있어도 파트마다 돌아가며 낸다", () => {
  const [one, two, three] = ([1, 2, 3] as const).map((part) => tasks.filter((task) => task.part === part).slice(0, part === 2 ? 5 : 2));
  expect(takeTurns([one, two, [], three]).map(({ part }) => part)).toEqual([1, 2, 3, 1, 2, 3, 2, 2, 2]);
});

test("같은 것만 남으면 이어서라도 모두 놓는다", () => {
  const same = tasks.filter(({ part, questions }) => part === 2 && questions[0].kind === "or").slice(0, 3);
  expect(spread(same)).toHaveLength(3);
});

test("교재의 모의고사는 통째로 차례대로 풀고, 펴 보기 전에는 연습에 섞지 않는다", () => {
  const unit = "지어낸 550+ / 실전 모의고사 1회";
  const mock = tasksOf([speech(94), talk(93), replies(92), photos(91)].map((each) => ({ ...each, unit })));
  const half = tasksOf([{ ...photos(95), unit: "지어낸 550+ / 모의고사 2회" }]);
  const all = [...tasks, ...mock, ...half];
  const [test, ...others] = mockTestsOf(all, new Map());
  expect(others).toEqual([]);
  expect(test).toMatchObject({ unit, name: "지어낸 550+ 1회", isOpened: false });
  expect(test.tasks.map(({ part }) => part)).toEqual([...test.tasks.map(({ part }) => part)].sort());
  expect(countOf(test.tasks)).toBe(countOf(mock));
  expect(withoutSealed(all, [test])).toHaveLength(tasks.length + half.length);
  const opened = mockTestsOf(all, historyOf([entry(idsOf(mock)[0], "2027-01-10", true, 1)]));
  expect(opened[0].isOpened).toBe(true);
  expect(withoutSealed(all, opened)).toBe(all);
});
