"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { Fold } from "@/app/fold";
import { MoveLink } from "@/app/move-link";
import { JapaneseStats } from "@/app/ja/japanese-stats";
import { pathOf } from "@/app/ja/links";
import { useLanguage } from "@/app/language";
import { usePractice, type PracticeState } from "@/app/practice";
import { RecordStatus, useRecords } from "@/app/records";
import { SetupSkeleton } from "@/app/skeleton";
import { useStudy, useToday } from "@/app/study";
import { PART_NAMES, ScoreRows } from "@/app/listen/scores";
import { LoadStatus } from "@/app/words/load-status";
import { useWords } from "@/app/words/words-context";
import { examsOf } from "@/lib/listening/exam";
import { partStats } from "@/lib/listening/heard";
import type { LogEntry } from "@/lib/logs/rules";
import { CAUSES, causesOf, NO_PRACTICE, type Cause, type PracticeHistory } from "@/lib/practice/history";
import { KIND_LEAST } from "@/lib/practice/config";
import { kindStats } from "@/lib/practice/kinds";
import { KIND_NAMES, type Question } from "@/lib/practice/rules";
import { NO_QUESTIONS } from "@/lib/practice/store";
import { RECENT_DAYS } from "@/lib/study/config";
import type { History } from "@/lib/study/history";
import { createTopicKey, topicStats, type TopicStat } from "@/lib/study/priority";
import { DAYS_TO_MASTER, dueDays, LEVELS, memoryOf } from "@/lib/study/memory";
import { countByDay, depthOf, mostMissed } from "@/lib/study/stats";
import { addDays, dayLabel, weekdayIndex, weekdayOf } from "@/lib/time";
import { parseWordId, type Word } from "@/lib/words/rules";
import type { Topics } from "@/lib/words/view";

const MISSED = 20;
const WEEKS = 5;
const DUE_DAYS = 7;
/** 주제는 약한 것부터 이만큼만 펼쳐 둔다. */
const TOPICS = 6;

const number = new Intl.NumberFormat("ko-KR");

