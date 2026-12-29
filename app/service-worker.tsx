"use client";

import { SerwistProvider } from "@serwist/turbopack/react";
import type { ReactNode } from "react";

/** 개발 모드에서는 서비스 워커를 끈다 (명세서 13.2). */
export const WORKER_ENABLED = process.env.NODE_ENV === "production";
const OPTIONS: RegistrationOptions = { scope: "/", updateViaCache: "none" };

/**
 * 맨 위 레이아웃에 한 번만 둔다. SerwistProvider는 사라질 때 history.pushState를 자기가 처음 본 함수로
 * 되돌린다. 화면마다 두면 화면을 옮길 때 Next가 바꿔 둔 것까지 지워져, 주소가 바뀌어도 화면이 그대로다.
 */
export function ServiceWorkerProvider({ children }: { children: ReactNode }) {
  return (
    <SerwistProvider
      swUrl="/serwist/sw.js"
      options={OPTIONS}
      disable={!WORKER_ENABLED}
      // 앞 계정의 화면을 지운 뒤에 offline.tsx에서 직접 등록한다.
      register={false}
      cacheOnNavigation={false}
      // 다시 연결됐다고 새로 고치면 풀던 시험이 사라진다.
      reloadOnOnline={false}
    >
      {children}
    </SerwistProvider>
  );
}
