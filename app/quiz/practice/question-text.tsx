import { promptOf, type Question } from "@/lib/practice/rules";

/** 채점할 때 정답에 치는 동그라미. 시험 카드의 것과 같은 모양이다. */
const Circle = () => (
  <svg className="circled" viewBox="0 0 200 120" preserveAspectRatio="none" aria-hidden="true">
    <path d="M118 9C70 2 14 22 11 62c-3 36 46 52 94 50 50-2 86-24 84-58C187 22 138 6 84 13" />
  </svg>
);

/**
 * 문제의 글. 답하기 전에는 빈칸이고, 답하면 빈칸에 정답을 채운다.
 * picked는 고른 보기, 모르겠다고 했으면 null, 아직 답하지 않았으면 undefined
 */
export function QuestionText({
  question: { text, options, answer }, picked,
}: {
  question: Question;
  picked: number | null | undefined;
}) {
  const { before, target, after, ask } = promptOf(text)!;
  const right = picked === answer;
  const filled = picked !== undefined && (
    <>
      {!right && picked !== null && (
        <del>
          <span className="hidden">내가 고른 답 </span>
          {options[picked]}
        </del>
      )}{" "}
      <ins data-right={right}>
        <span className="hidden">정답 </span>
        {options[answer]}
        {right && <Circle />}
      </ins>
    </>
  );
  if (ask) {
    return (
      <>
        <p className="passage">{before}</p>
        <p className="asked"><b>{ask}</b></p>
      </>
    );
  }
  if (target === null) {
    return (
      <p>
        {before}
        {filled || (
          <span className="blank">
            <span className="hidden">빈칸</span>
          </span>
        )}
        {after}
      </p>
    );
  }
  return (
    <>
      <p>
        {before}
        <mark>{target}</mark>
        {after}
      </p>
      <p className="asked">
        <b>{target}</b> {filled ? <>= {filled}</> : "is closest in meaning to"}
      </p>
    </>
  );
}
