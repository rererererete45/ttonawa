import { curveOf } from "@/lib/study/memory";
import { recallOn, type Schedule } from "@/lib/study/schedule";
import { addDays, daysBetween } from "@/lib/time";

const WIDTH = 360;
const HEIGHT = 150;
const PLOT = { left: 40, right: 348, top: 14, bottom: 118 };
const percent = (recall: number) => `${Math.round(recall * 100)}%`;

/** 마지막으로 푼 뒤 잊어 가는 곡선. FSRS가 추정한 값이고 잰 값이 아니다. */
export function ForgettingCurve({ schedule, today }: { schedule: Schedule; today: string }) {
  const passed = Math.max(0, daysBetween(schedule.day, today));
  const due = Math.max(1, daysBetween(schedule.day, schedule.due));
  const length = Math.max(due * 2, Math.ceil(passed * 1.2), 4);
  const points = curveOf(schedule, length);
  const now = recallOn(today, schedule);
  // 아래 끝을 0%로 두면 곡선이 납작해져, 보이는 범위의 10% 단위에서 자르고 눈금에 적는다.
  const floor = Math.min(0.8, Math.floor(points.at(-1)!.recall * 10) / 10);
  const x = (away: number) => PLOT.left + ((PLOT.right - PLOT.left) * away) / length;
  const y = (recall: number) => PLOT.bottom - ((PLOT.bottom - PLOT.top) * (recall - floor)) / (1 - floor);
  const line = points.map(({ away, recall }) => `${x(away).toFixed(1)} ${y(recall).toFixed(1)}`).join("L");
  const dueRecall = recallOn(addDays(schedule.day, due), schedule);
  const nowX = x(passed);
  return (
    <figure className="curve">
      <figcaption>
        지금 기억할 확률 <b>{percent(now)}</b>
      </figcaption>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`마지막으로 푼 날 100%에서 시작해 ${due}일째에 ${percent(dueRecall)}로 떨어질 것으로 추정해요. 그날 다시 나와요.`}
      >
        {[1, floor].map((recall) => (
          <g key={recall}>
            <line className="grid" x1={PLOT.left} x2={PLOT.right} y1={y(recall)} y2={y(recall)} />
            <text x={PLOT.left - 8} y={y(recall) + 4} textAnchor="end">
              {percent(recall)}
            </text>
          </g>
        ))}
        <path className="area" d={`M${x(0)} ${PLOT.bottom}L${line}L${PLOT.right} ${PLOT.bottom}Z`} />
        <path className="line" d={`M${line}`} />
        <line className="due" x1={x(due)} x2={x(due)} y1={y(dueRecall)} y2={PLOT.bottom} />
        <text x={x(due)} y={PLOT.bottom + 20} textAnchor="middle">
          {due}일째 복습
        </text>
        <circle className="now" cx={nowX} cy={y(now)} r="6" />
      </svg>
      <p className="hint">동그란 점이 오늘이에요. 푼 기록으로 추정한 값이에요.</p>
    </figure>
  );
}
