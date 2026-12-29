import { beforeEach, expect, test } from "vitest";
import { isTab } from "@/app/places";
import { ExitGate, SPARE, type NavigationLike } from "./exit-gate";

interface Spot { key: string; page: number; state: unknown; url: string; pressed: boolean }

/**
 * 방문 기록과 Chrome의 규칙을 흉내 낸다. 누르지 않고 더한 자리는 뒤로 가기에서 건너뛴다.
 * page가 다른 자리로 가면 문서를 새로 연다.
 */
class FakeBrowser {
  spots: Spot[] = [{ key: "k0", page: 0, state: { page: "/" }, url: "/", pressed: true }];
  at = 0;
  made = 0;
  active = false;
  busy = false;
  closed = 0;
  /** 앱이 꺼졌는가 */
  gone = false;
  /** 떠난 문서를 그대로 두었다가 되살리는가 */
  keeping = false;
  stored = new Map<string, string>();
  timers: (() => void)[] = [];
  /** Next가 받았거나 새 문서로 열린 화면 */
  opened: string[] = [];
  private pages = new Map<number, { gate: ExitGate; changed: (() => void)[] }>();
  private waiting: string | null = null;

  readonly history;

  constructor(url = "/") {
    const current = () => this.spot;
    this.spot.url = url;
    this.spot.state = { page: url };
    this.history = {
      get state() { return current().state; },
      pushState: (state: unknown, _title: string, to?: string | URL | null) => {
        this.add({ page: this.spot.page, state, url: String(to) });
        this.tell();
      },
      replaceState: (state: unknown, _title: string, to?: string | URL | null) => {
        this.spots[this.at] = { ...this.spot, state, url: String(to) };
        this.tell();
      },
      go: (delta = 0) => this.move(this.at + delta),
    };
    this.start(false);
  }

  get spot() { return this.spots[this.at]; }
  get gate() { return this.pages.get(this.spot.page)!.gate; }
  get step() { return this.gate.snapshot(); }

  /** 새로 고친다. */
  reload() {
    this.start(false);
  }
  /** 앱을 업데이트하기 전에 쌓인 것처럼, 우리가 적어 둔 것이 없다. */
  forget() {
    this.stored.clear();
    this.reload();
  }
  back() {
    this.active = false;
    let to = this.at - 1;
    while (to >= 0 && !this.spots[to].pressed) to -= 1;
    this.move(to);
  }
  tap() {
    this.active = true;
    this.gate.touch();
    this.gate.fill();
  }
  /** 화면을 밀기만 하면 누른 것으로 치지 않는다. */
  scroll() {
    this.active = false;
    this.gate.touch();
  }
  /** 앱 안의 링크. 문서는 그대로다. */
  link(url: string) {
    this.tap();
    if (url === this.spot.url) this.history.replaceState({ page: url }, "", url);
    else this.history.pushState({ page: url }, "", url);
  }
  /** 끊긴 채 링크를 누른 것처럼 문서를 새로 연다. */
  load(url: string) {
    this.tap();
    this.add({ page: this.made + 1, state: { page: url }, url });
    this.active = false;
    this.start(false);
  }

  private add(spot: Pick<Spot, "page" | "state" | "url">) {
    this.made += 1;
    this.spots = [...this.spots.slice(0, this.at + 1), { ...spot, key: `k${this.made}`, pressed: this.active }];
    this.at += 1;
  }
  private tell() {
    this.pages.get(this.spot.page)!.changed.forEach((each) => each());
  }
  private move(index: number) {
    if (index < 0) return void (this.gone = true);
    const from = this.spot.page;
    this.at = index;
    if (this.spot.page === from) {
      this.tell();
      if (!this.gate.back()) this.opened.push(this.spot.url);
      return;
    }
    this.opened.push(this.spot.url);
    if (!this.keeping || !this.pages.has(this.spot.page)) return this.start(true);
    this.gate.arrive(true);
    this.follow();
  }
  private start(byBack: boolean) {
    const changed: (() => void)[] = [];
    const list = () => this.spots.map(({ key, page }, index) => ({ key, index, sameDocument: page === this.spot.page }));
    const at = () => this.at;
    const navigation: NavigationLike = {
      get currentEntry() { return list()[at()]; },
      entries: list,
      addEventListener: (_type, listener) => void changed.push(listener),
    };
    const gate = new ExitGate({
      navigation, history: this.history, url: () => this.spot.url, isMenu: isTab,
      storage: { getItem: (key) => this.stored.get(key) ?? null, setItem: (key, value) => void this.stored.set(key, value) },
      activated: () => this.active, busy: () => this.busy, close: () => void (this.closed += 1),
      open: (url) => void (this.waiting = url), later: (run) => void this.timers.push(run),
    }, byBack);
    this.pages.set(this.spot.page, { gate, changed });
    this.follow();
  }
  /** 문이 다시 열라고 한 화면을 연다. */
  private follow() {
    const url = this.waiting;
    if (url === null) return;
    this.waiting = null;
    this.made += 1;
    this.spots[this.at] = { ...this.spot, page: this.made, state: { page: url }, url };
    this.opened.push(url);
    this.start(false);
  }
}

