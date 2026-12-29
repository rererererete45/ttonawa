import { beforeEach, expect, test } from "vitest";
import { isTab } from "@/app/places";
import { ExitGate, type NavigationLike } from "./exit-gate";

interface Spot {
  key: string; page: number; state: unknown; url: string; pressed: boolean;
  scroll?: number;
}
type Listener = Parameters<NavigationLike["addEventListener"]>[1];

/**
 * 방문 기록과 Chrome의 규칙을 흉내 낸다. 누르지 않고 더한 자리는 뒤로 가기에서 건너뛴다.
 * page가 다른 자리로 가면 문서를 새로 연다. 화면이 시킨 이동은 하던 일이 끝난 뒤에 일어난다.
 */
class FakeBrowser {
  spots: Spot[] = [{ key: "k0", page: 0, state: { page: "/" }, url: "/", pressed: true }];
  at = 0;
  made = 0;
  active = false;
  busy = false;
  scrolled = 0;
  /** 앱이 꺼졌는가 */
  gone = false;
  /** 떠난 문서를 그대로 두었다가 되살리는가 */
  keeping = false;
  stored = new Map<string, string>();
  /** 새 문서로 열렸거나 Next가 받은 화면 */
  opened: string[] = [];
  /** 화면이 시킨 이동 */
  jumps: number[] = [];
  private pages = new Map<number, { gate: ExitGate; listeners: Listener[] }>();
  private jobs: (() => void)[] = [];
  private timers: (() => void)[] = [];

  readonly history;

  constructor(url = "/") {
    const current = () => this.spot;
    this.spot.url = url;
    this.spot.state = { page: url };
    this.history = {
      get state() { return current().state; },
      pushState: (state: unknown, _title: string, to?: string | URL | null) => {
        this.add({ page: this.spot.page, state, url: String(to) });
        this.tell("push");
      },
      replaceState: (state: unknown, _title: string, to?: string | URL | null) => {
        this.spots[this.at] = { ...this.spot, state, url: String(to) };
        this.tell("replace");
      },
      go: (delta = 0) => {
        this.jumps.push(delta);
        this.jobs.push(() => this.move(this.at + delta));
      },
    };
    this.start(false);
  }

  get spot() { return this.spots[this.at]; }
  get gate() { return this.pages.get(this.spot.page)!.gate; }
  get warned() { return this.gate.snapshot(); }

  reload() {
    this.start(true);
    this.run();
  }
  /** 링크나 주소로 같은 창에 새로 들어온다. */
  enter(url: string) {
    this.made += 1;
    this.spots = [{ key: `k${this.made}`, page: this.made, state: { page: url }, url, pressed: true }];
    this.at = 0;
    this.gone = false;
    this.start(false);
    this.run();
  }
  back() {
    this.active = false;
    let to = this.at - 1;
    while (to >= 0 && !this.spots[to].pressed) to -= 1;
    if (to < 0) this.gone = true;
    else this.move(to);
    this.run();
  }
  forward() {
    this.move(this.at + 1);
    this.run();
  }
  tap() {
    this.active = true;
    this.gate.touch();
    this.gate.press();
    this.settle();
  }
  /** 화면을 밀기만 하면 누른 것으로 치지 않는다. meanwhile은 안내를 거두러 올라가는 사이에 하는 일이다. */
  scroll(meanwhile?: () => void) {
    this.active = false;
    this.scrolled += 100;
    this.gate.touch();
    this.settle(meanwhile);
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
    this.run();
  }

  private add(spot: Pick<Spot, "page" | "state" | "url">) {
    this.made += 1;
    this.spot.scroll = this.scrolled;
    this.spots = [...this.spots.slice(0, this.at + 1), { ...spot, key: `k${this.made}`, pressed: this.active }];
    this.at += 1;
  }
  private tell(navigationType: string) {
    this.pages.get(this.spot.page)!.listeners.forEach((each) => each({ navigationType }));
  }
  private run() {
    for (let job; (job = this.jobs.shift()); ) job();
  }
  private settle(meanwhile?: () => void) {
    this.run();
    this.timers.splice(0).forEach((each) => each());
    meanwhile?.();
    this.run();
  }
  private move(index: number) {
    if (!this.spots[index]) return;
    const from = this.spot.page;
    this.spot.scroll = this.scrolled;
    // 브라우저는 옮기기 전에 묻고, 아니라고 하면 그 자리에서 보던 스크롤로 되돌린다 (lib/back-gate.ts의 navigate).
    const stays = this.gate.stays(index);
    this.at = index;
    if (this.spot.page === from) {
      this.tell("traverse");
      if (!this.gate.back()) this.opened.push(this.spot.url);
      if (!stays) this.scrolled = this.spot.scroll ?? 0;
      return;
    }
    this.opened.push(this.spot.url);
    if (this.keeping && this.pages.has(this.spot.page)) this.gate.arrive(true);
    else this.start(true);
  }
  private start(again: boolean) {
    const listeners: Listener[] = [];
    const list = () => this.spots.map(({ key, page }, index) => ({ key, index, sameDocument: page === this.spot.page }));
    const at = () => this.at;
    const navigation: NavigationLike = {
      get currentEntry() { return list()[at()]; },
      entries: list,
      addEventListener: (_type, listener) => void listeners.push(listener),
    };
    const gate = new ExitGate({
      navigation, history: this.history, url: () => this.spot.url, isMenu: isTab,
      storage: { getItem: (key) => this.stored.get(key) ?? null, setItem: (key, value) => void this.stored.set(key, value) },
      activated: () => this.active, busy: () => this.busy,
      open: (url) => void this.jobs.push(() => {
        this.made += 1;
        this.spots[this.at] = { ...this.spot, page: this.made, state: { page: url }, url };
        this.opened.push(url);
        this.start(false);
      }),
      later: (run) => void this.timers.push(run),
    }, again);
    this.pages.set(this.spot.page, { gate, listeners });
  }
}

