import { expect, test } from "vitest";
import { PREPARE, SWITCH } from "./pages";
import { prepareFiles, retrySwitch } from "./update";

/** 답이 undefined면 답하지 않는다. */
class FakeWorker extends EventTarget {
  asked: string[] = [];
  constructor(
    public state: ServiceWorkerState,
    private readonly answers: { version?: string; ready?: boolean; switched?: () => boolean },
  ) {
    super();
  }
  become(state: ServiceWorkerState) {
    this.state = state;
    this.dispatchEvent(new Event("statechange"));
  }
  postMessage(message: string, [port]: MessagePort[]) {
    this.asked.push(message);
    const { version, ready = true, switched = () => true } = this.answers;
    if (message === PREPARE) port.postMessage({ ready, version });
    if (message === SWITCH) port.postMessage({ switched: switched() });
  }
}

function register(parts: { active: FakeWorker; waiting?: FakeWorker; update?: (it: Fake) => Promise<void> }) {
  const it: Fake = { installing: null, waiting: null, ...parts, update: async () => parts.update?.(it) };
  return it as Fake & ServiceWorkerRegistration;
}
interface Fake {
  active: FakeWorker;
  waiting: FakeWorker | null;
  installing: FakeWorker | null;
  update: () => Promise<void>;
}

const offline = () => Promise.reject(new TypeError("끊김"));

/** 바꿔 달라고 하면 활성화되는 새 버전 */
function next(it: () => Fake, answers: { version?: string; ready?: boolean; busy?: () => boolean } = {}) {
  const worker: FakeWorker = new FakeWorker("installed", {
    version: "new",
    ...answers,
    switched: () => {
      if (answers.busy?.()) return false;
      queueMicrotask(() => {
        it().active.become("redundant");
        Object.assign(it(), { active: worker, waiting: null });
        worker.become("activated");
      });
      return true;
    },
  });
  return worker;
}

test("예전 버전이 돌고 있어도 다 받은 새 버전으로 바꾸고 준비됐다고 한다", async () => {
  const waiting = next(() => it);
  const it = register({ active: new FakeWorker("activated", {}), waiting });
  expect(await prepareFiles(it, "new")).toBe("ready");
  expect(it.active).toBe(waiting);
});

test("화면이나 파일이 빠진 새 버전으로는 바꾸지 않는다", async () => {
  const waiting = next(() => it, { ready: false });
  const it = register({ active: new FakeWorker("activated", { version: "old" }), waiting });
  expect(await prepareFiles(it, "new")).toBe("update_failed");
  expect(waiting.asked).not.toContain(SWITCH);
});

test("시험을 푸는 중이면 미루고, 끝나면 바꾼다", async () => {
  let busy = true;
  const waiting = next(() => it, { busy: () => busy });
  const it = register({ active: new FakeWorker("activated", { version: "old" }), waiting });
  expect(await prepareFiles(it, "new")).toBe("held");
  expect(await retrySwitch(it)).toBe(false);
  busy = false;
  expect(await retrySwitch(it)).toBe(true);
  expect(await prepareFiles(it, "new")).toBe("ready");
});

test("새 버전을 설치하지 못하면 예전 버전이 준비돼 있어도 준비됐다고 하지 않는다", async () => {
  for (const version of ["old", "new", undefined]) {
    const it = register({
      active: new FakeWorker("activated", { version }),
      update: async (self) => {
        const failing = new FakeWorker("installing", {});
        self.installing = failing;
        setTimeout(() => {
          self.installing = null;
          failing.become("redundant");
        }, 5);
      },
    });
    expect(await prepareFiles(it, "new")).toBe("update_failed");
  }
});

test("인터넷이 없으면 이 화면과 같은 버전만 준비됐다고 한다", async () => {
  const ready = (version?: string) =>
    prepareFiles(register({ active: new FakeWorker("activated", { version }), update: offline }), "new");
  expect(await ready("new")).toBe("ready");
  expect(await ready("old")).toBe("update_failed");
  expect(await ready()).toBe("update_failed");
});

test("화면을 켜 둔 사이 더 새로운 버전으로 바뀌었으면 새로 열라고 한다. 끊긴 뒤에도 같다", async () => {
  let online = true;
  const it = register({
    active: new FakeWorker("activated", { version: "newer" }),
    update: () => (online ? Promise.resolve() : offline()),
  });
  expect(await prepareFiles(it, "new")).toBe("newer");
  online = false;
  expect(await prepareFiles(it, "new")).toBe("newer");
});

test("저장된 화면이 없으면 준비하지 못했다고 한다", async () => {
  const it = register({ active: new FakeWorker("activated", { version: "new", ready: false }) });
  expect(await prepareFiles(it, "new")).toBe("failed");
});
