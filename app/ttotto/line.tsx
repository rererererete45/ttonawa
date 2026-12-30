"use client";

import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";
import { keep, readKept } from "@/app/kept";
import { clock } from "@/lib/clock";
import { kstDay, toKstIso } from "@/lib/time";
import { chooseLine, splitLine, want, type Cue } from "./logic";
import { getMode } from "./mode";
import { pictures } from "./pictures";
import "./ttotto.css";

/**
 * 나오는 자리. 크기와 위치는 ttotto.css에서 정한다.
 * card는 묻는 카드, back은 뒤집힌 카드, leap은 맞혔을 때 답 위로 솟는 것, note는 실전 해설, hero는 결과와 오늘 화면이다.
 */
type Slot = "card" | "back" | "leap" | "note" | "hero";

/** 설정까지 보고 지금 나올 것만 남긴다. */
export function useShown(cue: Cue | null): Cue | null {
  const [mode] = useState(getMode);
  return want(cue, mode) ? cue : null;
}

/** 하루에 한 번만 하는 말을 적어 두는 이름 */
const dayKey = (egg: string) => `ttonawa.ttotto.day.${egg}`;
export const saidToday = (egg: string) => readKept(dayKey(egg)) === kstDay(clock.now());
/** 새벽 2시대에 시작했고, 오늘 아직 인사하지 않았는가 */
export const isLateNight = () => toKstIso(clock.now()).slice(11, 13) === "02" && !saidToday("owl");

/** 큰 그림과 말풍선. 나오면 fallback은 읽어 주기만 하고, 나오지 않으면 fallback을 그대로 보인다. */
export function Tto({ cue, slot, fallback }: { cue: Cue | null; slot: Slot; fallback?: ReactNode }) {
  const shown = useShown(cue);
  if (!shown) return fallback ?? null;
  // 같은 카드를 다시 그려도 대사를 다시 뽑지 않는다.
  return <Scene key={shown.egg ?? shown.image} cue={shown} slot={slot} fallback={fallback} />;
}

/** 한 줄로 말할 수 있는 글자 수. 넘으면 둘로 나눈다. */
const ROOM: Record<Slot, number> = { card: 7, back: 7, note: 8, leap: 9, hero: 9 };

function Scene({ cue, slot, fallback }: { cue: Cue; slot: Slot; fallback?: ReactNode }) {
  const [pick] = useState(() => {
    const daily = cue.egg === "hundred" || cue.egg === "owl";
    const key = daily ? dayKey(cue.egg!) : `ttonawa.ttotto.last.${cue.image}.${cue.group ?? 0}`;
    const line = chooseLine(cue, readKept(key), Math.random());
    return { line, key, value: daily ? kstDay(clock.now()) : cue.egg ? null : line };
  });
  useEffect(() => {
    if (pick.value) keep(pick.key, pick.value);
  }, [pick]);
  const [first, second] = splitLine(pick.line, cue.image === "again" ? 12 : ROOM[slot]);
  return (
    <>
      <span className="ttotto" data-slot={slot} data-ttotto={cue.image} aria-hidden="true">
        <Image src={pictures[cue.image]} alt="" unoptimized loading="eager" draggable={false} />
        <b>
          {first}
          {second && <> <br />{second}</>}
        </b>
      </span>
      {fallback && <span className="hidden">{fallback}</span>}
    </>
  );
}

/** 맞힌 순간에 바로 솟아야 하는 그림을 미리 받아 둔다. */
export function useReadyPictures() {
  useEffect(() => {
    if (getMode() === "off") return;
    const timer = setTimeout(() => {
      for (const { src } of Object.values(pictures)) new window.Image().src = src;
    }, 1000);
    return () => clearTimeout(timer);
  }, []);
}
