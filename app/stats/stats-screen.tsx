"use client";

import Link from "next/link";
import { useMemo, type CSSProperties } from "react";
import { RecordStatus, useRecords } from "@/app/records";
import { useStudy, useToday } from "@/app/study";
import { LoadStatus } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import { RECENT_DAYS } from "@/lib/study/config";
import type { History } from "@/lib/study/history";
import { createTopicKey, topicStats } from "@/lib/study/priority";
import { countByDay, mostMissed, recentDays } from "@/lib/study/stats";
import { dayLabel } from "@/lib/time";
import type { Word } from "@/lib/words/rules";
import type { Topics } from "@/lib/words/view";

const MISSED = 20;
const DAYS = 14;

export function StatsScreen() {
  const { data, topics } = useWords();
  const { records } = useRecords();
  const { history, current } = useStudy();
  const today = useToday();
  const waiting = !records.hasRead && !records.checked;
  const shown = data && today && !waiting && (current || history.size > 0);
  return (
    <main className="page stats">
      <h1>기록</h1>
      <LoadStatus />
      <RecordStatus onlyLeft />
      {data && !shown && (
        <p className="status" role="status">
          기록을 읽는 중이에요…
        </p>
      )}
      {shown &&
        (history.size > 0 ? (
          <>
            <Days history={history} today={today} />
            <TopicList history={history} words={data.words} topics={topics} today={today} />
            <Missed history={history} words={data.words} />
          </>
        ) : (
          <div className="plan">
            <h2>{records.hasRead ? "아직 푼 문제가 없어요" : "아직 기록을 읽지 못했어요"}</h2>
            <p>
              {records.hasRead
                ? "시험을 보면 약한 주제와 자주 틀린 단어가 여기에 모여요."
                : "인터넷에 연결되면 시트의 기록을 읽어요."}
            </p>
          </div>
        ))}
    </main>
  );
}

/** 막대의 길이. 색과 길이로만 알리지 않고 옆에 수를 함께 적는다. */
const length = (value: number, most: number) =>
  ({ "--length": most > 0 ? value / most : 0 }) as CSSProperties;

function Days({ history, today }: { history: History; today: string }) {
  const days = useMemo(() => recentDays(countByDay(history), today, DAYS), [history, today]);
  const most = Math.max(...days.map(({ count }) => count));
  const total = days.reduce((sum, { count }) => sum + count, 0);
  return (
    <section aria-labelledby="days-title">
      <h2 id="days-title">날짜별 학습량</h2>
      <p className="hint">
        최근 {DAYS}일 동안 {total}문제를 풀었어요. 틀려서 다시 푼 것은 세지 않아요.
      </p>
      <ul className="bars">
        {days.map(({ day, count, wrongs }) => (
          <li key={day}>
            <span>{day === today ? "오늘" : dayLabel(day)}</span>
            <i style={length(count, most)} aria-hidden="true" />
            <span className="bar-value">
              {count === 0 ? "쉬었어요" : <><b>{count}문제</b> 중 {wrongs}개 틀림</>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function TopicList({
  history, words, topics, today,
}: {
  history: History;
  words: readonly Word[];
  topics: Topics;
  today: string;
}) {
  const { average, list } = useMemo(() => {
    const stats = topicStats(history, createTopicKey(words, topics), today);
    return {
      average: stats.average,
      list: [...stats.byKey.values()].sort((a, b) => b.weakness - a.weakness || b.attempts - a.attempts),
    };
  }, [history, words, topics, today]);
  const name = (key: string) => {
    if (key.startsWith("D ")) return key.slice(2) || "주제 없는 내 단어";
    return `Day ${key} ${topics.get(Number(key)) ?? ""}`.trim();
  };
  const percent = (rate: number) => `${Math.round(rate * 100)}`;
  return (
    <section aria-labelledby="topics-title">
      <h2 id="topics-title">주제별 약점</h2>
      {list.length === 0 ? (
        <p className="hint">최근 {RECENT_DAYS}일 동안 시험을 보지 않았어요.</p>
      ) : (
        <>
          <p className="hint">
            최근 {RECENT_DAYS}일의 첫 시도로 낸 약점 점수예요. 100에 가까울수록 약해요. 내 평균은{" "}
            {percent(average)}점이고, 평균보다 약한 주제의 새 단어를 먼저 내요.
          </p>
          <ul className="bars topics">
            {list.map(({ key, attempts, wrongs, weakness, isWeak }) => (
              <li key={key}>
                <span>
                  {name(key)}
                  {isWeak && <em> 약해요</em>}
                </span>
                <i style={length(weakness, 1)} aria-hidden="true" />
                <span className="bar-value">
                  <b>{percent(weakness)}점</b> · {attempts}번 중 {wrongs}번 틀림
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function Missed({ history, words }: { history: History; words: readonly Word[] }) {
  const missed = useMemo(() => mostMissed(history, words, MISSED), [history, words]);
  return (
    <section aria-labelledby="missed-title">
      <h2 id="missed-title">자주 틀린 단어</h2>
      {missed.length === 0 ? (
        <p className="hint">시험에서 틀린 단어가 없어요.</p>
      ) : (
        <ol className="word-rows">
          {missed.map(({ word, study: { attempts, wrongs } }) => (
            <li key={word.word_id}>
              <Link href={`/words/${word.word_id}`} prefetch={false} lang="en">
                {word.word}
              </Link>
              <span>{word.meaning}</span>
              <em>
                {attempts}번 중 {wrongs}번 틀림
              </em>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
