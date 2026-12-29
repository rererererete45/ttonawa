// 휴대폰에서 앱의 첫 화면까지 돌아온 뒤 또 뒤로 가면, 바로 꺼지지 않고 나갈지 묻는다 (명세서 10.1).
//
// 브라우저는 앱이 꺼지는 뒤로 가기를 알려 주지 않는다. 그래서 첫 화면 위에 똑같은 자리를 몇 개 더해 두고,
// 그 자리에서 한 칸 내려온 것을 "나가려고 눌렀다"로 본다. Chrome은 사용자가 화면을 누르기 전에 더한 자리를
// 건너뛰고, 그때는 같은 화면의 다른 자리까지 함께 건너뛴다. 그래서 눌린 바로 그때에만 더한다.

/** 더해 두는 자리의 수. 두 번을 받고, 그사이 화면을 밀기만 해서 다시 채우지 못할 때를 위해 하나 더 둔다. */
export const SPARE = 3;
/** 창이 닫히지 않은 것으로 보기까지 기다리는 시간 */
export const CLOSE_MS = 400;
const KEY = "ttonawa.exit";

/**
 * idle: 평소, warned: 한 번 눌렀다, asking: 나갈지 묻는 창, closing: 나가기를 골라 닫는 중,
 * released: 스스로 닫지 못해 다음 뒤로 가기를 막지 않는다.
 */
export type ExitStep = "idle" | "warned" | "asking" | "closing" | "released";

interface Entry {
  key: string;
  index: number;
}
/** 브라우저의 Navigation API에서 쓰는 만큼. entries()는 이 앱의 자리만 이어서 준다. */
export interface NavigationLike {
  currentEntry: Entry | null;
  entries: () => Entry[];
  addEventListener: (type: "currententrychange", listener: () => void) => void;
}

export interface ExitDeps {
  navigation: NavigationLike;
  history: Pick<History, "state" | "pushState" | "replaceState" | "go">;
  url: () => string;
  storage: Pick<Storage, "getItem" | "setItem">;
  /** 방금 사용자가 화면을 눌렀는가 */
  activated: () => boolean;
  /** 지금은 묻지 않을 때인가. 로그인 화면이거나 다른 창이 떠 있다. */
  busy: () => boolean;
  close: () => void;
  later: (run: () => void, ms: number) => void;
}

export class ExitGate {
  private step: ExitStep = "idle";
  private readonly listeners = new Set<() => void>();
  /** 우리가 더한 자리. 새로 고쳐도 알아보게 기기에 적어 둔다. */
  private added: ReadonlySet<string>;
  /** 마지막으로 본 자리와 그 화면 */
  private here: { index: number; state: unknown; url: string };

  constructor(private readonly deps: ExitDeps) {
    this.added = readKeys(deps.storage);
    this.here = this.look();
    // 화면이 주소를 바꾸면 따라 적는다. 뒤로 가기로 바뀐 것은 back()이 앞의 자리와 견준 뒤에 적는다.
    deps.navigation.addEventListener("currententrychange", () => {
      if (this.index() >= this.here.index) this.here = this.look();
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): ExitStep => this.step;

  /** 이 자리에서 뒤로 가면 앱에 돌아갈 화면이 없는가 */
  atRoot(index = this.index()): boolean {
    return index <= this.depth();
  }

  /** 사용자가 화면을 만졌다. 세던 것을 처음으로 돌리고, holding이 아니면 자리를 채운다. */
  touch(holding = false): void {
    if (this.step === "asking" || this.step === "closing") return;
    this.set("idle");
    if (!holding && !this.deps.busy()) this.fill();
  }

  /** 뒤로 가기로 자리가 바뀌었다. 여기서 받았으면 참이고, 거짓이면 Next가 그 화면을 연다. */
  back(): boolean {
    const [before, index] = [this.here, this.index()];
    if (!this.atRoot(before.index) || !this.atRoot(index)) {
      this.here = this.look();
      this.set("idle");
      return false;
    }
    // 자리만 내려왔고 화면은 그대로다. 그사이 화면이 바꾼 주소도 이 자리로 옮긴다.
    this.deps.history.replaceState(before.state, "", before.url);
    this.here = this.look();
    if (index >= before.index || this.step === "closing" || this.step === "released") return true;
    if (this.step === "asking" || this.deps.busy()) return true;
    // 남은 자리가 없으면 다음에는 바로 꺼지므로 지금 묻는다.
    this.set(this.step === "warned" || index === 0 ? "asking" : "warned");
    return true;
  }

  /** 다른 곳에서 뒤로 가기를 받아 처리했다. 자리만 따라 적는다. */
  follow(): void {
    this.here = this.look();
  }

  /** 계속 쓰기 */
  stay(): void {
    if (this.step !== "asking") return;
    this.set("idle");
    this.fill();
  }

  /** 나가기. 설치한 앱은 스스로 닫지 못할 수 있어, 그러면 다음 뒤로 가기에 꺼지게 비켜 둔다. */
  leave(): void {
    this.set("closing");
    this.deps.close();
    this.deps.later(() => {
      if (this.step !== "closing") return;
      const index = this.index();
      if (index > 0) this.deps.history.go(-index);
      this.set("released");
    }, CLOSE_MS);
  }

  /** 첫 화면에 있으면 위에 같은 자리를 채운다. */
  private fill(): void {
    const { history, navigation, storage, url, activated } = this.deps;
    if (!activated() || !this.atRoot()) return;
    const missing = SPARE - this.index();
    if (missing <= 0) return;
    for (let count = 0; count < missing; count += 1) history.pushState(history.state, "", url());
    this.added = new Set(navigation.entries().slice(1, SPARE + 1).map(({ key }) => key));
    try {
      storage.setItem(KEY, JSON.stringify([...this.added]));
    } catch {
      // 적지 못하면 새로 고친 뒤에 뒤로 가기를 몇 번 더 눌러야 할 뿐이다.
    }
    this.here = this.look();
  }

  /** 첫 화면 위에 이어서 더해 둔 자리의 수 */
  private depth(): number {
    const above = this.deps.navigation.entries().slice(1);
    const end = above.findIndex(({ key }) => !this.added.has(key));
    return end < 0 ? above.length : end;
  }

  private index = (): number => this.deps.navigation.currentEntry?.index ?? 0;
  private look = () => ({ index: this.index(), state: this.deps.history.state as unknown, url: this.deps.url() });

  private set(step: ExitStep): void {
    if (this.step === step) return;
    this.step = step;
    for (const listener of this.listeners) listener();
  }
}

function readKeys(storage: Pick<Storage, "getItem">): ReadonlySet<string> {
  try {
    const keys: unknown = JSON.parse(storage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(keys) ? keys.filter((key) => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}
