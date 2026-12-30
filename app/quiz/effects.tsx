"use client";

import { useState } from "react";
import { Switch } from "@/app/switch";
import { canVibrate, extrasOn, setExtrasOn, setSound, setVibration, soundOn, vibrationOn } from "./device";
import { useCanSpeak } from "./speech";

/** 이 기기에서만 쓰는 효과음과 진동. 브라우저에서만 그린다. */
export function Effects() {
  const [vibrate, setVibrate] = useState(vibrationOn);
  const [sound, setSoundState] = useState(soundOn);
  return (
    <div className="cells">
      <Switch
        label="효과음" on={sound}
        onChange={(on) => {
          setSoundState(on);
          setSound(on);
        }}
      />
      {canVibrate() && (
        <Switch
          label="틀리면 진동" on={vibrate}
          onChange={(on) => {
            setVibrate(on);
            setVibration(on);
          }}
        />
      )}
    </div>
  );
}

/** 단어 시험에 섞어 낼 문제. 이 기기에만 기억한다. */
export function ExtraTypes() {
  const [extras, setExtras] = useState(extrasOn);
  const canSpeak = useCanSpeak();
  const change = (part: Partial<typeof extras>) => {
    const next = { ...extras, ...part };
    setExtras(next);
    setExtrasOn(next);
  };
  return (
    <>
      <div className="cells">
        {canSpeak && <Switch label="소리 듣고 뜻 고르기" on={extras.hear} onChange={(hear) => change({ hear })} />}
        <Switch label="영어로 쓰기" on={extras.type} onChange={(type) => change({ type })} />
      </div>
      <p className="hint">
        {canSpeak
          ? "소리를 켜면 답한 뒤에 발음도 들려줘요. 쓰기는 이미 익힌 단어에만 나오고, 철자를 틀려도 복습일은 그대로예요."
          : "이 기기에는 영어 음성이 없어 소리 문제를 낼 수 없어요. 쓰기는 이미 익힌 단어에만 나와요."}
      </p>
    </>
  );
}
