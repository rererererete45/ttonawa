"use client";

import { useCallback, useState } from "react";
import { keep, readKept } from "@/app/kept";

/** 켜고 끄는 스위치. iOS의 기본 스위치와 같은 모양이다. */
export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="toggle">
      {label}
      <input type="checkbox" role="switch" checked={on} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

/** 켠 것과 끈 것은 이 기기에만 기억한다. 다른 편을 열어도 그대로다. */
export function useKeptSwitch(name: string, startsOn: boolean): [boolean, (on: boolean) => void] {
  const key = `ttonawa.listen.${name}`;
  const [on, setOn] = useState(() => {
    const kept = readKept(key);
    return kept === null ? startsOn : kept === "on";
  });
  const change = useCallback((next: boolean) => {
    setOn(next);
    keep(key, next ? "on" : "off");
  }, [key]);
  return [on, change];
}
