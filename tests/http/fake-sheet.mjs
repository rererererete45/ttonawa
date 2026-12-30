// 빌드한 서버에 끼워 넣어 Google 시트인 척한다. NODE_OPTIONS=--import 로 켠다. 내용은 모두 지어낸 것이다.
import { readFileSync } from "node:fs";

const tabs = JSON.parse(readFileSync(process.env.FAKE_SHEET, "utf8"));
const real = globalThis.fetch;
const json = (body) => Response.json(body);

globalThis.fetch = async (url, init) => {
  const { host, pathname, searchParams } = new URL(String(url.url ?? url));
  if (host === "oauth2.googleapis.com") return json({ access_token: "made-up", expires_in: 3600 });
  if (host !== "sheets.googleapis.com") return real(url, init);
  if (!pathname.includes(":batchGet")) {
    return json({
      properties: { title: "지어낸 시트" },
      sheets: Object.keys(tabs).map((title, sheetId) => ({ properties: { sheetId, title } })),
    });
  }
  return json({
    valueRanges: searchParams.getAll("ranges").map((range) => ({ values: tabs[/^'(.*?)'/.exec(range)[1]] ?? [] })),
  });
};
