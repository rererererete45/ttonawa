import { callApi, type ApiResult } from "@/lib/logs/client";
import { isSettings, type SettingChanges, type Settings } from "./rules";

type Body = { settings: Settings };
const isBody = ({ settings }: Partial<Body>) => isSettings(settings);

export interface SettingsApi {
  load: () => Promise<ApiResult<Body>>;
  save: (changes: SettingChanges) => Promise<ApiResult<Body>>;
}

export const settingsApi: SettingsApi = {
  load: () => callApi<Body>(isBody, "/api/settings"),
  save: (changes) =>
    callApi<Body>(isBody, "/api/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(changes),
    }),
};
