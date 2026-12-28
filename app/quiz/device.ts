// 이 기기에만 두는 시험 설정. 저장소를 막아 둔 브라우저에서도 시험은 볼 수 있어야 한다.
const SETUP = "ttonawa.quiz.setup";
const VIBRATION = "ttonawa.quiz.vibration";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 다음에 기본값으로 시작할 뿐이다.
  }
}

export const readSetupText = () => read(SETUP);
export const saveSetup = (setup: object) => write(SETUP, JSON.stringify(setup));

/** PC의 Chrome에도 진동 기능은 있지만 울리지 않으므로 손가락으로 쓰는 기기에서만 켠다. */
export const canVibrate = () =>
  "vibrate" in navigator && window.matchMedia("(pointer: coarse)").matches;
export const vibrationOn = () => read(VIBRATION) !== "off";
export const setVibration = (on: boolean) => write(VIBRATION, on ? "on" : "off");

/** 오답일 때 짧게 진동한다 (명세서 10.1). */
export function vibrateWrong() {
  if (canVibrate() && vibrationOn()) navigator.vibrate(80);
}
