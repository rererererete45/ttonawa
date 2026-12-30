"use client";

import { flushSync } from "react-dom";
import { returnToPlace, run, type Move } from "@/lib/motion";

/** 주소는 그대로 두고 화면만 바꿀 때 쓴다. 시험을 시작하고 끝내는 것처럼 상태를 바꾸는 일을 넘긴다. */
export const moveTo = (move: Move, update: () => void): void =>
  run(move, () => {
    flushSync(update);
    if (move === "dismiss") returnToPlace();
  });