let app: FakeBrowser;
beforeEach(() => {
  app = new FakeBrowser();
});

/** 첫 번째에 화면은 그대로 두고 알리는지 */
function expectNote(url: string) {
  expect([app.warned, app.spot.url]).toEqual([false, url]);
  app.back();
  expect([app.warned, app.at, app.spot.url, app.gone]).toEqual([true, 0, url, false]);
}
/** 첫 번째에 알리고 두 번째에 꺼지는지 */
function expectExit(url: string) {
  expectNote(url);
  app.back();
  expect(app.gone).toBe(true);
}

test("메뉴 화면에서 첫 번째는 알리고 두 번째는 꺼진다. 화면은 그대로다", () => {
  app.tap();
  expectExit("/");
  expect(app.opened).toEqual([]);
});

test("누르기 전에는 방문 기록을 더하지 않고, 여러 번 눌러도 하나만 더한다", () => {
  app.scroll();
  expect(app.spots).toHaveLength(1);
  for (let count = 0; count < 5; count += 1) app.tap();
  expect(app.spots.map(({ url, state }) => [url, state])).toEqual([["/", { page: "/" }], ["/", { page: "/" }]]);
});

test("메뉴를 여러 번 옮겨도 지나온 메뉴로 돌아가지 않고 두 번째에 꺼진다", () => {
  for (const url of ["/quiz", "/quiz/practice", "/words", "/stats", "/", "/words", "/stats"]) app.link(url);
  const { at } = app;
  expectNote("/stats");
  // 한 칸씩 내려가면 바로 이어 누른 두 번째에 꺼지지 않는다.
  expect(app.jumps).toEqual([1 - at]);
  // 맨 아래 자리에도 지금 화면이 적혀 있어 새로 고쳐도 이 화면이다.
  expect([app.spot.state, app.opened]).toEqual([{ page: "/stats" }, []]);
  app.back();
  expect(app.gone).toBe(true);
});

test("같은 메뉴를 다시 눌러도 같다", () => {
  for (const url of ["/words", "/words", "/quiz", "/quiz", "/quiz"]) app.link(url);
  expectExit("/quiz");
});

test.each(["/quiz/practice", "/stats", "/quiz"])("오늘 화면의 버튼으로 %s에 들어가도 같다", (url) => {
  app.link(url);
  expectExit(url);
});

test("메뉴가 아닌 화면은 들어온 화면으로 한 단계 돌아가고, 거기서 처음부터 센다", () => {
  for (const [menu, inner] of [["/words", "/words/A-01-001"], ["/words", "/words/new"], ["/", "/settings"], ["/stats", "/words/A-01-002"]]) {
    app = new FakeBrowser();
    for (const url of ["/quiz", "/stats", menu, inner]) app.link(url);
    // 안에서 여러 번 눌러도 돌아가는 데 한 번이면 된다.
    app.tap();
    app.tap();
    app.back();
    expect(app.opened).toEqual([menu]);
    expectExit(menu);
  }
});

test("앱을 메뉴가 아닌 화면으로 열었으면 거기서도 같고, 새로 고쳐도 같다", () => {
  app = new FakeBrowser("/words/new");
  app.tap();
  app.history.replaceState({ page: "/words/new" }, "", "/words/D-00-001");
  app.reload();
  expectNote("/words/D-00-001");
  expect(app.spot.state).toEqual({ page: "/words/new" });
  app.back();
  expect(app.gone).toBe(true);
});

test("안내가 나온 뒤 화면을 만지면 안내를 거두고 처음부터 센다. 밀기만 해도 같다", () => {
  for (const url of ["/quiz", "/stats", "/words"]) app.link(url);
  for (const touch of [() => app.scroll(), () => app.tap(), () => app.scroll(), () => app.scroll()]) {
    expectNote("/words");
    touch();
    expect([app.warned, app.at, app.spot.url]).toEqual([false, 1, "/words"]);
  }
  expect(app.opened).toEqual([]);
  expectExit("/words");
});

