import type { CSSProperties, ReactNode } from "react";

/** 아직 오지 않은 글이나 단추의 자리. 크기는 rem이다. */
export function Bone({ width, height = 1, round = false }: { width?: number; height?: number; round?: boolean }) {
  const style: CSSProperties = { width: width ? `${width}rem` : "100%", height: `${height}rem` };
  return <i className="bone" data-round={round} style={style} />;
}

/**
 * 읽는 동안 들어올 내용의 자리를 미리 잡아 둔다. 다 읽었을 때 화면이 밀리지 않아야 엉뚱한 것을 누르지 않는다.
 * 그림은 읽어 주지 않고 label만 알린다.
 */
export function Skeleton({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className ? `skeleton ${className}` : "skeleton"} role="status">
      <span className="hidden">{label}</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

const times = (count: number) => Array.from({ length: count }, (_, index) => index);

/** 줄을 쌓은 묶음의 자리 */
export const RowBones = ({ count }: { count: number }) => (
  <div className="cells">
    {times(count).map((index) => (
      <div key={index} className="cell">
        <Bone width={5 + ((index * 3) % 5)} />
        <Bone width={3} />
      </div>
    ))}
  </div>
);

/** 고르는 화면의 자리: 범위를 고르는 띠와 묶음 하나 */
export const SetupSkeleton = ({ label }: { label: string }) => (
  <Skeleton label={label}>
    <Bone height={2.5} />
    <RowBones count={4} />
  </Skeleton>
);
