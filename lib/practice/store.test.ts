import { expect, test } from "vitest";
import type { KeptQuestions } from "@/lib/words/device-words";
import { sampleQuestion } from "./fixture";
import { QuestionStore, type QuestionsResult } from "./store";

const questions = [sampleQuestion()];
const kept: KeptQuestions = { questions, skipped: [], ready: true, etag: '"1"' };

function setup(answers: QuestionsResult[], before: KeptQuestions | null = null) {
  const device = { kept: before };
  const etags: (string | null)[] = [];
  const store = new QuestionStore({
    fetch: async (etag) => {
      etags.push(etag);
      return answers.shift()!;
    },
    loadKept: async () => device.kept,
    keep: async (next) => void (device.kept = next),
  });
  return { device, etags, store };
}

test("끊겼을 때는 기기에 둔 문제로 풀고, 기기에도 없으면 알린다", async () => {
  const first = setup([{ kind: "offline" }], kept);
  await first.store.refresh();
  expect(first.store.snapshot()).toEqual({ questions, ready: true, skipped: 0, loading: false, problem: { kind: "offline" } });
  const second = setup([{ kind: "offline" }]);
  await second.store.refresh();
  expect(second.store.snapshot()).toMatchObject({ questions: null, loading: false, problem: { kind: "offline" } });
});

test("바뀐 것만 새로 받아 기기에 두고, 겹친 요청은 한 번만 보낸다", async () => {
  const next = [sampleQuestion({ note: "고친 해설" })];
  const { store, etags, device } = setup([
    { kind: "same" }, { kind: "ok", etag: '"2"', body: { questions: next, skipped: [{ row: 3, problem: "겹침" }], ready: true } },
  ], kept);
  await Promise.all([store.refresh(), store.refresh()]);
  expect(etags).toEqual(['"1"']);
  expect(store.snapshot()).toMatchObject({ questions, problem: null, loading: false });
  await store.refresh();
  expect(etags).toEqual(['"1"', '"1"']);
  expect(store.snapshot()).toMatchObject({ questions: next, skipped: 1 });
  expect(device.kept).toMatchObject({ etag: '"2"', questions: next });
});