export function StatsScreen() {
  const { data, topics } = useWords();
  const { records } = useRecords();
  const { history, current } = useStudy();
  const isJapanese = useLanguage() === "ja";
  const english = usePractice();
  // 실전 문제와 듣기는 영어에만 있다.
  const practice = isJapanese ? NO_ENGLISH : english;
  const today = useToday();
  const waiting = !records.hasRead && !records.checked;
  const shown = data && today && !waiting && (current || history.size > 0);
  const hasPractice = practice.history.size > 0;
  const hasListened = practice.listened.size > 0 || practice.heard.size > 0;
  return (
    <main className="page stats">
      <h1>{isJapanese ? "일본어 기록" : "기록"}</h1>
      <LoadStatus />
      <RecordStatus onlyLeft />
      {data && !shown && (
        <SetupSkeleton label="기록을 읽는 중이에요" />
      )}
      {shown &&
        (history.size > 0 || hasPractice || hasListened ? (
          <>
            {history.size > 0 && (
              <>
                <MemoryState history={history} words={data.words} />
                <Coming history={history} words={data.words} today={today} />
              </>
            )}
            {isJapanese && <JapaneseStats history={history} words={data.words} />}
            <Days history={history} practice={practice} today={today} />
            {hasPractice && practice.questions && (
              <PracticeKinds questions={practice.questions} history={practice.history} />
            )}
            {practice.heard.size > 0 && <HeardParts entries={records.entries} />}
            {history.size > 0 && (
              <>
                <TopicList history={history} words={data.words} topics={topics} today={today} />
                <Missed history={history} words={data.words} />
              </>
            )}
          </>
        ) : (
          <div className="plan panel">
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

const NO_ENGLISH: PracticeState = { ...NO_QUESTIONS, history: NO_PRACTICE, listened: NO_PRACTICE, heard: NO_PRACTICE };

/** 막대의 길이. 색과 길이로만 알리지 않고 옆에 수를 함께 적는다. */
export const length = (value: number, most: number) =>
  ({ "--length": most > 0 ? value / most : 0 }) as CSSProperties;

/** 푼 단어를 외운 정도로 나눈다. */
function MemoryState({ history, words }: { history: History; words: readonly Word[] }) {
  const { counts, seen, unseen } = useMemo(() => memoryOf(history, words), [history, words]);
  return (
    <Fold id="stats.memory" title="외운 정도" note={`${number.format(seen)}개 풀었어요`}>
      <p className="hint">
        지금까지 {number.format(seen)}개를 풀었고, {number.format(unseen)}개가 남았어요.
      </p>
      <div className="memory" aria-hidden="true">
        {LEVELS.map(({ key }) => counts[key] > 0 && <i key={key} data-level={key} style={{ flexGrow: counts[key] }} />)}
      </div>
      <ul className="legend">
        {LEVELS.map(({ key, label }) => (
          <li key={key}>
            <i data-level={key} aria-hidden="true" />
            <span>{label}</span>
            <b>{number.format(counts[key])}개</b>
          </li>
        ))}
      </ul>
      <p className="hint">
        서로 다른 {DAYS_TO_MASTER}일에 틀리지 않고 떠올렸고, 3주 뒤에도 기억할 단어를 완전히 외운 것으로 세요.
      </p>
    </Fold>
  );
}

/** 앞으로 나올 복습. 지난 것은 오늘에 넣는다. */
function Coming({ history, words, today }: { history: History; words: readonly Word[]; today: string }) {
  const days = useMemo(() => dueDays(history, words, today, DUE_DAYS), [history, words, today]);
  const most = Math.max(...days.map(({ count }) => count));
  return (
    <Fold id="stats.coming" title={`앞으로 ${DUE_DAYS}일의 복습`} note={`오늘 ${number.format(days[0].count)}개`}>
      <ol className="coming">
        {days.map(({ day, count }, index) => (
          <li key={day}>
            <b>
              {count}
              <span className="hidden">개</span>
            </b>
            {count > 0 && <i style={length(count, most)} aria-hidden="true" />}
            <span>{index === 0 ? "오늘" : index === 1 ? "내일" : weekdayOf(day)}</span>
          </li>
        ))}
      </ol>
    </Fold>
  );
}

/** 월요일부터 시작하는 달력. 날을 누르면 그날 푼 수를 아래에 적는다. */
function Days({
  history, practice: { history: practice, listened, heard }, today,
}: {
  history: History;
  practice: PracticeState;
  today: string;
}) {
  const days = useMemo(() => countByDay(history, practice, listened, heard), [history, practice, listened, heard]);
  const [picked, setPicked] = useState<string | null>(null);
  const monday = addDays(today, -((weekdayIndex(today) + 6) % 7));
  const start = addDays(monday, -7 * (WEEKS - 1));
  const shown = Array.from({ length: WEEKS * 7 }, (_, index) => addDays(start, index));
  const studied = shown.flatMap((day) => days.get(day) ?? []);
  const total = studied.reduce((sum, { count }) => sum + count, 0);
  const day = picked && shown.includes(picked) ? picked : today;
  const { count, wrongs } = days.get(day) ?? { count: 0, wrongs: 0 };
  return (
    <Fold id="stats.days" title="공부한 날" note={`최근 ${WEEKS}주에 ${studied.length}일`}>
      <p className="hint">
        최근 {WEEKS}주 동안 {studied.length}일, {number.format(total)}문제를 풀었어요.
      </p>
      <div className="calendar">
        {shown.slice(0, 7).map((each) => (
          <span key={each} aria-hidden="true">
            {weekdayOf(each)}
          </span>
        ))}
        {shown.map((each) =>
          each > today ? (
            <i key={each} />
          ) : (
            <button
              key={each}
              type="button"
              data-depth={depthOf(days.get(each)?.count ?? 0)}
              aria-pressed={each === day}
              aria-label={dayLabel(each)}
              onClick={() => setPicked(each)}
            >
              {Number(each.slice(8))}
            </button>
          ),
        )}
      </div>
      <p role="status">
        <b>{dayLabel(day)}</b>{" "}
        {count === 0
          ? day === today ? "아직 풀지 않았어요" : "쉬었어요"
          : `${count}문제를 풀어 ${count - wrongs}개를 한 번에 맞혔어요`}
      </p>
    </Fold>
  );
}

/** 몇 문제만 풀어서는 비율이 실력을 말해 주지 않는다. */
const isEnough = ({ solved }: { solved: number }): boolean => solved >= KIND_LEAST;

/** 실전 문제의 유형마다 처음에 틀린 비율. 약한 유형이 위에 온다. */
function PracticeKinds({ questions, history }: { questions: readonly Question[]; history: PracticeHistory }) {
  const { list } = useMemo(() => kindStats(questions, history), [questions, history]);
  const tried = list.filter(({ solved }) => solved > 0)
    .sort((a, b) => Number(isEnough(b)) - Number(isEnough(a)) || b.weakness - a.weakness);
  const solved = tried.reduce((sum, each) => sum + each.solved, 0);
  const causes = useMemo(() => causesOf(history), [history]);
  return (
    <Fold id="stats.practice" title="실전 문제" note={`${number.format(solved)}문제 풀었어요`}>
      <p className="hint">
        {number.format(questions.filter(({ archived }) => !archived).length)}문제 중 {number.format(solved)}문제를
        풀었어요. 처음 풀 때 틀린 비율이 높은 유형부터 보여요.
        {tried.some((each) => !isEnough(each)) && ` 비율은 ${KIND_LEAST}문제를 풀면 나와요.`}
      </p>
      <ul className="topics">
        {tried.map(({ kind, solved: count, wrongs, isWeak }) => (
          <li key={kind} data-weak={isWeak}>
            <span>
              {KIND_NAMES[kind]}
              {isWeak && <em> 약해요</em>}
            </span>
            <span>
              {isEnough({ solved: count }) && <b>{Math.round((wrongs / count) * 100)}%</b>} {count}문제 중 {wrongs}문제 틀림
            </span>
            {isEnough({ solved: count }) && <i style={length(wrongs / count, 1)} aria-hidden="true" />}
          </li>
        ))}
      </ul>
      {causes.length > 0 && (
        <>
          <dl className="facts">
            {causes.map(({ cause, count }) => (
              <div key={cause}>
                <dt>{CAUSES[cause]}</dt>
                <dd>{count}번</dd>
              </div>
            ))}
          </dl>
          <p className="hint">{ADVICE[causes[0].cause]}</p>
        </>
      )}
    </Fold>
  );
}

/** 가장 많은 까닭에 맞는 공부 방법 */
const ADVICE: Record<Cause, string> = {
  word: "단어를 몰라 틀린 문제가 가장 많아요. 그 단어는 오늘의 단어에 맨 먼저 나와요.",
  grammar: "문법을 몰라 틀린 문제가 가장 많아요. 해설 아래의 푸는 순서를 소리 내어 따라 하며 다시 풀어 보세요.",
  slip: "알면서 잘못 본 문제가 가장 많아요. 답을 고르기 전에 빈칸 뒤를 한 번 더 읽어 보세요.",
};

/** 토익 듣기의 파트마다 처음에 틀린 비율 */
function HeardParts({ entries }: { entries: readonly LogEntry[] }) {
  const parts = useMemo(() => partStats(entries), [entries]);
  const exams = useMemo(() => examsOf(entries), [entries]);
  const solved = parts.reduce((sum, each) => sum + each.solved, 0);
  return (
    <Fold id="stats.heard" title="토익 듣기" note={`${number.format(solved)}문제 풀었어요`}>
      <p className="hint">
        파트마다 처음 풀 때 틀린 비율이에요.{!parts.every(isEnough) && ` 비율은 ${KIND_LEAST}문제를 풀면 나와요.`}
      </p>
      <ul className="topics">
        {parts.map(({ part, solved: count, wrongs }) => (
          <li key={part}>
            <span>
              Part {part} {PART_NAMES[part]}
            </span>
            <span>
              {isEnough({ solved: count }) && <b>{Math.round((wrongs / count) * 100)}%</b>} {count}문제 중 {wrongs}문제 틀림
            </span>
            {isEnough({ solved: count }) && <i style={length(wrongs / count, 1)} aria-hidden="true" />}
          </li>
        ))}
      </ul>
      {exams.length > 0 && (
        <>
          <p className="hint">시험마다의 LC 예상 점수와 맞힌 수예요. 적게 푼 시험은 맞힌 비율만 보여요.</p>
          <ScoreRows exams={exams} named />
        </>
      )}
    </Fold>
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
  const weak = list.filter(({ isWeak }) => isWeak).length;
  const isJapanese = useLanguage() === "ja";
  const japaneseTopics = useMemo(
    () => new Map(isJapanese ? words.map(({ word_id, topic }) => [`${parseWordId(word_id)!.day}`, topic]) : []), [words, isJapanese],
  );
  const name = (key: string) => {
    // 일본어의 일차는 고른 날수에 따라 바뀐다. 주제로만 부른다.
    if (isJapanese) return japaneseTopics.get(key) ?? "주제 없는 단어";
    if (key.startsWith("D ")) return key.slice(2) || "주제 없는 단어";
    return `Day ${key} ${topics.get(Number(key)) ?? ""}`.trim();
  };
  const percent = (rate: number) => `${Math.round(rate * 100)}`;
  const row = ({ key, attempts, wrongs, weakness, isWeak }: TopicStat) => (
    <li key={key} data-weak={isWeak}>
      <span>
        {name(key)}
        {isWeak && <em> 약해요</em>}
      </span>
      <span>
        <b>{percent(weakness)}점</b> {attempts}번 중 {wrongs}번 틀림
      </span>
      <i style={length(weakness, 1)} aria-hidden="true" />
    </li>
  );
  return (
    <Fold id="stats.topics" title="주제별 약점" note={weak > 0 && `약한 주제 ${weak}개`}>
      {list.length === 0 ? (
        <p className="hint">최근 {RECENT_DAYS}일 동안 시험을 보지 않았어요.</p>
      ) : (
        <>
          <p className="hint">
            최근 {RECENT_DAYS}일의 첫 시도로 낸 약점 점수예요. 100에 가까울수록 약해요. 내 평균은{" "}
            {percent(average)}점{isJapanese ? "이에요." : "이고, 평균보다 약한 주제의 새 단어를 먼저 내요."}
          </p>
          <ul className="topics">{list.slice(0, TOPICS).map(row)}</ul>
          {list.length > TOPICS && (
            <details>
              <summary>나머지 주제 {list.length - TOPICS}개 보기</summary>
              <ul className="topics">{list.slice(TOPICS).map(row)}</ul>
            </details>
          )}
        </>
      )}
    </Fold>
  );
}

function Missed({ history, words }: { history: History; words: readonly Word[] }) {
  const missed = useMemo(() => mostMissed(history, words, MISSED), [history, words]);
  return (
    <Fold id="stats.missed" title="자주 틀린 단어" note={missed.length > 0 && `${missed.length}개`}>
      {missed.length === 0 ? (
        <p className="hint">시험에서 틀린 단어가 없어요.</p>
      ) : (
        <ol className="word-rows">
          {missed.map(({ word, study: { attempts, wrongs } }) => (
            <li key={word.word_id}>
              {word.ja ? (
                <MoveLink href={pathOf(word.ja.kanji || word.word_id)} prefetch={false} lang="ja">
                  {word.word} <small>{word.ja.reading}</small>
                </MoveLink>
              ) : (
                <MoveLink href={`/words/${word.word_id}`} prefetch={false} lang="en">
                  {word.word}
                </MoveLink>
              )}
              <span>{word.meaning}</span>
              <em>
                {attempts}번 중 {wrongs}번 틀림
              </em>
            </li>
          ))}
        </ol>
      )}
    </Fold>
  );
}
