// 이 기기에만 두는 시험 설정
import { keep, readKept } from "@/app/kept";
import type { Language } from "@/lib/languages";
import type { Extras } from "@/lib/quiz/session";

/** 시험 범위는 언어마다 따로 기억한다. */
const SETUP = { en: "ttonawa.quiz.setup", ja: "ttonawa.ja.setup" } as const;
const VIBRATION = "ttonawa.quiz.vibration";
const SOUND = "ttonawa.quiz.sound";

export const readSetupText = (language: Language) => readKept(SETUP[language]);
export const saveSetup = (language: Language, setup: object) => keep(SETUP[language], JSON.stringify(setup));

/** PC의 Chrome에도 진동 기능은 있지만 울리지 않으므로 손가락으로 쓰는 기기에서만 켠다. */
export const canVibrate = () =>
  "vibrate" in navigator && window.matchMedia("(pointer: coarse)").matches;
export const vibrationOn = () => readKept(VIBRATION) !== "off";
export const setVibration = (on: boolean) => keep(VIBRATION, on ? "on" : "off");

/** 회사나 도서관에서 갑자기 울리지 않게 켠 기기에서만 소리를 낸다. */
export const soundOn = () => readKept(SOUND) === "on";
export const setSound = (on: boolean) => keep(SOUND, on ? "on" : "off");

const HEAR = "ttonawa.quiz.hear";
const TYPE = "ttonawa.quiz.type";
const RECALL = "ttonawa.quiz.recall";
/**
 * 섞어 낼 문제. 소리와 쓰기는 켠 기기에서만 낸다. 소리는 회사에서 갑자기 나지 않게, 쓰기는 토익이 철자를 묻지 않아서다.
 * 보기를 가리는 것은 끄지 않은 기기에서 모두 한다.
 */
export const extrasOn = (): Extras => ({
  hear: readKept(HEAR) === "on", type: readKept(TYPE) === "on", recall: readKept(RECALL) !== "off",
});
export const setExtrasOn = ({ hear, type, recall }: Extras) => {
  keep(RECALL, recall ? "on" : "off");
  keep(HEAR, hear ? "on" : "off");
  keep(TYPE, type ? "on" : "off");
};

/** 오답일 때 짧게 진동한다 (명세서 10.1). */
export function vibrateWrong() {
  if (canVibrate() && vibrationOn()) navigator.vibrate(80);
}
