import { soundOn } from "./device";

let context: AudioContext | null = null;

/** 짧고 둥근 소리 하나. 녹음 파일을 두지 않고 기기에서 만든다. */
function tone(audio: AudioContext, frequency: number, at: number, seconds: number, volume: number) {
  const source = audio.createOscillator();
  const gain = audio.createGain();
  const start = audio.currentTime + at;
  source.type = "sine";
  source.frequency.value = frequency;
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
  source.connect(gain).connect(audio.destination);
  source.start(start);
  source.stop(start + seconds);
}

function play(notes: readonly (readonly [frequency: number, at: number, seconds: number, volume: number])[]) {
  if (!soundOn()) return;
  try {
    context ??= new AudioContext();
    // 화면을 껐다 켜면 멈춰 있을 수 있다.
    void context.resume();
    for (const note of notes) tone(context, ...note);
  } catch {
    // 소리를 못 내는 기기에서도 시험은 이어진다.
  }
}

/** 이어서 맞힐수록 한 음씩 올라간다 (도 레 미 솔 라, 한 옥타브 위까지). */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
export function playRight(run: number) {
  const base = 523.25 * 2 ** (SCALE[Math.min(Math.max(run, 1), SCALE.length) - 1] / 12);
  play([[base, 0, 0.16, 0.12], [base * 1.5, 0.07, 0.26, 0.1]]);
}
export const playWrong = () => play([[196, 0, 0.22, 0.14], [174.6, 0.09, 0.3, 0.12]]);
