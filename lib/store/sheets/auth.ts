import "server-only";
import { createSign } from "node:crypto";
import { StoreError } from "../errors";
import type { Budget } from "./retry";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
/** 만료되기 이만큼 전에 새로 받는다. */
const REFRESH_MARGIN_MS = 5 * 60 * 1000;

export interface ServiceAccount {
  clientEmail: string;
  privateKey: string;
}

function encode(value: object): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

/** 서비스 계정으로 접근 토큰을 받고, 만료 직전까지 재사용한다. */
export class TokenSource {
  private cached: { token: string; refreshAt: number } | undefined;
  private pending: Promise<string> | undefined;

  constructor(
    private readonly account: ServiceAccount,
    private readonly now: () => number,
    private readonly scope = SHEETS_SCOPE,
  ) {}

  /** 동시에 불러도 요청은 하나만 보낸다. */
  async get(budget: Budget): Promise<string> {
    if (this.cached && this.now() < this.cached.refreshAt) {
      return this.cached.token;
    }
    this.pending ??= this.request(budget).finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  /** 서버가 거절한 토큰을 버린다. */
  discard(token: string): void {
    if (this.cached?.token === token) this.cached = undefined;
  }

  private async request(budget: Budget): Promise<string> {
    const issuedAt = this.now();
    const { status, body } = await budget.send(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: this.sign(Math.floor(issuedAt / 1000)),
      }),
    });
    const { access_token: token, expires_in: expiresIn } = (body ?? {}) as {
      access_token?: unknown;
      expires_in?: unknown;
    };
    if (
      status !== 200 ||
      typeof token !== "string" ||
      typeof expiresIn !== "number"
    ) {
      throw new StoreError(
        "access_denied",
        "서비스 계정 인증에 실패했습니다. GOOGLE_SERVICE_ACCOUNT_EMAIL과 GOOGLE_PRIVATE_KEY를 확인해 주세요.",
      );
    }
    this.cached = {
      token,
      refreshAt: issuedAt + expiresIn * 1000 - REFRESH_MARGIN_MS,
    };
    return token;
  }

  private sign(issuedAt: number): string {
    const unsigned = `${encode({ alg: "RS256", typ: "JWT" })}.${encode({
      iss: this.account.clientEmail,
      scope: this.scope,
      aud: TOKEN_URL,
      iat: issuedAt,
      exp: issuedAt + 3600,
    })}`;
    try {
      const signature = createSign("RSA-SHA256")
        .update(unsigned)
        .sign(this.account.privateKey, "base64url");
      return `${unsigned}.${signature}`;
    } catch {
      throw new StoreError(
        "access_denied",
        "GOOGLE_PRIVATE_KEY 형식이 올바르지 않습니다.",
      );
    }
  }
}
