import { ownerOnly, privateJson, readJsonObject } from "@/lib/http";
import { readSettingChanges } from "@/lib/settings/rules";
import { getSheetsClient } from "@/lib/store";
import { loadSettings, saveSettings } from "@/lib/store/settings";

/** 없거나 잘못 적힌 값은 기본값으로 준다. */
export function GET(): Promise<Response> {
  return ownerOnly(async () => privateJson({ settings: await loadSettings(getSheetsClient()) }));
}

/** 보낸 것만 바꾼다. */
export function PATCH(request: Request): Promise<Response> {
  return ownerOnly(async () => {
    const changes = readSettingChanges(await readJsonObject(request));
    return privateJson({ settings: await saveSettings(getSheetsClient(), changes) });
  });
}
