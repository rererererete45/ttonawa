"use client";

import Link from "next/link";
import { useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { Fold } from "@/app/fold";
import { useSettings, useStudy } from "@/app/study";
import { useWords } from "@/app/words/words-context";
import { dayName } from "@/lib/japanese/calendar";
import { curriculumOf, paceToEnd, type Curriculum, type DayState, type StageState } from "@/lib/japanese/curriculum";
import { DEFAULT_PLAN, LONE_PACE, MAX_PACE, minutesFor, PACES, TOO_MANY, type CoursePlan } from "@/lib/japanese/pace";
import { DECK_NAMES, type Deck } from "@/lib/japanese/rules";
import { addDays, dateLabel } from "@/lib/time";
import { useJapanese } from "./japanese-context";

/**
 * 단계마다 며칠에 외울지. 고르면 화면은 바로 바뀌고 뒤에서 저장한다. 저장하지 못하면 원래대로 돌아간다.
 * 추천은 저장된 뒤에 새로 만든다.
 */
function useCoursePlan(today: string) {
  const { settings: { japanesePlan }, store } = useSettings();
  const { available, preview } = useJapanese();
  const { history } = useStudy();
  const [draft, setDraft] = useState<CoursePlan | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
  const plan = draft ?? japanesePlan;
  const resultOf = (next: CoursePlan): Curriculum => {
    const { words, days } = preview(next);
    return curriculumOf(words, days, history, today);
  };
  // 저장을 기다리지 않고 고른 대로 먼저 보인다.
  const curriculum = useMemo(() => {
    const { words, days } = preview(plan);
    return curriculumOf(words, days, history, today);
  }, [preview, plan, history, today]);
  const save = async (next: CoursePlan) => {
    if (!store) return;
    const mine = ++turn.current;
    setDraft(next);
    setFailed(false);
    const problem = await store.save({ japanesePlan: next });
    // 그사이 또 골랐으면 나중 것의 답을 기다린다.
    if (mine !== turn.current) return;
    setDraft(null);
    setFailed(problem !== null);
  };
  return {
    available, curriculum, failed, plan,
    isRecommended: available.every((deck) => plan[deck] === DEFAULT_PLAN[deck]),
    onPick: (deck: Deck, pace: number) => void save({ ...plan, [deck]: pace }),
    onDate: (stage: StageState, date: string) => {
      const { deck } = stage;
      const stageWith = (pace: number) => resultOf({ ...plan, [deck]: pace }).stages.find((each) => each.deck === deck);
      void save({ ...plan, [deck]: paceToEnd(stage, date, stageWith) });
    },
    onReset: () => void save(DEFAULT_PLAN),
  };
}

/** N5부터 N1까지 며칠에 외울지 정하고, 어디까지 왔는지 본다. 설정 화면에서는 날마다의 지도를 뺀다. */
export function CourseStages({ today, hasMap = false }: { today: string; hasMap?: boolean }) {
  const { offline } = useWords();
  const { available, curriculum: { stages, now, lastDay }, failed, plan, isRecommended, onPick, onDate, onReset } = useCoursePlan(today);
  const canSkip = stages.length > 1;
  return (
    <div className="course-stages">
      {available.map((deck) => {
        const stage = stages.find((each) => each.deck === deck);
        return (
          <Fold
            key={deck} id={`ja.${hasMap ? "stage" : "plan"}.${deck}`} level={3} title={DECK_NAMES[deck]}
            note={noteOf(stage, today)} startsOpen={hasMap && (stage?.days.some(({ day }) => now.includes(day)) ?? false)}
          >
            <div className="stage">
              <fieldset className="choice" disabled={offline}>
                <legend className="hidden">{DECK_NAMES[deck]} 기간</legend>
                <div className="picks">
                  {choicesFor(deck).map((pace) => (
                    <label key={pace}>
                      <input
                        type="radio" name={`pace-${deck}`} className="hidden"
                        checked={pace === (stage ? plan[deck] || LONE_PACE : 0)} disabled={pace === 0 && stage !== undefined && !canSkip}
                        onChange={() => onPick(deck, pace)}
                      />
                      {pace === 0 ? "안 함" : `${pace}일`}
                    </label>
                  ))}
                </div>
              </fieldset>
              {stage?.until && stage.from && (
                <EndDate deck={deck} from={stage.from} until={stage.until} today={today} disabled={offline} onPick={(date) => onDate(stage, date)} />
              )}
              <p className="hint">{hintOf(deck, stage, plan)}</p>
              {hasMap && stage && <StageMap days={stage.days} now={now} />}
            </div>
          </Fold>
        );
      })}
      <p role="alert" className="field-problem">{failed && "저장하지 못해 원래대로 돌렸어요. 다시 골라 주세요."}</p>
      <p className="hint">
        {offline ? "기간은 인터넷에 연결되면 바꿀 수 있어요."
          : lastDay ? `이대로 하면 새 단어는 ${dateLabel(lastDay, today)}에 끝나요. 하루 쉬면 하루 밀려요.`
          : "새 단어를 모두 봤어요. 이제 복습만 나와요."}
      </p>
      {available.length === 1 && available[0] === "kanji" && (
        <p className="hint">시트에 jlpt 탭을 넣으면 N5부터 N1까지 차례로 외울 수 있어요.</p>
      )}
      {!isRecommended && available.length > 1 && (
        <button type="button" className="plain" disabled={offline} onClick={onReset}>추천 기간으로 되돌리기</button>
      )}
    </div>
  );
}

const choicesFor = (deck: Deck): number[] =>
  [...new Set([...PACES, DEFAULT_PLAN[deck]])].filter((pace) => pace > 0).sort((a, b) => a - b).concat(0);

function noteOf(stage: StageState | undefined, today: string): string {
  if (!stage) return "안 함";
  const { days, finished, from, until } = stage;
  if (!from || !until) return "모두 봤어요";
  if (days.some(({ seen }) => seen > 0) || from === today) return `${days.length}일 중 ${finished}일, ${dateLabel(until, today)}까지`;
  // 앞 단계에서 이어지는 날짜라 해가 바뀌어도 헷갈리지 않는다. 좁은 화면에서 한 줄에 들어가게 해를 뺀다.
  return `${dateLabel(from)}~${dateLabel(until)}`;
}

function hintOf(deck: Deck, stage: StageState | undefined, plan: CoursePlan): string {
  const about = deck === "kanji" ? "상용한자 2,136자를 단어와 함께 외우는 과정이에요. " : "";
  if (!stage) return `${about}기간을 고르면 커리큘럼에 들어가요. 전에 배운 단어는 복습이 계속 나와요.`;
  const daily = Math.round(stage.days.reduce((sum, { words }) => sum + words, 0) / stage.days.length);
  if (daily > TOO_MANY) return `${about}하루에 새 단어가 약 ${daily}개라 다 보기 어려워요. 기간을 늘려 보세요.`;
  const recommended = DEFAULT_PLAN[deck];
  const advice = recommended > 0 && plan[deck] !== recommended ? ` 추천은 ${recommended}일이에요.` : "";
  return `${about}하루에 새 단어 약 ${daily}개, 복습까지 ${timeText(minutesFor(deck, daily))}쯤 걸려요.${advice}`;
}

const timeText = (minutes: number) =>
  minutes < 60 ? `${minutes}분` : `${Math.floor(minutes / 60)}시간${minutes % 60 ? ` ${minutes % 60}분` : ""}`;

/** 끝나는 날을 달력에서 고른다. 보이는 글자 위에 투명한 날짜 칸을 겹쳐, 줄의 어디를 눌러도 달력이 열린다. */
function EndDate({
  deck, from, until, today, disabled, onPick,
}: {
  deck: Deck; from: string; until: string; today: string; disabled: boolean; onPick: (date: string) => void;
}) {
  const [least, most] = [from, addDays(from, MAX_PACE - 1)];
  const open = (event: MouseEvent<HTMLInputElement>) => {
    try {
      event.currentTarget.showPicker();
    } catch {
      // 달력을 열지 못하는 브라우저에서는 자판으로 적는다.
    }
  };
  return (
    <label className="cell end-date">
      <span>{DECK_NAMES[deck]} 끝나는 날</span>
      <b>{dateLabel(until, today)}</b>
      <input
        type="date" value={until} min={least} max={most} disabled={disabled} onClick={open}
        onChange={({ target: { value } }) => {
          if (value >= least && value <= most && value !== until) onPick(value);
        }}
      />
    </label>
  );
}

/** 한 번에 한 달까지만 편다. */
const MONTH = 30;
const LONGEST = 36;

/** 날마다의 칸. 누르면 그날의 단어를 본다. */
function StageMap({ days, now }: { days: readonly DayState[]; now: readonly number[] }) {
  if (days.length <= LONGEST) return <DayCells days={days} now={now} />;
  const at = Math.max(0, days.findIndex(({ day }) => now.includes(day)));
  const start = Math.floor(at / MONTH) * MONTH;
  const rest = [...days.slice(0, start), ...days.slice(start + MONTH)];
  return (
    <>
      <DayCells days={days.slice(start, start + MONTH)} now={now} />
      <details>
        <summary>나머지 {rest.length}일 보기</summary>
        <DayCells days={rest} now={now} />
      </details>
    </>
  );
}

const DayCells = ({ days, now }: { days: readonly DayState[]; now: readonly number[] }) => (
  <ol className="course-days">
    {days.map((each) => (
      <li key={each.day}>
        <Link
          href={`/ja/words?day=${each.day}`}
          data-state={each.seen === each.words ? "done" : now.includes(each.day) ? "now" : each.seen > 0 ? "some" : "later"}
          aria-current={now.includes(each.day) ? "step" : undefined}
          aria-label={`${dayName(each)}, 단어 ${each.words}개 중 ${each.seen}개 봄`}
          style={{ "--length": each.seen / each.words } as CSSProperties}
        >
          {each.no}
        </Link>
      </li>
    ))}
  </ol>
);
