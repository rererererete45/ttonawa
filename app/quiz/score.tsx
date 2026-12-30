import { Ring } from "@/app/ring";

/** 한 번에 맞힌 비율과 수. 결과 화면마다 맨 위에 둔다. */
export function Score({ clean, missed }: { clean: number; missed: number }) {
  const total = clean + missed;
  return (
    <div className="score">
      <Ring value={total > 0 ? clean / total : 0}>
        <strong>
          {total > 0 ? Math.round((clean / total) * 100) : 0}
          <small>%</small>
        </strong>
      </Ring>
      <dl>
        <div data-kind="clean">
          <dt>한 번에 맞힘</dt>
          <dd>{clean}</dd>
        </div>
        <div data-kind="missed">
          <dt>틀림</dt>
          <dd>{missed}</dd>
        </div>
      </dl>
    </div>
  );
}
