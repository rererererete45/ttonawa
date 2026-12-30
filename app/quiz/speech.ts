// 단어의 소리. 기기에 들어 있는 음성을 쓰므로 인터넷이 없어도 난다 (명세서 5.5).
import { useSyncExternalStore } from "react";
import type { Language } from "@/lib/languages";
import type { Word } from "@/lib/words/rules";

/** 토익 듣기에 나오는 나라의 발음. 미국 발음이 절반이고 나머지를 영국과 호주가 나눈다. */
const ACCENTS = ["en-US", "en-US", "en-GB", "en-AU"] as const;

const langOf = ({ lang }: SpeechSynthesisVoice) => lang.replace("_", "-");
const speaks = (voice: SpeechSynthesisVoice, language: Language) => langOf(voice).startsWith(language);

function voiceFor(text: string, language: Language): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices().filter((voice) => speaks(voice, language));
  if (language === "ja") return voices.find(({ localService }) => localService) ?? voices[0] ?? null;
  // 같은 단어는 언제나 같은 발음으로 들린다.
  const turn = [...text].reduce((sum, each) => sum + each.charCodeAt(0), 0) % ACCENTS.length;
  const named = (accent: string) =>
    voices.find((voice) => langOf(voice) === accent && voice.localService) ?? voices.find((voice) => langOf(voice) === accent);
  return named(ACCENTS[turn]) ?? named(ACCENTS[0]) ?? voices[0] ?? null;
}

/** 읽을 글. `(in) -ing`, `A`와 `B` 같은 자리는 읽지 않는다. */
const plain = (text: string) =>
  text.replace(/\([^)]*\)/g, " ").replace(/[~/]|-ing\b/g, " ").replace(/\s+/g, " ").trim();

/**
 * 단어를 읽는다. 일본어는 한자로 넘기면 다르게 읽을 수 있어 가나로 넘긴다. 가나 한 글자는 거꾸로 は를 조사로
 * 보고 와로 읽을 수 있어 한자로 넘긴다.
 */
export function speakWord({ word, ja }: Word) {
  if (ja) speak(ja.reading.length > 1 ? ja.reading : word, "ja");
  else speak(word, "en");
}

function speak(text: string, language: Language) {
  if (!("speechSynthesis" in window)) return;
  const voice = voiceFor(text, language);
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

/** 이 기기에 그 언어의 음성이 있는가. 없으면 소리 단추를 보이지 않는다. */
export const useCanSpeak = (language: Language): boolean =>
  useSyncExternalStore(
    watch,
    () => "speechSynthesis" in window && speechSynthesis.getVoices().some((voice) => speaks(voice, language)),
    () => false,
  );
