import "server-only";
import { StoreError } from "./errors";
import { getSheetTarget } from "./config";
import { TokenSource, type ServiceAccount } from "./sheets/auth";
import { Budget, DEFAULT_HTTP_OPTIONS, type HttpOptions } from "./sheets/retry";

const FILES_URL = "https://www.googleapis.com/drive/v3/files";
const SCOPE = "https://www.googleapis.com/auth/drive.readonly";
/** Vercel의 응답 한도(4.5MB)보다 작게 둔다. */
const MAX_BYTES = 4 * 1024 * 1024;

/** 서비스 계정에 공유한 드라이브 파일을 읽기만 한다. */
export class DriveFiles {
  private readonly options: HttpOptions;
  private readonly tokens: TokenSource;

  constructor(account: ServiceAccount, options: Partial<HttpOptions> = {}) {
    this.options = { ...DEFAULT_HTTP_OPTIONS, ...options };
    this.tokens = new TokenSource(account, this.options.now, SCOPE);
  }

  async read(file: string): Promise<ArrayBuffer> {
    const failed = () => new StoreError("unavailable", "Google 드라이브가 응답하지 않아요. 잠시 뒤 다시 시도해 주세요.");
    const budget = new Budget(this.options, failed);
    const token = await budget.retry(() => this.tokens.get(budget));
    let response: Response;
    let body: ArrayBuffer;
    try {
      response = await this.options.fetch(`${FILES_URL}/${encodeURIComponent(file)}?alt=media`, {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(this.options.requestTimeoutMs),
      });
      body = await response.arrayBuffer();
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
    if (response.status !== 200) throw failed();
    if (body.byteLength > MAX_BYTES) throw new StoreError("corrupt_data", "음원이 4MB보다 커서 보낼 수 없어요.");
    return body;
  }
}

let drive: DriveFiles | undefined;
export const getDriveFiles = (): DriveFiles => (drive ??= new DriveFiles(getSheetTarget()));
