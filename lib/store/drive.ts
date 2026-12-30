import "server-only";
import { bytesBetween, steadyOf, type Steady } from "@/lib/listening/clip";
import { titleLength } from "@/lib/listening/exact";
import type { AudioPlace } from "@/lib/listening/rules";
import { StoreError } from "./errors";
import { getSheetTarget } from "./config";
import { TokenSource, type ServiceAccount } from "./sheets/auth";
import { Budget, DEFAULT_HTTP_OPTIONS, type HttpOptions } from "./sheets/retry";

const FILES_URL = "https://www.googleapis.com/drive/v3/files";
const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
/** 받는 대로 흘려보내므로 Vercel의 응답 한도(4.5MB)에 걸리지 않는다. 엉뚱한 파일을 적었을 때만 막는다. */
const MAX_BYTES = 20 * 1024 * 1024;
/** 비트레이트를 알아보려고 먼저 받는 앞부분. 조각이 열 개쯤 들어간다. */
const HEAD_BYTES = 16 * 1024;

/** 서비스 계정에 공유한 드라이브 파일을 읽기만 한다. */
export class DriveFiles {
  private readonly options: HttpOptions;
  private readonly tokens: TokenSource;
  private readonly heads = new Map<string, Promise<Steady | null>>();

  constructor(account: ServiceAccount, options: Partial<HttpOptions> = {}) {
    this.options = { ...DEFAULT_HTTP_OPTIONS, ...options };
    this.tokens = new TokenSource(account, this.options.now, SCOPE);
  }

  /**
   * from초부터 to초까지가 든 부분. at은 받은 첫 바이트의 시각이다. 비트레이트가 바뀌는 음원은 자리를 셈할 수 없어
   * 전체를 주고 at은 null이다.
   */
  async openBetween(place: AudioPlace, from: number, to: number): Promise<{ body: ReadableStream<Uint8Array>; bytes: number | null; at: number | null }> {
    const steady = await this.steadyOf(place);
    if (!steady) return { ...(await this.open(place)), at: null };
    const [base, end] = place.bytes ?? [0, Infinity];
    const { bytes: [first, last], at } = bytesBetween(steady, from, to);
    return { ...(await this.open({ file: place.file, bytes: [base + first, Math.min(base + last, end)] })), at };
  }

  /** 음원의 앞부분을 한 번만 받아 기억한다. 받지 못했으면 다음에 다시 받는다. */
  private steadyOf(place: AudioPlace): Promise<Steady | null> {
    const key = `${place.file}#${place.bytes?.[0] ?? 0}`;
    const known = this.heads.get(key);
    if (known) return known;
    const read = async (skip: number) => {
      const from = (place.bytes?.[0] ?? 0) + skip;
      const { body } = await this.open({ file: place.file, bytes: [from, from + HEAD_BYTES - 1] });
      return new Uint8Array(await new Response(body).arrayBuffer());
    };
    const found = (async () => {
      const head = await read(0);
      // 앞에 그림 같은 것이 크게 붙어 있으면 그 뒤를 다시 받는다.
      const title = titleLength(head);
      if (title + HEAD_BYTES / 2 < head.length || title === 0) return steadyOf(head);
      const steady = steadyOf(await read(title));
      return steady && { ...steady, first: steady.first + title };
    })();
    this.heads.set(key, found);
    found.catch(() => this.heads.delete(key));
    return found;
  }

  /** 파일이나 그 한 부분의 내용과 크기. 내용은 받는 대로 나온다. 크기를 알려 주지 않으면 null */
  async open({ file, bytes: part }: AudioPlace): Promise<{ body: ReadableStream<Uint8Array>; bytes: number | null }> {
    const failed = () => new StoreError("unavailable", "Google 드라이브가 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.");
    const budget = new Budget(this.options, failed);
    const token = await budget.retry(() => this.tokens.get(budget));
    let response: Response;
    try {
      response = await this.options.fetch(`${FILES_URL}/${encodeURIComponent(file)}?alt=media`, {
        headers: { authorization: `Bearer ${token}`, ...(part && { range: `bytes=${part.join("-")}` }) },
        // 내용을 다 보낼 때까지 걸린다.
        signal: AbortSignal.timeout(this.options.requestTimeoutMs * 4),
      });
    } catch {
      throw failed();
    }
    // Google의 오류 문장은 파일이나 계정의 이름을 담을 수 있어 그대로 옮기지 않는다.
    if ([401, 403, 404].includes(response.status)) {
      throw new StoreError(
        "access_denied",
        "음원에 접근할 수 없어요. 드라이브의 음원 폴더를 시트처럼 서비스 계정에 공유했는지, Google Drive API를 켰는지 확인해 주세요.",
      );
    }
    const bytes = Number(response.headers.get("content-length")) || null;
    // 시트에 적힌 자리가 파일보다 뒤면 416이 온다. 한 부분을 달랬는데 200이면 전체가 온 것이라 시각이 어긋난다.
    if (response.status === 416) throw new StoreError("corrupt_data", "시트에 적힌 음원의 자리가 파일과 맞지 않아요.");
    if (response.status !== (part ? 206 : 200) || !response.body) throw failed();
    if (bytes !== null && bytes > MAX_BYTES) throw new StoreError("corrupt_data", "음원이 20MB보다 커서 보낼 수 없어요.");
    return { body: response.body, bytes };
  }
}

let drive: DriveFiles | undefined;
export const getDriveFiles = (): DriveFiles => (drive ??= new DriveFiles(getSheetTarget()));
