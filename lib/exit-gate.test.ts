import { beforeEach, expect, test } from "vitest";
import { ExitGate, SPARE, type NavigationLike } from "./exit-gate";

/** 방문 기록과 Chrome의 규칙을 흉내 낸다. 누르지 않고 더한 자리는 뒤로 가기에서 건너뛴다. */
class FakeBrowser {
  entries = [{ key: "k0", state: { page: "/" } as unknown, url: "/" }];
  at = 0;
  made = 0;
  active = false;
  busy = false;
  closed = 0;
  /** 앱이 꺼졌는가 */
  gone = false;
  stored = new Map<string, string>();
  changed: (() => void)[] = [];
  timers: (() => void)[] = [];
  /** Next가 받은 뒤로 가기 */
  opened: string[] = [];
  gate!: ExitGate;

  readonly navigation: NavigationLike;
  readonly history;

  constructor() {
    const list = () => this.entries.map(({ key }, index) => ({ key, index }));
    this.navigation = {
      get currentEntry() { return list()[at()]; },
      entries: list,
      addEventListener: (_type, listener) => void this.changed.push(listener),
    };
    const at = () => this.at;
    const current = () => this.entries[this.at];
    this.history = {
      get state() { return current().state; },
      pushState: (state: unknown, _title: string, url?: string | URL | null) => {
        this.entries = [...this.entries.slice(0, this.at + 1), { key: `k${(this.made += 1)}`, state, url: String(url) }];
        this.at += 1;
        this.changed.forEach((each) => each());
      },
      replaceState: (state: unknown, _title: string, url?: string | URL | null) => {
        this.entries[this.at] = { ...current(), state, url: String(url) };
        this.changed.forEach((each) => each());
      },
      go: (delta = 0) => this.move(this.at + delta),
    };
    this.open();
  }

  /** 앱을 열거나 새로 고친다. */
  open() {
    this.changed = [];
    this.gate = new ExitGate({
      navigation: this.navigation, history: this.history, url: () => this.entries[this.at].url,
      storage: { getItem: (key) => this.stored.get(key) ?? null, setItem: (key, value) => void this.stored.set(key, value) },
      activated: () => this.active, busy: () => this.busy, close: () => void (this.closed += 1),
      later: (run) => void this.timers.push(run),
    });
  }
  private move(index: number) {
    if (index < 0) return void (this.gone = true);
    this.at = index;
    this.changed.forEach((each) => each());
    if (!this.gate.back()) this.opened.push(this.entries[this.at].url);
  }
  back() {
    this.active = false;
    this.move(this.at - 1);
  }
  tap(holding = false) {
    this.active = true;
    this.gate.touch(holding);
  }
  /** 화면을 밀기만 하면 누른 것으로 치지 않는 브라우저가 있다. */
  scroll() {
    this.active = false;
    this.gate.touch();
  }
  link(url: string) {
    this.tap();
    this.history.pushState({ page: url }, "", url);
  }
  get step() { return this.gate.snapshot(); }
}

let app: FakeBrowser;
beforeEach(() => {
  app = new FakeBrowser();
});

test("돌아갈 화면이 없으면 첫 번째는 알리고 두 번째는 묻는다. 화면은 그대로다", () => {
  app.tap();
  app.back();
  expect(app.step).toBe("warned");
  app.back();
  expect([app.step, app.gone, app.opened]).toEqual(["asking", false, []]);
});

test("누르기 전에는 방문 기록을 더하지 않고, 여러 번 눌러도 한 번만 채운다", () => {
  app.gate.touch();
  expect(app.entries).toHaveLength(1);
  for (let count = 0; count < 5; count += 1) app.tap();
  expect(app.entries).toHaveLength(1 + SPARE);
  expect(app.entries.every(({ url, state }) => url === "/" && (state as { page: string }).page === "/")).toBe(true);
});

test("앱 안에 돌아갈 화면이 있으면 그 화면으로 가고, 첫 화면에 온 뒤부터 센다", () => {
  app.link("/quiz");
  app.link("/words");
  app.back();
  app.back();
  expect([app.opened, app.step]).toEqual([["/quiz", "/"], "idle"]);
  app.back();
  expect([app.opened.length, app.step]).toEqual([2, "warned"]);
});

test("두 번 사이에 화면을 만지면 처음부터 다시 센다. 밀기만 해도 같고, 자리가 떨어지면 꺼지기 전에 묻는다", () => {
  app.tap();
  app.back();
  app.tap();
  expect(app.step).toBe("idle");
  app.back();
  expect(app.step).toBe("warned");
  app.scroll();
  expect(app.step).toBe("idle");
  app.back();
  expect(app.step).toBe("warned");
  app.scroll();
  app.back();
  expect([app.step, app.gone]).toEqual(["asking", false]);
});

test("계속 쓰기를 누르면 다시 처음부터 센다", () => {
  app.tap();
  app.back();
  app.back();
  // 창의 단추를 누른 것은 화면을 만진 것으로 세지 않는다.
  app.tap();
  expect(app.step).toBe("asking");
  app.gate.stay();
  expect([app.step, app.at]).toEqual(["idle", SPARE]);
  app.back();
  expect(app.step).toBe("warned");
});

test("나가기로 닫히지 않으면 안내하고, 다음 뒤로 가기를 막지 않는다", () => {
  app.tap();
  app.back();
  app.back();
  app.tap();
  app.gate.leave();
  expect([app.closed, app.step]).toEqual([1, "closing"]);
  app.timers.forEach((run) => run());
  expect([app.step, app.at, app.opened]).toEqual(["released", 0, []]);
  app.back();
  expect(app.gone).toBe(true);
});

test("나가지 않고 화면을 다시 만지면 안내를 거두고 처음부터 센다", () => {
  app.tap();
  app.back();
  app.back();
  app.gate.leave();
  app.timers.forEach((run) => run());
  app.tap();
  expect([app.step, app.at]).toEqual(["idle", SPARE]);
  app.back();
  expect(app.step).toBe("warned");
});

test("문제를 푸는 중에는 자리를 더하지 않고, 다른 창이 떠 있으면 세지 않는다", () => {
  app.tap(true);
  expect(app.entries).toHaveLength(1);
  app.tap();
  app.busy = true;
  app.back();
  expect([app.step, app.at]).toEqual(["idle", SPARE - 1]);
});

test("새로 고쳐도 더해 둔 자리를 알아보고, 화면이 바꾼 주소는 내려온 자리에도 남는다", () => {
  app.tap();
  app.history.replaceState({ page: "/words/new" }, "", "/words/D-00-001");
  app.open();
  app.back();
  expect([app.step, app.entries[app.at].url, app.entries[app.at].state]).toEqual([
    "warned", "/words/D-00-001", { page: "/words/new" },
  ]);
});
