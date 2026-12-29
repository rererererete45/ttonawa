// 휴대폰에서 앱이 바로 꺼지거나 지나온 메뉴로 돌아가지 않고, 나갈지 묻는다 (명세서 10.1).
//
// 메뉴 화면에서는 뒤로 가기를 모두 "나가려고 눌렀다"로 본다. 방문 기록에서는 한 칸 내려오지만, 내려온
// 자리를 지금 화면으로 바꿔 적고 화면은 그대로 둔다. 그래서 메뉴를 몇 번 옮겨 다녔든 같다.
//
// 브라우저는 앱이 꺼지는 뒤로 가기를 알려 주지 않는다. 내려갈 자리가 모자라면 같은 화면의 자리를 더해 둔다.
// Chrome은 사용자가 누르지 않았는데 더한 자리를 건너뛰고, 그때는 같은 문서의 다른 자리까지 함께 건너뛴다.
// 그래서 눌린 바로 그때에만 더한다.

/**
 * 아래에 있어야 하는 자리의 수. 한 번 묻는 데 두 자리를 쓴다. 창을 뒤로 가기로 닫거나 화면을 밀기만 하면
 * 다시 채우지 못하므로 세 번 물을 만큼 둔다.
 */
export const SPARE = 6;
/** 창이 닫히지 않은 것으로 보기까지 기다리는 시간 */
export const CLOSE_MS = 400;
const ADDED_KEY = "ttonawa.exit";
const LAST_KEY = "ttonawa.exit.last";

/**
 * idle: 평소, warned: 한 번 눌렀다, asking: 나갈지 묻는 창, closing: 나가기를 골라 닫는 중,
 * released: 스스로 닫지 못해 다음 뒤로 가기를 막지 않는다.
 */
export type ExitStep = "idle" | "warned" | "asking" | "closing" | "released";

interface Entry {
  key: string;
  index: number;
  /** 거짓이면 그 자리로 갈 때 문서를 새로 연다. 끊긴 채 메뉴를 옮기면 화면마다 다른 문서다. */
  sameDocument: boolean;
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
  /** 아래쪽 탭으로 여는 화면인가 */
  isMenu: (url: string) => boolean;
  /** 이 창에서만 쓰는 저장소. 문서를 새로 열어도 남는다. */
  storage: Pick<Storage, "getItem" | "setItem">;
  /** 방금 사용자가 화면을 눌렀는가 */
  activated: () => boolean;
  /** 지금은 묻지 않을 때인가. 로그인 화면이거나 다른 창이 떠 있다. */
  busy: () => boolean;
  close: () => void;
  /** 지금 자리에서 이 주소를 연다. 방문 기록은 늘지 않는다. */
  open: (url: string) => void;
  later: (run: () => void, ms: number) => void;
}

/** 마지막으로 본 자리. 문서가 바뀌는 뒤로 가기는 떠난 문서가 알 수 없어, 새 문서가 이것을 보고 안다. */
interface Last {
  index: number;
  url: string;
  step: ExitStep;
  /** 이 화면을 다시 열라고 보낸 것인가 */
  sent: boolean;
}

/** 한 번 더 눌렀을 때. 남은 자리가 없으면 다음에는 바로 꺼지므로 지금 묻는다. */
const pressed = (step: ExitStep, index: number): ExitStep =>
  step === "released" ? "released" : step === "idle" && index > 0 ? "warned" : "asking";