test("알리거나 안내를 거둘 때 스크롤은 그대로이고, 돌아온 화면은 보던 자리로 간다", () => {
  app.link("/words");
  app.link("/stats");
  app.scroll();
  app.scroll();
  expectNote("/stats");
  expect(app.scrolled).toBe(200);
  app.scroll();
  expect([app.warned, app.scrolled]).toEqual([false, 300]);
  app.link("/words/A-01-001");
  app.scrolled = 0;
  app.back();
  expect([app.opened, app.scrolled]).toEqual([["/stats"], 300]);
});

test("안내가 나온 뒤 메뉴를 누르면 그 화면에서 처음부터 센다", () => {
  app.link("/words");
  expectNote("/words");
  app.link("/stats");
  expectExit("/stats");
});

test("안내를 거두는 사이에 메뉴를 눌러도 그 화면에서 처음부터 센다", () => {
  app.link("/words");
  expectNote("/words");
  app.scroll(() => app.link("/stats"));
  expectExit("/stats");
});

test("안내가 나온 뒤 새로 고쳐도 다음에 꺼지므로 안내가 남는다", () => {
  app.link("/words");
  expectNote("/words");
  app.reload();
  expect([app.warned, app.at, app.spot.url]).toEqual([true, 0, "/words"]);
  app.scroll();
  expect(app.warned).toBe(false);
  expectExit("/words");
});

test("앱을 나갔다가 같은 창에 새로 들어오면 그 화면에서 처음부터 센다", () => {
  app.link("/words");
  expectExit("/words");
  app.enter("/words");
  expect(app.warned).toBe(false);
  app.enter("/");
  expect([app.spot.url, app.opened]).toEqual(["/", []]);
  app.tap();
  expectExit("/");
});

test("문제를 풀거나 단어를 적다가 나가기로 하면, 메뉴 화면은 그대로 두고 다른 화면은 들어온 화면으로 간다", () => {
  app.link("/quiz/practice");
  // 확인 창이 먼저 받아 되돌려 놓는다. 이 문은 자리만 따라간다.
  expect(app.gate.stays(app.at - 1)).toBe(true);
  app.gate.follow();
  app.link("/words");
  app.link("/words/new");
  expect(app.gate.stays(app.at - 1)).toBe(false);
  app = new FakeBrowser("/words/new");
  app.tap();
  expect(app.gate.stays(app.at - 1)).toBe(true);
});

test("다른 창이 떠 있으면 세지 않고 있던 자리로 되돌린다", () => {
  app.link("/words");
  const { at, spots: { length } } = app;
  app.busy = true;
  app.back();
  expect([app.warned, app.at, app.spot.url, app.opened]).toEqual([false, at, "/words", []]);
  app.tap();
  expect(app.spots).toHaveLength(length);
  app.busy = false;
  expectExit("/words");
});

test("새로 고쳐도, 새 버전을 받기 전에 쌓인 방문 기록이 있어도 두 번째에 꺼진다", () => {
  for (const url of ["/quiz", "/words", "/stats", "/words"]) app.link(url);
  app.reload();
  // 새로 고친 뒤 메뉴가 아닌 화면에서도 한 단계만 간다.
  app.link("/words/A-01-001");
  app.reload();
  app.back();
  expect(app.opened).toEqual(["/words"]);
  expectExit("/words");

  // 예전 버전이 적어 둔 것에는 warned가 없다.
  app = new FakeBrowser();
  for (const url of ["/", "/", "/", "/quiz", "/words", "/stats"]) app.link(url);
  app.stored.set("ttonawa.exit.last", JSON.stringify({ index: app.at, url: "/stats", step: "warned", sent: false }));
  app.reload();
  expectExit("/stats");
});

test("앞으로 가기는 세지 않고 Next에 맡긴다", () => {
  app.link("/settings");
  app.back();
  app.forward();
  expect([app.opened, app.warned]).toEqual([["/", "/settings"], false]);
});

test.each([false, true])("끊긴 채 옮겨 화면마다 다른 문서여도, 보던 메뉴를 맨 아래에서 다시 열고 알린다 (되살리는 브라우저 %s)", (keeping) => {
  app.keeping = keeping;
  for (const url of ["/words", "/stats", "/quiz"]) app.load(url);
  // 한 번도 누르지 않은 문서라 바로 아래 자리도 다른 문서다.
  expectNote("/quiz");
  // 위의 자리는 다른 문서라 밀기만 해서는 올라갈 수 없다. 다음에 꺼지므로 안내를 둔다.
  app.scroll();
  expect(app.warned).toBe(true);
  app.tap();
  expectNote("/quiz");
  app.tap();
  app.load("/words");
  app.tap();
  expectExit("/words");
});

test.each([false, true])("다른 문서에서 연 상세 화면은 목록으로 돌아가고 처음부터 센다 (되살리는 브라우저 %s)", (keeping) => {
  app.keeping = keeping;
  app.load("/words");
  app.load("/words/A-01-001");
  app.back();
  expect(app.opened).toEqual(["/words"]);
  expectExit("/words");
});

test("저장소를 쓸 수 없어도 센다", () => {
  app.stored.set = () => { throw new Error("막힘"); };
  app.link("/words");
  expectExit("/words");
});