let app: FakeBrowser;
beforeEach(() => {
  app = new FakeBrowser();
});

/** 지금 화면에서 첫 번째는 알리고 두 번째는 묻는지. 화면은 그대로여야 한다. */
function expectAsks(url: string) {
  const before = app.opened.length;
  expect([app.step, app.spot.url]).toEqual(["idle", url]);
  app.back();
  expect([app.step, app.spot.url]).toEqual(["warned", url]);
  app.back();
  expect([app.step, app.spot.url, app.gone]).toEqual(["asking", url, false]);
  expect(app.opened).toHaveLength(before);
}

test("메뉴 화면에서 첫 번째는 알리고 두 번째는 묻는다. 화면은 그대로다", () => {
  app.tap();
  expectAsks("/");
});

test("누르기 전에는 방문 기록을 더하지 않고, 여러 번 눌러도 한 번만 채운다", () => {
  app.scroll();
  expect(app.spots).toHaveLength(1);
  for (let count = 0; count < 5; count += 1) app.tap();
  expect(app.spots).toHaveLength(1 + SPARE);
  expect(app.spots.every(({ url, state }) => url === "/" && (state as { page: string }).page === "/")).toBe(true);
});

test("메뉴를 여러 번 옮겨도 지나온 메뉴로 돌아가지 않고 바로 센다", () => {
  for (const url of ["/quiz", "/quiz/practice", "/words", "/stats", "/", "/words", "/stats"]) app.link(url);
  expectAsks("/stats");
  // 내려온 자리에도 지금 화면이 적혀 있어 새로 고쳐도 이 화면이다.
  expect(app.spot.state).toEqual({ page: "/stats" });
});

test("같은 메뉴를 다시 눌러도 같다", () => {
  for (const url of ["/words", "/words", "/quiz", "/quiz", "/quiz"]) app.link(url);
  expectAsks("/quiz");
});

test.each(["/quiz/practice", "/stats", "/quiz"])("오늘 화면의 버튼으로 %s에 들어가도 바로 센다", (url) => {
  app.link(url);
  expectAsks(url);
});

test("메뉴가 아닌 화면은 들어온 화면으로 한 단계 돌아가고, 거기서 안내부터 시작한다", () => {
  for (const [menu, inner] of [["/words", "/words/A-01-001"], ["/words", "/words/new"], ["/", "/settings"], ["/stats", "/words/A-01-002"]]) {
    app = new FakeBrowser();
    for (const url of ["/quiz", "/stats", menu, inner]) app.link(url);
    // 안에서 여러 번 눌러도 돌아가는 데 한 번이면 된다.
    app.tap();
    app.tap();
    app.back();
    expect(app.opened).toEqual([menu]);
    expectAsks(menu);
  }
});

test("앱을 메뉴가 아닌 화면으로 열었으면 거기서도 묻고, 새로 고쳐도 같다", () => {
  app = new FakeBrowser("/words/new");
  app.tap();
  app.history.replaceState({ page: "/words/new" }, "", "/words/D-00-001");
  app.reload();
  expectAsks("/words/D-00-001");
  expect(app.spot.state).toEqual({ page: "/words/new" });
});

test("두 번 사이에 화면을 만지면 처음부터 다시 센다. 밀기만 해도 같다", () => {
  app.link("/words");
  for (const touch of [() => app.tap(), () => app.scroll()]) {
    app.back();
    expect(app.step).toBe("warned");
    touch();
    expect(app.step).toBe("idle");
  }
  expectAsks("/words");
});

test("알린 뒤에 다른 화면이 열리면 처음부터 센다", () => {
  app.link("/words");
  app.back();
  app.history.pushState({ page: "/stats" }, "", "/stats");
  expect(app.step).toBe("idle");
});

test("계속 쓰기를 누르면 자리를 다시 채우고 처음부터 센다", () => {
  app.tap();
  app.back();
  app.back();
  // 창의 단추를 누른 것은 화면을 만진 것으로 세지 않는다. 창이 닫히기 전이라 busy다.
  app.busy = true;
  app.tap();
  expect(app.step).toBe("asking");
  app.gate.stay();
  app.busy = false;
  expect(app.at).toBe(SPARE);
  expectAsks("/");
});

test("창을 뒤로 가기로 닫고 화면을 만지지 않아도 세 번까지 처음부터 묻고, 자리가 떨어지면 바로 묻는다", () => {
  app.tap();
  for (let count = 0; count < 3; count += 1) {
    expectAsks("/");
    app.gate.stay();
  }
  expect(app.at).toBe(0);
  app = new FakeBrowser();
  app.tap();
  while (app.at > 1) {
    app.back();
    app.scroll();
  }
  app.back();
  expect([app.step, app.at]).toEqual(["asking", 0]);
});

