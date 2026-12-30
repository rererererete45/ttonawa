"use client";

import { useState } from "react";
import { useLanguage } from "@/app/language";
import { Switch } from "@/app/switch";
import { modeFrom } from "@/app/ttotto/logic";
import { getMode, saveMode } from "@/app/ttotto/mode";
import { canVibrate, extrasOn, setExtrasOn, setSound, setVibration, soundOn, vibrationOn } from "./device";
import { useCanSpeak } from "./speech";

/** 이 기기에서만 쓰는 효과음과 진동. 브라우저에서만 그린다. */
export function Effects() {
  const [vibrate, setVibrate] = useState(vibrationOn);
  const [sound, setSoundState] = useState(soundOn);
  const [mode, setMode] = useState(getMode);
  return (
    <div className="cells">
      <label className="cell menu">
        <span>또또 리액션</span>
        <select
          value={mode}
          onChange={(event) => {
            const chosen = modeFrom(event.target.value);
            setMode(chosen);
            saveMode(chosen);
          }}
        >
          <option value="quiet">가끔</option>
          <option value="always">항상</option>
          <option value="off">끄기</option>
        </select>
      </label>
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

/** 단어 시험을 내는 방법. 이 기기에만 기억한다. */
export function ExtraTypes() {
  const [extras, setExtras] = useState(extrasOn);
  const language = useLanguage();
  const canSpeak = useCanSpeak(language);
  const change = (part: Partial<typeof extras>) => {
    const next = { ...extras, ...part };
    setExtras(next);
    setExtrasOn(next);
  };
  return (
    <>
      <div className="cells">
        <Switch label="보기 가리고 먼저 떠올리기" on={extras.recall} onChange={(recall) => change({ recall })} />
        {canSpeak && <Switch label="소리 듣고 뜻 고르기" on={extras.hear} onChange={(hear) => change({ hear })} />}
        {language === "en" && <Switch label="영어로 쓰기" on={extras.type} onChange={(type) => change({ type })} />}
      </div>
      <p className="hint">
        {language === "ja" ? "답이" : "뜻이"} 떠오르면 눌러서 보기를 열어요. 보기를 보고 짐작해서 맞히는 것을 막아 줘요.{" "}
        {language === "ja" ? (canSpeak
          ? "소리를 켜면 답한 뒤에 발음도 들려줘요."
          : "이 기기에는 일본어 음성이 없어 소리 문제를 낼 수 없어요. 기기 설정의 텍스트 음성 변환에서 일본어를 받으면 나와요.")
          : canSpeak
          ? "소리를 켜면 답한 뒤에 발음도 들려줘요. 쓰기는 이미 익힌 단어에만 나오고, 철자를 틀려도 복습일은 그대로예요."
          : "이 기기에는 영어 음성이 없어 소리 문제를 낼 수 없어요. 쓰기는 이미 익힌 단어에만 나와요."}
      </p>
    </>
  );
}
