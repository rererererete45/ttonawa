"use client";

import { speak, useCanSpeak } from "./speech";

export const SPEAKER = "M4.5 9.5v5h3l4.5 3.800V5.700L7.5 9.5zM15.5 9.300a4 4 0 0 1 0 5.400M18 6.800a7.5 7.5 0 0 1 0 10.400";

/** 단어의 소리를 듣는 단추 */
export function SpeakButton({ text, className = "speak" }: { text: string; className?: string }) {
  if (!useCanSpeak()) return null;
  return (
    <button type="button" className={className} aria-label="발음 듣기" onClick={() => speak(text)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={SPEAKER} />
      </svg>
    </button>
  );
}
