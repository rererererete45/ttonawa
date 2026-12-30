// 화면이 바뀔 때의 움직임 (명세서 11장). 브라우저가 앞뒤 화면을 찍어 겹쳐 주는 View Transitions를 쓴다.
// 모양은 app/motion.css에 있고, 여기서는 언제 어느 쪽으로 움직일지만 정한다. 할 수 없는 브라우저, 넓은 화면,
// 움직임을 줄인 기기에서는 바로 바뀐다.

/** 옆에서 들어오기, 옆으로 나가기, 아래에서 올라오기, 아래로 내려가기 */
export type Move = "push" | "pop" | "present" | "dismiss";

/** 상세 화면이 딸린 목록. 상세가 아니면 null */
function parentOf(path: string): string | null {
  const found = /^(\/words|\/listen|\/ja\/words)\/[^/]+$/.exec(path)?.[1];
  if (found) return found;
  return path === "/settings" ? "/" : path === "/ja/settings" ? "/ja" : null;
}

/** 두 화면 사이의 움직임. 메뉴끼리 옮기는 것처럼 앞뒤가 없으면 null */
export function moveBetween(from: string, to: string, isBack = false): Move | null {
  if (from === to) return null;
  const [above, below] = [parentOf(from), parentOf(to)];
  if (above === to) return "pop";
  if (isBack) return above ? "pop" : below ? "push" : null;
  return below ? "push" : null;
}

const NARROW = "(max-width: 1023.98px) and (prefers-reduced-motion: no-preference)";
export const canMove = (): boolean =>
  typeof document !== "undefined" && "startViewTransition" in document &&
  document.visibilityState === "visible" && window.matchMedia(NARROW).matches;

const screenOf = () => document.querySelector<HTMLElement>(".app > main");
const quiet = () => undefined;
let running: ViewTransition | null = null;
/** 화면을 바꾸는 중인가 */
export const isMoving = (): boolean => running !== null;

let shown = "";

/** 화면마다 읽던 자리. 상세나 시험에서 돌아오면 거기서부터 이어 본다. */
const places = new Map<string, number>();
let returning = "";

function leaveScreen(): void {
  const screen = screenOf();
  // 결과 화면은 돌아올 곳이 아니다.
  if (screen && !screen.classList.contains("result")) places.set(shown, screen.scrollTop);
}
export function returnToPlace(): void {
  const [screen, place] = [screenOf(), places.get(shown)];
  if (screen && place !== undefined) screen.scrollTop = place;
}

/** 움직이기 시작하고 이만큼 지나면 새 화면이 거의 제자리에 와 있다. */
const SETTLED_MS = 200;

/**
 * 움직이는 화면은 브라우저가 누름을 받지 않는다. 거의 다 왔을 때 누른 것은 움직임을 끝내고 대신 눌러 준다.
 * 막 움직이기 시작했을 때 누른 것은 두 번 누른 것일 수 있어 흘려보낸다.
 */
function catchTaps(transition: ViewTransition): void {
  let start = Infinity;
  const onClick = (event: MouseEvent) => {
    const target = event.target as Element;
    if (!event.isTrusted || target.closest("a, button, main, dialog")) return;
    if (performance.now() - start < SETTLED_MS) return;
    transition.skipTransition();
    void transition.finished.catch(quiet).then(() => {
      document.elementFromPoint(event.clientX, event.clientY)
        ?.closest<HTMLElement>("a, button, summary, label, input, select")?.click();
    });
  };
  document.addEventListener("click", onClick);
  void transition.ready.then(() => (start = performance.now()), quiet);
  void transition.finished.catch(quiet).then(() => document.removeEventListener("click", onClick));
}

/**
 * 화면을 바꾸면서 움직인다. update가 끝났을 때 새 화면이 다 그려져 있어야 한다. 아직 안 그려졌으면 거짓을 돌려준다.
 * 앞의 움직임이 끝나기 전에 부르면 앞의 것은 바로 끝난다.
 */
export function run(move: Move, update: () => void | Promise<boolean>): void {
  if (move === "present") leaveScreen();
  if (!canMove()) return void update();
  const root = document.documentElement;
  const old = screenOf();
  root.dataset.move = move;
  // 앞 화면은 곧 사라진다. 바뀌기 전의 짧은 틈에 한 번 더 눌리지 않게 한다 (motion.css).
  root.dataset.held = "";
  // 떠나는 화면과 들어오는 화면의 이름을 다르게 지어야 둘을 따로 움직일 수 있다.
  old?.style.setProperty("view-transition-name", "from");
  const transition = document.startViewTransition(async () => {
    try {
      // 새 화면이 늦으면 움직이지 않는다. 앞 화면이 제 위로 미끄러지는 꼴이 된다.
      if ((await update()) === false) transition.skipTransition();
    } finally {
      if (running === transition) delete root.dataset.held;
      old?.style.removeProperty("view-transition-name");
      // 그사이 다른 움직임이 시작됐으면 이 화면은 그 움직임에서 떠나는 화면이다.
      screenOf()?.style.setProperty("view-transition-name", running === transition ? "to" : "from");
    }
  });
  running = transition;
  catchTaps(transition);
  // 다른 것이 시작되면 앞의 것은 중단됐다고 알려 온다. 화면은 이미 바뀌어 있어 할 일이 없다.
  transition.ready.catch(quiet);
  transition.updateCallbackDone.catch(quiet);
  void transition.finished.catch(quiet).then(() => {
    if (running !== transition) return;
    running = null;
    delete root.dataset.move;
    for (const each of document.querySelectorAll<HTMLElement>(".app > main")) each.style.removeProperty("view-transition-name");
  });
}

