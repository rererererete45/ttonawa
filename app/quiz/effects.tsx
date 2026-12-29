"use client";

import { useState } from "react";
import { canVibrate, setSound, setVibration, soundOn, vibrationOn } from "./device";

/** 이 기기에서만 쓰는 효과음과 진동. 브라우저에서만 그린다. */
export function Effects() {
  const [vibrate, setVibrate] = useState(vibrationOn);
  const [sound, setSoundState] = useState(soundOn);
  return (
    <div className="switches">
      <label className="switch">
        <input
          type="checkbox"
          checked={sound}
          onChange={(event) => {
            setSoundState(event.target.checked);
            setSound(event.target.checked);
          }}
        />
        효과음
      </label>
      {canVibrate() && (
        <label className="switch">
          <input
            type="checkbox"
            checked={vibrate}
            onChange={(event) => {
              setVibrate(event.target.checked);
              setVibration(event.target.checked);
            }}
          />
          틀리면 진동
        </label>
      )}
    </div>
  );
}