const pathOf = (url: string): string => url.split(/[?#]/)[0];

export class ExitGate {
  private step: ExitStep = "idle";
  private readonly listeners = new Set<() => void>();
  /** 메뉴가 아닌 첫 화면 위에 우리가 더한 자리. 새로 고쳐도 알아보게 적어 둔다. */
  private added: ReadonlySet<string>;
  /** 마지막으로 본 자리와 그 화면 */
  private here: { index: number; state: unknown; url: string };
  /** 다른 화면을 여는 중이라 이 문서는 곧 사라진다. */
  private left = false;

  /** byBack은 뒤로 가기로 이 문서가 열렸는가 */
  constructor(private readonly deps: ExitDeps, byBack: boolean) {
    this.added = readAdded(deps.storage);
    this.here = this.look();
    this.arrive(byBack);
    // 화면이 주소를 바꾸면 따라 적는다. 뒤로 가기로 바뀐 것은 back()이 앞의 자리와 견준 뒤에 적는다.
    deps.navigation.addEventListener("currententrychange", () => {
      if (this.index() < this.here.index) return;
      const moved = pathOf(this.here.url) !== pathOf(this.deps.url());
      this.follow();
      if (moved && (this.step === "warned" || this.step === "released")) this.set("idle");
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  readonly snapshot = (): ExitStep => this.step;

  /**
   * 뒤로 가기로 문서가 열렸거나 되살아났다. 메뉴 화면에서 눌렀는데 아래 자리가 다른 문서라 여기로 온 것이면,
   * 누른 것으로 세고 있던 화면을 다시 연다.
   */
  arrive(byBack: boolean): void {
    const last = readLast(this.deps.storage);
    this.left = false;
    this.here = this.look();
    const { index, url } = this.here;
    let step: ExitStep = "idle";
    if (last?.sent && last.index === index && last.url === url) step = last.step;
    else if (last && byBack && index < last.index && (last.step === "released" || this.deps.isMenu(last.url))) {
      step = pressed(last.step, index);
      if (last.url !== url) {
        this.save({ index, url: last.url, step, sent: true });
        this.left = true;
        return this.deps.open(last.url);
      }
    }
    this.set(step);
    this.follow();
  }

  /** 지금 화면에서 이 자리로 내려가도 화면을 그대로 두는가. 메뉴 화면이거나 앱에 돌아갈 화면이 없다. */
  holds(index: number): boolean {
    return this.deps.isMenu(this.here.url) || (this.atRoot(this.here.index) && this.atRoot(index));
  }

  /** 사용자가 화면을 만졌다. 세던 것을 처음으로 돌린다. released는 자리를 다시 채울 때까지 그대로다. */
  touch(): void {
    if (this.step === "warned") this.set("idle");
  }

  /** 뒤로 가기로 자리가 바뀌었다. 여기서 받았으면 참이고, 거짓이면 Next가 그 화면을 연다. */
  back(): boolean {
    const [before, index] = [this.here, this.index()];
    if (index >= before.index || !this.holds(index)) {
      this.follow();
      this.set("idle");
      return false;
    }
    // 자리만 내려왔고 화면은 그대로다. 있던 화면을 이 자리에 옮겨 적는다.
    this.deps.history.replaceState(before.state, "", before.url);
    this.follow();
    const counting = this.step === "idle" || this.step === "warned";
    if (counting && !this.deps.busy()) this.set(pressed(this.step, index));
    return true;
  }

  /** 자리나 화면이 바뀐 것을 따라 적는다. */
  follow(): void {
    this.here = this.look();
    this.save({ index: this.here.index, url: this.here.url, step: this.step, sent: false });
  }

  /** 계속 쓰기 */
  stay(): void {
    if (this.step !== "asking") return;
    this.set("idle");
    this.pad();
  }

  /** 나가기. 설치한 앱은 스스로 닫지 못할 수 있어, 그러면 맨 아래 자리로 가서 다음 뒤로 가기에 꺼지게 한다. */
  leave(): void {
    this.set("closing");
    this.deps.close();
    this.deps.later(() => {
      if (this.step !== "closing") return;
      this.set("released");
      const index = this.index();
      if (index > 0) this.deps.history.go(-index);
    }, CLOSE_MS);
  }

  /** 화면이 눌렸다. 내려갈 자리가 모자라면 채운다. */
  fill(): void {
    if (!this.deps.busy()) this.pad();
  }

  /**
   * 같은 화면의 자리를 더한다. 메뉴가 아닌 화면은 한 칸 내려가면 들어온 화면이어야 하므로,
   * 앱에 돌아갈 화면이 없을 때만 더한다.
   */
  private pad(): void {
    const { history, navigation, storage, url, isMenu, activated } = this.deps;
    const menu = isMenu(url());
    if (!activated() || (!menu && !this.atRoot())) return;
    const missing = SPARE - this.below();
    if (missing <= 0) return;
    for (let count = 0; count < missing; count += 1) history.pushState(history.state, "", url());
    if (!menu) {
      this.added = new Set(navigation.entries().slice(1).map(({ key }) => key));
      write(storage, ADDED_KEY, [...this.added]);
    }
    this.follow();
    if (this.step === "released") this.set("idle");
  }

  /** 바로 아래에 이어진 같은 문서의 자리. 다른 문서로 내려가면 이 문서가 뒤로 가기를 받지 못한다. */
  private below(): number {
    const under = this.deps.navigation.entries().slice(0, this.index()).reverse();
    const end = under.findIndex(({ sameDocument }) => !sameDocument);
    return end < 0 ? under.length : end;
  }

  /** 메뉴가 아닌 화면에서, 이 자리 아래에 앱의 다른 화면이 없는가 */
  private atRoot(index = this.index()): boolean {
    const above = this.deps.navigation.entries().slice(1);
    const end = above.findIndex(({ key }) => !this.added.has(key));
    return index <= (end < 0 ? above.length : end);
  }

  private index = (): number => this.deps.navigation.currentEntry?.index ?? 0;
  private look = () => ({ index: this.index(), state: this.deps.history.state as unknown, url: this.deps.url() });

  private save(last: Last): void {
    if (!this.left) write(this.deps.storage, LAST_KEY, last);
  }

  private set(step: ExitStep): void {
    if (this.step === step) return;
    this.step = step;
    this.save({ index: this.here.index, url: this.here.url, step, sent: false });
    for (const listener of this.listeners) listener();
  }
}

/** 적지 못하면 새로 고치거나 문서가 바뀐 뒤에 처음부터 셀 뿐이다. */
function write(storage: ExitDeps["storage"], key: string, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {}
}

function read(storage: ExitDeps["storage"], key: string): unknown {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function readAdded(storage: ExitDeps["storage"]): ReadonlySet<string> {
  const keys = read(storage, ADDED_KEY);
  return new Set(Array.isArray(keys) ? keys.filter((key) => typeof key === "string") : []);
}

/** 우리가 적은 것만 있는 저장소라 모양만 본다. */
function readLast(storage: ExitDeps["storage"]): Last | null {
  const last = read(storage, LAST_KEY) as Last | null;
  return typeof last?.index === "number" && typeof last.url === "string" ? last : null;
}
