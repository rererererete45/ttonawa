"use client";

import "./globals.css";
import { Trouble } from "./trouble";

/** 맨 위의 틀에서 오류가 나면 틀까지 새로 그려야 해서 html부터 적는다. */
export default function GlobalError({ error }: { error: unknown }) {
  return (
    <html lang="ko">
      <body>
        <title>문제가 생겼어요 | 또나와</title>
        <Trouble error={error} retry={() => window.location.reload()} />
      </body>
    </html>
  );
}
