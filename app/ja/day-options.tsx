/** 고르는 칸에 넣을 날들. 단계마다 묶는다. 이름은 `N5 3일차`처럼 단계로 시작한다. */
export function DayOptions({ days }: { days: readonly (readonly [day: number, name: string])[] }) {
  return [...Map.groupBy(days, ([, name]) => name.split(" ")[0])].map(([stage, list]) => (
    <optgroup key={stage} label={stage}>
      {list.map(([day, name]) => (
        <option key={day} value={day}>{name}</option>
      ))}
    </optgroup>
  ));
}