/** 주소가 바뀐 화면이 그려지기를 이만큼까지 기다린다. 넘으면 움직이지 않고 바꾼다. 그동안 앞 화면이 멈춰 있다. */
const WAIT_MS = 350;
let last: Element | null = null;
let waiting: { path: string; done: () => void } | null = null;

/** 한자가 든 주소는 부르는 곳마다 적는 방법이 다르다. */
function plain(path: string): string {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

/** app/language.tsx의 틀이 새 주소의 화면을 그린 직후에 부른다. */
export function arrive(pathname: string): void {
  const path = plain(pathname);
  const isFirst = shown === "";
  shown = path;
  if (returning === path) returnToPlace();
  returning = "";
  const now = screenOf();
  // 메뉴를 바꾸면 새 화면이 짧게 떠오른다. 앱을 막 열었을 때와 같은 화면 안에서 옮겼을 때는 그대로 둔다.
  if (!isFirst && !running && now !== last && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    // 0에서 시작하면 빈 화면이 번쩍인다.
    now?.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 180, easing: "ease-out" });
  }
  last = now;
  if (waiting && waiting.path !== path) return;
  waiting?.done();
  waiting = null;
}

async function arrival(path: string, selector?: string): Promise<boolean> {
  const until = performance.now() + WAIT_MS;
  if (shown !== path) {
    await new Promise<void>((done) => {
      waiting = { path, done };
      setTimeout(done, WAIT_MS);
    });
  }
  // 들어가자마자 시험이 시작되는 화면은 문제가 나온 뒤에 움직인다. 움직이는 도중에 화면이 바뀌면 뚝 끊긴다.
  while (selector && !document.querySelector(selector) && performance.now() < until) {
    await new Promise((next) => setTimeout(next, 8));
  }
  return shown === path;
}

const pathOf = (href: string): string => plain(new URL(href, window.location.href).pathname);

/** 가는 중인 주소. 두 번 눌러도 한 번만 간다. */
let heading: string | null = null;

/** 링크로 옮긴다. go는 주소를 바꾸는 일이다. 움직일 것이 없으면 거짓이고 아무것도 하지 않는다. */
export function travel(href: string, go: () => void, asked?: Move, selector?: string): boolean {
  const path = pathOf(href);
  const move = asked ?? moveBetween(plain(window.location.pathname), path);
  if (!move) return false;
  returning = move === "pop" || move === "dismiss" ? path : "";
  if (!returning) leaveScreen();
  if (!canMove()) return false;
  if (heading === path) return true;
  heading = path;
  run(move, () => {
    heading = null;
    go();
    return arrival(path, selector);
  });
  return true;
}

/** 움직임을 붙이려고 다시 낸 뒤로 가기 */
const replayed = new WeakSet<Event>();
let backs = 0;
export const isReplayed = (event: Event): boolean => replayed.has(event);

/**
 * 뒤로 가기에도 같은 움직임을 붙인다. Next가 바로 화면을 바꾸면 앞 화면을 찍을 틈이 없어서, 멈춰 두었다가 찍은 뒤에
 * 다시 낸다. 맡았으면 참이다.
 */
export function travelBack(event: PopStateEvent): boolean {
  const path = plain(window.location.pathname);
  // 시험을 풀다가 뒤로 가면 올라왔던 화면이 내려간다.
  const isRun = path !== shown && document.querySelector(".app > main:is(.round, .talk-set, .result)") !== null;
  const move = isRun ? "dismiss" : moveBetween(shown, path, true);
  if (move) returning = move === "pop" || move === "dismiss" ? path : "";
  // 화면 끝에서 밀어 돌아가는 동안 브라우저가 이미 움직여 보였으면 또 움직이지 않는다.
  if (!move || !canMove() || (event as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition) return false;
  const mine = ++backs;
  run(move, () => {
    // 그사이 뒤로 가기를 또 눌렀으면 나중 것만 낸다.
    if (mine !== backs) return;
    const again = new PopStateEvent("popstate", { state: event.state as unknown });
    replayed.add(again);
    window.dispatchEvent(again);
    return arrival(path);
  });
  return true;
}
