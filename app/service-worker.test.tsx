import { useSerwist } from "@serwist/turbopack/react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { DeviceProvider } from "./device-provider";
import RootLayout from "./layout";

function Child() {
  useSerwist();
  return <p>화면</p>;
}

test("SerwistProvider는 화면을 옮겨도 남는 맨 위 레이아웃에만 있다", () => {
  expect(renderToStaticMarkup(<RootLayout><Child /></RootLayout>)).toContain("<p>화면</p>");
  // 화면마다 새로 만들어지는 DeviceProvider 안에 다시 넣으면, 사라질 때 Next의 pushState를 지운다.
  expect(() => renderToStaticMarkup(<DeviceProvider account="a"><p>화면</p></DeviceProvider>)).toThrow("useSerwist");
  expect(renderToStaticMarkup(
    <RootLayout><DeviceProvider account="a"><p>화면</p></DeviceProvider></RootLayout>,
  )).toContain("<p>화면</p>");
});