test("나가기로 닫히지 않으면 안내하고, 메뉴를 여러 번 옮겼어도 다음 뒤로 가기 한 번에 꺼진다", () => {
  for (const url of ["/words", "/words/A-01-001", "/stats", "/quiz"]) app.link(url);
  app.back();
  app.back();
  app.gate.leave();
  expect([app.closed, app.step]).toEqual([1, "closing"]);
  app.timers.forEach((run) => run());
  expect([app.step, app.at, app.spot.url, app.opened]).toEqual(["released", 0, "/quiz", []]);
  app.back();
  expect(app.gone).toBe(true);
});

test("나가지 않고 화면을 다시 누르면 안내를 거두고 처음부터 센다. 밀기만 하면 막을 수 없어 안내를 둔다", () => {
  app.link("/quiz");
  app.back();
  app.back();
  app.gate.leave();
  app.timers.forEach((run) => run());
  app.scroll();
  expect(app.step).toBe("released");
  app.tap();
  expect(app.at).toBe(SPARE);
  expectAsks("/quiz");
});

test("문제를 풀거나 단어를 적다가 나가기로 하면, 메뉴 화면은 그대로 두고 다른 화면은 들어온 화면으로 간다", () => {
  app.link("/quiz/practice");
  // 확인 창이 먼저 받아 되돌려 놓는다. 이 문은 자리만 따라간다.
  expect(app.gate.holds(app.at - 1)).toBe(true);
  app.gate.follow();
  expectAsks("/quiz/practice");
  app.gate.stay();
  app.link("/words");
  app.link("/words/new");
  expect(app.gate.holds(app.at - 1)).toBe(false);
  app = new FakeBrowser("/words/new");
  app.tap();
  expect(app.gate.holds(app.at - 1)).toBe(true);
});

test("다른 창이 떠 있으면 화면은 그대로 두고 세지도 더하지도 않는다", () => {
  app.link("/words");
  app.busy = true;
  app.back();
  expect([app.step, app.spot.url, app.opened]).toEqual(["idle", "/words", []]);
  const length = app.spots.length;
  app.tap();
  expect(app.spots).toHaveLength(length);
});

test("새로 고쳐도, 새 버전을 받기 전에 쌓인 방문 기록이 있어도 바로 센다", () => {
  for (const url of ["/quiz", "/words", "/stats", "/words"]) app.link(url);
  app.reload();
  expectAsks("/words");
  app.reload();
  expect(app.step).toBe("idle");
  // 새로 고친 뒤 메뉴가 아닌 화면에서도 한 단계만 간다.
  app.link("/words/A-01-001");
  app.reload();
  app.back();
  expect(app.opened).toEqual(["/words"]);

  // 예전 버전은 같은 화면의 자리만 적어 두었고, 메뉴는 적지 않았다.
  app = new FakeBrowser();
  for (const url of ["/quiz", "/words", "/stats"]) app.history.pushState({ page: url }, "", url);
  app.spots.forEach((spot) => (spot.pressed = true));
  app.forget();
  expectAsks("/stats");
});

test("앞으로 가기는 세지 않고 Next에 맡긴다", () => {
  app.link("/settings");
  app.back();
  app.history.go(1);
  expect([app.opened, app.step]).toEqual([["/", "/settings"], "idle"]);
});

test.each([false, true])("끊긴 채 옮겨 화면마다 다른 문서여도, 보던 메뉴를 다시 열고 센다 (되살리는 브라우저 %s)", (keeping) => {
  app.keeping = keeping;
  for (const url of ["/words", "/stats", "/quiz"]) app.load(url);
  // 한 번도 누르지 않은 문서라 아래 자리는 다른 문서다.
  app.back();
  expect([app.step, app.spot.url]).toEqual(["warned", "/quiz"]);
  app.back();
  expect([app.step, app.spot.url, app.gone]).toEqual(["asking", "/quiz", false]);
  app.active = true;
  app.gate.stay();
  expectAsks("/quiz");
  app.gate.leave();
  app.timers.forEach((run) => run());
  expect([app.step, app.at, app.spot.url]).toEqual(["released", 0, "/quiz"]);
  app.back();
  expect(app.gone).toBe(true);
});

test.each([false, true])("다른 문서에서 연 상세 화면은 목록으로 돌아가고 안내부터 시작한다 (되살리는 브라우저 %s)", (keeping) => {
  app.keeping = keeping;
  app.load("/words");
  app.load("/words/A-01-001");
  app.back();
  expect(app.opened).toEqual(["/words"]);
  expectAsks("/words");
});

test("다른 문서의 자리만 있으면 화면을 누를 때 같은 문서의 자리를 채운다", () => {
  app.load("/words");
  app.load("/stats");
  app.tap();
  const under = app.spots.slice(0, app.at).filter(({ page }) => page === app.spot.page);
  expect(under).toHaveLength(SPARE);
  expectAsks("/stats");
  expect(app.opened).toEqual([]);
});

test("저장소를 쓸 수 없어도 센다", () => {
  app.stored.set = () => { throw new Error("막힘"); };
  app.link("/words");
  expectAsks("/words");
});
