import data from "./lines.json";
import { isHeard, type Session } from "@/lib/quiz/session";
import type { PracticeAnswer } from "@/lib/practice/session";

export type Mode = "quiet" | "always" | "off";
export type ImageKey = keyof typeof data.lines;
export type Cue = {
  image: ImageKey;
  show: boolean;
  egg?: string;
  group?: number;
};

export const modeFrom = (s: string | null): Mode => s === "always" || s === "off" ? s : "quiet";
export const want = (cue: Cue | null, mode: Mode) =>
  !!cue && mode !== "off" && (mode === "always" || cue.show || !!cue.egg);

export function bonus(id: string): Cue {
  const rule = data.eggs.find(e => e.id === id);
  if (!rule || !(rule.image in data.lines)) throw Error("Unknown reaction " + id);
  return { image: rule.image as ImageKey, show: true, egg: id };
}

export function streak(correct: boolean, n: number): Cue {
  if (correct) {
    if (n === 10) return bonus("ten");
    if (n === 20) return bonus("twenty");
    const image = (["correct_1", "correct_2", "correct_3", "correct_4", "correct_5_plus"] as const)[Math.min(5, Math.max(1, n))-1];
    return { image, show: n === 3 || n === 5 };
  }
  if (n === 5) return bonus("breather");
  return { image: n <= 1 ? "wrong_1" : n === 2 ? "wrong_2" : "wrong_3_plus", show: n === 3 };
}

/** 리액션은 채점이 끝난 상태만 읽는다. 단어장과 출제용 난수에는 쓰지 않는다. */
export function wordCue(session: Pick<Session, "answers" | "phase" | "question" | "coach">,
  atTwo = false): Cue | null {
  const { answers, phase, question: q, coach } = session;
  if (!q || phase === "done") return null;
  const same = (id: string) => id === q.word.word_id;
  if (phase === "ask") {
    if (atTwo && q.number === 1) return bonus("owl");
    if (q.again) {
      let previous = 0;
      for (const a of answers) if (same(a.word_id)) previous++;
      if (previous === 3) return bonus("familiar");
      return {image:"again", group:Math.min(2,Math.max(0,previous-1)), show:previous <= 2};
    }
    if (q.isNew) return {image:"new_word", show:q.number === 1};
    if (isHeard(q.type)) return {image:"hear", show:!answers.some(a => isHeard(a.q_type))};
    return {image:"ready", show:false};
  }
  if (phase === "wrong" && q.isNew) return {image:"new_word", show:false};
  const last = answers.at(-1);
  if (!last) return null;
  let n = 0;
  for (let i = answers.length-1; i >= 0; --i) {
    const a = answers[i];
    if (a.correct !== last.correct) break;
    if (!a.correct && a.attempt === 1 && coach.stageOf(a.word_id) === "new") break;
    n++;
  }
  const base = streak(last.correct, n);
  if (base.egg) return base;
  if (!last.correct) return last.user_answer === "" ? {image:"unknown",show:n===3} : base;
  if (q.again) {
    const past = answers.slice(0,-1).filter(a => same(a.word_id));
    if (past.length >= 3 && past.every(a=>!a.correct)) return bonus("comeback");
    if (past.at(-1)?.correct === false) return {image:"recovered",show:true};
  }
  if (isHeard(q.type)) {
    let heard = 0;
    for (let i = answers.length-1; i >= 0; --i) {
      if (!isHeard(answers[i].q_type)) continue;
      if (!answers[i].correct) break;
      if (++heard > 3) break;
    }
    if (heard === 3) return bonus("ears");
  }
  return base;
}

export function practiceCue(answers: readonly PracticeAnswer[], goalMs: number): Cue | null {
  const a = answers.at(-1);
  if (!a) return null;
  if (a.guessed) {
    const times = answers.filter(x => x.guessed).length;
    return times === 3 ? bonus("lucky") : {image:"guessed",show:times===1};
  }
  if (!a.correct) return a.picked === null ? {image:"unknown",show:false} : null;
  if (a.ms <= goalMs) return {image:"on_time",show:answers.length === 1};
  return null;
}

export function finishCue(perfect: boolean, graduated: boolean, hundred: boolean): Cue | null {
  if (hundred) return bonus("hundred");
  if (graduated) return {image:"graduated",show:true};
  return perfect ? bonus("perfect") : null;
}

export function poolFor(cue: Cue): readonly string[] {
  if (cue.egg) return [data.eggs.find(e=>e.id===cue.egg)!.line];
  const lines = data.lines[cue.image];
  if (cue.image === "again" && cue.group !== undefined) return lines.slice(cue.group*2,cue.group*2+2);
  return lines;
}

export function chooseLine(cue: Cue, last: string | null, roll: number): string {
  const pool = poolFor(cue);
  if (pool.length === 1) return pool[0];
  if (last === null && (cue.image === "again" || cue.image === "graduated")) return pool[0];
  const options = pool.filter(l=>l!==last);
  return options[Math.min(options.length-1, Math.floor(roll * options.length))];
}

/**
 * 한 줄에 room자까지 쓰고, 넘으면 가운데에 가장 가까운 빈칸에서 둘로 나눈다.
 * 줄을 브라우저가 나누면 말풍선이 글보다 넓게 남아서 직접 나눈다.
 */
export function splitLine(line: string, room: number): [string, string?] {
  const middle = line.length / 2;
  const [at] = [...line.matchAll(/ /g)]
    .map(({ index }) => index)
    .sort((a, b) => Math.abs(a - middle) - Math.abs(b - middle));
  return line.length <= room || at === undefined ? [line] : [line.slice(0, at), line.slice(at + 1)];
}
