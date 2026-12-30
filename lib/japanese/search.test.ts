import { expect, test } from "vitest";
import { sampleLog } from "@/lib/logs/fixture";
import { historyIn, historyOf } from "@/lib/study/history";
import { KANJI, WORDS } from "./fixture";
import { alsoIn, levelOfKanji, searchKanji, wordsByHead } from "./search";
import { levelStats, typeStats } from "./stats";

const byHead = wordsByHead(WORDS);
const found = (text: string) => searchKanji(KANJI, byHead, text).map(({ kanji }) => kanji);

test("한자, 뜻과 음, 읽기, 단어의 뜻으로 찾는다. 음이 같은 한자가 앞에 온다", () => {
  expect(found("天")).toEqual(["天"]);
  expect(found("천")).toEqual(["川", "天"]);
  expect(found("하늘 천")).toEqual(["天"]);
  expect(found("てん")).toEqual(["天"]);
  expect(found("テンサイ")).toEqual(["天"]);
  expect(found("요리")).toEqual(["料"]);
  expect(found("あか")).toEqual(["赤"]);
  expect([found(" "), found("없는말")]).toEqual([[], []]);
});

test("그 한자가 든 다른 단어를 찾는다", () => {
  expect(alsoIn(WORDS, "地").map(({ word }) => word)).toEqual(["天地"]);
  expect(alsoIn(WORDS, "山")).toEqual([]);
});

const log = (word_id: string, changes = {}) => sampleLog({ word_id, q_type: "ja_read", ...changes });

test("한자의 외운 정도는 가장 덜 외운 단어를 따르고, 안 본 단어가 있으면 아직이다", () => {
  const own = byHead.get("天")!;
  const history = (...ids: string[]) => historyOf(ids.map((id) => log(id, { grade: id === own[0].word_id ? 4 : 3 })));
  expect(levelOfKanji(own, history())).toBe("unseen");
  expect(levelOfKanji(own, history(own[0].word_id))).toBe("unseen");
  expect(levelOfKanji(own, history(own[0].word_id, own[1].word_id))).toBe("short");
});

test("영어와 일본어의 기록을 가른다", () => {
  const mixed = historyOf([log("J-01-001"), sampleLog({ word_id: "A-01-001" })]);
  expect([...historyIn(mixed, "ja").keys()]).toEqual(["J-01-001"]);
  expect([...historyIn(mixed, "en").keys()]).toEqual(["A-01-001"]);
  expect(historyIn(mixed, "en")).toBe(historyIn(mixed, "en"));
  const english = historyOf([sampleLog({ word_id: "A-01-001" })]);
  expect(historyIn(english, "en")).toBe(english);
});

test("유형과 급수마다 센다", () => {
  const history = historyOf([
    log("J-01-001"), log("J-01-002", { correct: false, grade: 1 }), log("J-01-003", { q_type: "ja2ko" }),
  ]);
  expect(typeStats(history)).toEqual([{ type: "ja_read", solved: 2, wrongs: 1 }, { type: "ja2ko", solved: 1, wrongs: 0 }]);
  expect(levelStats(history, WORDS, (day) => (day === 1 ? "N5" : "N3"))).toEqual([
    { level: "N5", words: 12, seen: 3 }, { level: "N3", words: 2, seen: 0 },
  ]);
});
