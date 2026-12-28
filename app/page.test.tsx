import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import HomePage from "./page";

test("첫 화면에 앱 이름이 보인다", () => {
  expect(renderToStaticMarkup(<HomePage />)).toContain("<h1>또나와</h1>");
});
