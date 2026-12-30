"use client";

import { useState } from "react";
import { useRecords } from "@/app/records";
import { clock } from "@/lib/clock";
import { isAboutWord, parseAnsweredAt, type LogEntry } from "@/lib/logs/rules";
import { wrongNote } from "@/lib/logs/wrong-note";
import { kstDay } from "@/lib/time";
import { saidToday, Tto } from "./line";
import { finishCue } from "./logic";
import { getMode } from "./mode";

/** 이 시험으로 오답노트에서 빠진 단어가 있는지, 오늘 100문제를 넘겼는지 기록에서 센다. */
function finish(entries: readonly LogEntry[], sessionId: string, perfect: boolean) {
  if (getMode() === "off") return null;
  const today = kstDay(clock.now());
  const daily = new Set<string>();
  const picked = new Set<string>();
  for (const entry of entries) {
    if (!isAboutWord(entry) || entry.q_type === "import" || entry.q_type === "card") continue;
    if (entry.session_id === sessionId && entry.attempt === 1 && entry.correct) picked.add(entry.word_id);
    const time = parseAnsweredAt(entry.answered_at);
    if (time !== null && kstDay(time) === today) daily.add(entry.log_id);
  }
  const about = entries.filter((entry) => picked.has(entry.word_id));
  const before = wrongNote(about.filter((entry) => entry.session_id !== sessionId));
  const remaining = new Set(wrongNote(about).map((entry) => entry.word_id));
  const graduated = before.some((entry) => !remaining.has(entry.word_id));
  return finishCue(perfect, graduated, daily.size >= 100 && !saidToday("hundred"));
}

export function FinishLine({ sessionId, perfect }: { sessionId: string; perfect: boolean }) {
  const { records } = useRecords();
  const [cue] = useState(() => finish(records.entries, sessionId, perfect));
  return <Tto cue={cue} slot="hero" fallback="시험을 마쳤어요" />;
}
