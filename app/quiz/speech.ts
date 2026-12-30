// 단어의 소리. 기기에 들어 있는 영어 음성을 쓰므로 인터넷이 없어도 난다 (명세서 5.5).
import { useSyncExternalStore } from "react";

/** 토익 듣기에 나오는 나라의 발음. 미국 발음이 절반이고 나머지를 영국과 호주가 나눈다. */
const ACCENTS = ["en-US", "en-US", "en-GB", "en-AU"] as const;

const langOf = ({ lang }: SpeechSynthesisVoice) => lang.replace("_", "-");
const isEnglish = (voice: SpeechSynthesisVoice) => langOf(voice).startsWith("en");

function voiceFor(text: string): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices().filter(isEnglish);
  // 같은 단어는 언제나 같은 발음으로 들린다.
  const turn = [...text].reduce((sum, each) => sum + each.charCodeAt(0), 0) % ACCENTS.length;
  const named = (accent: string) =>
    voices.find((voice) => langOf(voice) === accent && voice.localService) ?? voices.find((voice) => langOf(voice) === accent);
  return named(ACCENTS[turn]) ?? named(ACCENTS[0]) ?? voices[0] ?? null;
}

/** 읽을 글. `(in) -ing`, `A`와 `B` 같은 자리는 읽지 않는다. */
const plain = (text: string) =>
  text.replace(/\([^)]*\)/g, " ").replace(/[~/]|-ing\b/g, " ").replace(/\s+/g, " ").trim();

export function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  const voice = voiceFor(text);
  if (!voice) return;
  // 앞의 소리가 남아 있으면 겹치지 않게 끊는다.
  speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(plain(text));
  words.voice = voice;
  words.lang = langOf(voice);
  words.rate = 0.95;
  speechSynthesis.speak(words);
}

export const hush = () => {
  if ("speechSynthesis" in window) speechSynthesis.cancel();
};

function watch(changed: () => void) {
  if (!("speechSynthesis" in window)) return () => undefined;
  // 음성 목록은 화면이 열린 뒤에 늦게 온다.
  speechSynthesis.addEventListener("voiceschanged", changed);
  return () => speechSynthesis.removeEventListener("voiceschanged", changed);
}

/** 이 기기에 영어 음성이 있는가. 없으면 소리 단추를 보이지 않는다. */
export const useCanSpeak = (): boolean =>
  useSyncExternalStore(watch, () => "speechSynthesis" in window && speechSynthesis.getVoices().some(isEnglish), () => false);
