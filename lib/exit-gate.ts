// 휴대폰의 메뉴 화면에서 뒤로 가면 지나온 메뉴로 돌아가지 않고, 한 번 더 누르면 나간다고 알린다 (명세서 10.1).
//
// 두 번째에 앱을 끄는 것은 브라우저다. 그러려면 방문 기록의 맨 아래에 있어야 한다. 그래서 첫 번째를 받으면
// 맨 아래로 내려가 거기에 지금 화면을 옮겨 적고, 그때 안내를 보인다. 안내가 보이는 동안에는 늘 맨 아래다.
//
// 브라우저는 앱이 꺼지는 뒤로 가기를 알려 주지 않는다. 첫 번째를 받으려면 아래에 자리가 하나 있어야 하고,
// 없으면 같은 화면의 자리를 더한다. Chrome은 사용자가 누르지 않았는데 더한 자리를 건너뛰므로 눌린 때에만 더한다.

/** 화면을 만진 것이 누른 것인지 민 것인지 알 때까지 기다리는 시간. 누른 것이면 곧 click이 온다. */
export const TAP_MS = 100;
const ADDED_KEY = "ttonawa.exit";
const LAST_KEY = "ttonawa.exit.last";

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
  addEventListener: (
    type: "currententrychange",
    listener: (event: { navigationType: string | null }) => void,
  ) => void;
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
  /** 지금은 세지 않을 때인가. 로그인 화면이거나 창이 떠 있다. */
  busy: () => boolean;
  /** 지금 자리에서 이 주소를 연다. 방문 기록은 늘지 않는다. */
  open: (url: string) => void;
  later: (run: () => void, ms: number) => void;
}

/** 마지막으로 본 자리. 문서가 바뀌는 뒤로 가기는 떠난 문서가 알 수 없어, 새 문서가 이것을 보고 안다. */
interface Last {
  index: number;
  url: string;
  /** 맨 아래로 내려가는 중이거나 안내를 보이고 있는가 */
  warned: boolean;
  /** 이 화면을 다시 열라고 보낸 것인가 */
  sent: boolean;
}

export class ExitGate {
  private warned = false;
  private readonly listeners = new Set<() => void>();
  /** 메뉴가 아닌 첫 화면 위에 우리가 더한 자리. 새로 고쳐도 알아보게 적어 둔다. */
  private added: ReadonlySet<string>;
  /** 마지막으로 본 자리와 그 화면 */
  private here: { index: number; state: unknown; url: string };
  /** 안내를 거두려고 위로 올라가는 중 */
  private rising = false;
  /** 맨 아래에서 열 화면. 있으면 이 문서는 내려가는 길에 잠깐 열린 것이다. */
  private passing: string | null = null;

