/** 채점 표시. 색 없이도 구분되게 그림을 함께 둔다. */
export function Mark({ mark }: { mark: "O" | "X" }) {
  return (
    <b className="mark" data-mark={mark}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={mark === "O" ? "M6 12.5l4 4 8-9" : "M7.5 7.5l9 9M16.5 7.5l-9 9"} />
      </svg>
      <span className="hidden">{mark === "O" ? " 정답" : " 내가 고른 답"}</span>
    </b>
  );
}
