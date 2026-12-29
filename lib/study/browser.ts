// 학습 상태와 설정에 브라우저의 기능을 이어 준다. 화면을 옮겨 다녀도 하나씩만 쓴다.
import { openRecorder } from "@/lib/logs/browser";
import { keepSettings, loadKeptSettings } from "@/lib/offline/browser";
import { settingsApi } from "@/lib/settings/client";
import { SettingsStore } from "@/lib/settings/store";
import { putStates } from "./client";
import { Study } from "./study";

/** 앱으로 돌아왔을 때 이만큼 지났으면 설정을 다시 읽는다. */
const RECHECK_MS = 15_000;

let study: { account: string; study: Study } | null = null;
let settings: { account: string; store: SettingsStore; readAt: number } | null = null;

/** 저장소를 막아 둔 브라우저에서는 이 화면을 닫을 때까지만 기억한다. */
function createMark(key: string) {
  let value: string | null = null;
  try {
    value = localStorage.getItem(key);
  } catch {}
  return {
    read() {
      try {
        // 다른 탭에서 푼 것도 안다.
        value = localStorage.getItem(key);
      } catch {}
      return value;
    },
    write(next: string | null) {
      value = next;
      try {
        if (next === null) localStorage.removeItem(key);
        else localStorage.setItem(key, next);
      } catch {}
    },
  };
}

export function openStudy(account: string): Study {
  if (study?.account !== account) {
    study = {
      account,
      study: new Study({
        recorder: openRecorder(account),
        put: (rows) => putStates(account, rows),
        mark: createMark(`ttonawa.states.${account}`),
        now: () => performance.now(),
        pause: () => new Promise((resolve) => setTimeout(resolve, 0)),
      }),
    };
  }
  return study.study;
}

export function openSettings(account: string): SettingsStore {
  if (settings?.account !== account) {
    const store = new SettingsStore({
      api: settingsApi,
      loadKept: () => loadKeptSettings(account),
      keep: (next) => keepSettings(account, next),
    });
    settings = { account, store, readAt: 0 };
    const recheck = () => {
      if (settings?.store === store && document.visibilityState === "visible") refreshSettings();
    };
    window.addEventListener("focus", recheck);
    document.addEventListener("visibilitychange", recheck);
    window.addEventListener("online", () => refreshSettings(true));
  }
  refreshSettings();
  return settings!.store;
}

function refreshSettings(now = false): void {
  if (!settings || (!now && Date.now() - settings.readAt < RECHECK_MS)) return;
  settings.readAt = Date.now();
  void settings.store.refresh();
}