  /** again은 새로 온 것이 아니라 뒤로 가기나 새로 고침으로 이 문서가 열렸는가 */
  constructor(private readonly deps: ExitDeps, again: boolean) {
    this.added = readAdded(deps.storage);
    this.here = this.look();
    this.arrive(again);
    deps.navigation.addEventListener("currententrychange", ({ navigationType }) => {
      // 있던 자리로 옮긴 것은 back()이 앞의 자리와 견준 뒤에 적는다.
      if (navigationType === "traverse") return;
      this.rising = false;
      this.follow();
      if (this.here.index > 0) this.set(false);
    });
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  /** 다음 뒤로 가기에 앱이 꺼지는 것을 알려야 하는가 */
  readonly snapshot = (): boolean => this.warned;

  /**
   * 문서가 열렸거나 되살아났다. 메뉴 화면에서 뒤로 눌렀는데 아래 자리가 다른 문서라 여기로 온 것이면,
   * 맨 아래까지 내려가 있던 화면을 다시 연다.
   */
  arrive(again: boolean): void {
    const last = readLast(this.deps.storage);
    this.rising = false;
    this.passing = null;
    this.here = this.look();
    const { index, url } = this.here;
    if (last) {
      const shown = url === last.url;
      const down = last.warned ? index <= last.index : index < last.index && this.deps.isMenu(last.url);
      if ((again && down) || (last.sent && shown && index === last.index)) return this.sink(last.url, shown);
    }
    this.follow();
    this.set(false);
  }

  /** 이 자리로 옮겨도 화면을 그대로 두는가. 메뉴 화면이거나 앱에 돌아갈 화면이 없을 때의 뒤로 가기와, 우리가 옮기는 것이다. */
  stays(index: number): boolean {
    if (this.passing !== null || this.rising) return true;
    if (index >= this.here.index) return false;
    return this.deps.isMenu(this.here.url) || (this.atRoot(this.here.index) && this.atRoot(index));
  }

  /** 있던 자리로 옮겨졌다. 여기서 받았으면 참이고, 거짓이면 Next가 그 화면을 연다. */
  back(): boolean {
    if (this.passing !== null) {
      this.sink(this.passing, false);
      return true;
    }
    const { here: before, rising } = this;
    if (!this.stays(this.index())) {
      this.follow();
      this.set(false);
      return false;
    }
    this.rising = false;
    // 자리만 바뀌었고 화면은 그대로다. 있던 화면을 이 자리에 옮겨 적는다.
    this.deps.history.replaceState(before.state, "", before.url);
    if (rising) this.set(false);
    else if (this.deps.busy()) this.rise();
    else this.sink(before.url, true);
    return true;
  }

  /** 자리나 화면이 바뀐 것을 따라 적는다. */
  follow(): void {
    this.here = this.look();
    if (this.passing === null) this.save(this.here.url, this.warned);
  }

  /** 화면을 만졌다. 누른 것이면 press()가 안내를 거둔다. 밀기만 했으면 자리를 더할 수 없어 있던 자리로 올라간다. */
  touch(): void {
    if (!this.warned) return;
    this.deps.later(() => {
      if (this.warned && !this.rising && this.deps.navigation.entries()[1]?.sameDocument) this.rise();
    }, TAP_MS);
  }

  /**
   * 화면을 눌렀다. 바로 아래에 같은 문서의 자리가 없으면 같은 화면의 자리를 더한다. 안내도 이때 거둔다.
   * 메뉴가 아닌 화면은 한 칸 내려가면 들어온 화면이어야 하므로, 앱에 돌아갈 화면이 없을 때만 더한다.
   */
  press(): void {
    const { history, navigation, storage, url, isMenu, activated, busy } = this.deps;
    const menu = isMenu(url());
    if (!activated() || busy() || (!menu && !this.atRoot())) return;
    if (navigation.entries()[this.index() - 1]?.sameDocument) return;
    history.pushState(history.state, "", url());
    if (menu) return;
    this.added = new Set(navigation.entries().slice(1).map(({ key }) => key));
    write(storage, ADDED_KEY, [...this.added]);
  }

  /** 맨 아래로 내려가 이 화면을 보이고 알린다. shown은 이 문서가 그 화면을 보이고 있는가 */
  private sink(url: string, shown: boolean): void {
    const index = this.index();
    this.passing = shown ? null : url;
    this.save(url, true, index === 0 && !shown);
    if (index > 0) return this.deps.history.go(-index);
    if (!shown) return this.deps.open(url);
    this.here = this.look();
    this.set(true);
  }

  private rise(): void {
    this.rising = true;
    this.deps.history.go(1);
  }

  /** 메뉴가 아닌 화면에서, 이 자리 아래에 앱의 다른 화면이 없는가 */
  private atRoot(index = this.index()): boolean {
    const above = this.deps.navigation.entries().slice(1);
    const end = above.findIndex(({ key }) => !this.added.has(key));
    return index <= (end < 0 ? above.length : end);
  }

  private index = (): number => this.deps.navigation.currentEntry?.index ?? 0;
  private look = () => ({ index: this.index(), state: this.deps.history.state as unknown, url: this.deps.url() });

  private save(url: string, warned: boolean, sent = false): void {
    write(this.deps.storage, LAST_KEY, { index: this.index(), url, warned, sent } satisfies Last);
  }

  private set(warned: boolean): void {
    if (this.warned === warned) return;
    this.warned = warned;
    this.save(this.here.url, warned);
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
