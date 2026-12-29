// 빌드한 앱을 가짜 설정으로 띄운다. `npm run build` 다음에 쓴다.
import { spawn, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { createServer, type AddressInfo } from "node:net";
import { encode } from "next-auth/jwt";

const SECRET = "fake-secret-for-http-tests";
export const OWNER = "owner@example.com";
export const COOKIE = "ttonawa.session-token";

// 프로세스 환경변수가 .env.local보다 우선하므로 실제 키는 쓰이지 않는다.
export const FAKE_ENV = {
  AUTH_SECRET: SECRET,
  AUTH_GOOGLE_ID: "fake-google-id",
  AUTH_GOOGLE_SECRET: "fake-google-secret",
  ALLOWED_EMAIL: OWNER,
  GOOGLE_SERVICE_ACCOUNT_EMAIL: "",
  GOOGLE_PRIVATE_KEY: "",
  SHEET_ID: "",
  TEST_SHEET_ID: "",
};

export interface Server {
  url: string;
  stop: () => Promise<void>;
}

/** 3001을 쓰는 개발 서버와 부딪치지 않게 빈 포트를 고른다. */
async function freePort(): Promise<number> {
  const probe = createServer().listen(0, "localhost");
  await once(probe, "listening");
  const { port } = probe.address() as AddressInfo;
  probe.close();
  await once(probe, "close");
  return port;
}

async function stopProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill("SIGTERM");
  await once(child, "exit");
}

export async function startServer(env: Record<string, string> = {}): Promise<Server> {
  const port = await freePort();
  const url = `http://localhost:${port}`;
  const child = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", "localhost", "-p", `${port}`],
    {
      stdio: "ignore",
      env: {
        ...process.env,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        NEXTAUTH_URL: url,
        ...FAKE_ENV,
        ...env,
      },
    },
  );

  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) break;
    try {
      await fetch(`${url}/signin`);
      return { url, stop: () => stopProcess(child) };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  await stopProcess(child);
  throw new Error("서버가 뜨지 않았다. 먼저 npm run build를 실행한다.");
}

export const sessionFor = (email: string, secret = SECRET) =>
  encode({ token: { email }, secret });

export const cookie = (session: string, name = COOKIE) => ({ cookie: `${name}=${session}` });
