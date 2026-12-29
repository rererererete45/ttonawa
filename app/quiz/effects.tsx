"use client";

import { useState } from "react";
import { Switch } from "@/app/switch";
import { canVibrate, setSound, setVibration, soundOn, vibrationOn } from "./device";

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
