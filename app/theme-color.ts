"use client";

import { useEffect } from "react";

/** 책상이 있는 화면에서 휴대폰의 상태 표시줄까지 같은 색으로 잇는다. globals.css의 --stage와 같다. */
const STAGE = { light: "#e9ecf1", dark: "#1d1f22" };

export function useStageThemeColor() {
  useEffect(() => {
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const before = metas.map(({ content }) => content);
    for (const meta of metas) meta.content = meta.media.includes("dark") ? STAGE.dark : STAGE.light;
    return () => metas.forEach((meta, index) => (meta.content = before[index]));
  }, []);
}
