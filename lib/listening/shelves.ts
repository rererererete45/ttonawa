// 토익 듣기의 책장: 출판사, 교재, 파트, 단원 순서로 묶는다 (명세서 5.8).
import type { Article } from "./rules";

/** 처음에 시트에 적었던 교재 이름. 시트를 고치지 않아도 바른 이름으로 보인다. */
const OLD_NAMES: Record<string, string> = { "START LC": "비밀과외 START", "LC 본강의": "비밀과외" };
/** 책장의 이름과, 그 책장에 꽂는 교재 이름의 첫머리. 교재는 번호 순서로 놓는다. */
const SHELVES = [
  { name: "서아쌤 비밀과외", first: "비밀과외" },
  { name: "시원스쿨", first: "시원스쿨" },
] as const;
const OTHERS = "다른 교재";
const TESTS = "실전 모의고사";

/** `교재 / 단원`에서 교재의 이름을 지금 부르는 이름으로 고친다. */
export function unitName(unit: string): string {
  const [book, ...rest] = unit.split(" / ");
  return [OLD_NAMES[book] ?? book, ...rest].join(" / ");
}

export interface Unit {
  /** 시트에 적힌 이름 */
  id: string;
  /** 파트를 뺀 이름. 파트는 묶음의 제목에 있다. */
  title: string;
  articles: Article[];
}
export interface Book {
  name: string;
  /** 책장의 이름과 겹치는 말을 뺀 이름 */
  title: string;
  parts: { name: string; units: Unit[] }[];
  articles: Article[];
}
export interface Shelf {
  name: string;
  books: Book[];
}

function splitUnit(unit: string): { part: string; title: string } {
  const name = unit.split(" / ").at(-1)!;
  const found = /^(.*?)\s*\bPart (\d)\b\s*(.*)$/.exec(name);
  if (!found) return { part: name.includes("모의고사") ? TESTS : "", title: name };
  return { part: `Part ${found[2]}`, title: [found[1], found[3]].filter(Boolean).join(" ") || name };
}

/** 단원이 적힌 편만 묶는다. 뉴스처럼 단원이 없는 것은 빠진다. */
export function shelvesOf(articles: readonly Article[]): Shelf[] {
  const books = [...Map.groupBy(articles.filter(({ unit }) => unit), ({ unit }) => unit.split(" / ")[0])];
  const shelfOf = (name: string) => SHELVES.find(({ first }) => name.startsWith(first))?.name ?? OTHERS;
  const byShelf = Map.groupBy<string, (typeof books)[number]>(books, ([name]) => shelfOf(name));
  return [...SHELVES.map(({ name }) => name), OTHERS].flatMap((shelf) => {
    const list = byShelf.get(shelf);
    if (!list) return [];
    return [{
      name: shelf,
      books: list.map(([name, each]) => {
        const units = [...Map.groupBy(each, ({ unit }) => unit)].map(([id, inUnit]) => ({ id, ...splitUnit(id), articles: inUnit }));
        return {
          name, title: name.replace(new RegExp(`^${shelf} `), ""), articles: each,
          parts: [...Map.groupBy(units, ({ part }) => part)].map(([part, list]) => ({
            name: part, units: list.map(({ id, title, articles: inUnit }) => ({ id, title, articles: inUnit })),
          })),
        };
      }),
    }];
  });
}
