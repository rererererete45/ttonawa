// 답을 저장하기 전까지만 쓰는 안내. 기록 저장을 만들면 이 파일과 쓰는 곳을 지운다.

/** 시험 도중에 나가려 할 때의 설명 */
export const LOSE_ANSWERS = "지금까지 푼 답은 사라져요.";

export function NotSaved() {
  return <p className="not-saved">아직 기록이 저장되지 않아요. 연습으로만 풀어 주세요.</p>;
}
