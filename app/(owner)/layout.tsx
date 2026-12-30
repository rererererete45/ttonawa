import type { ReactNode } from "react";
import { AppNav } from "@/app/app-nav";
import { DeviceProvider } from "@/app/device-provider";
import { AppFrame } from "@/app/language";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";

/**
 * 로그인한 화면 모두의 틀. 메뉴를 옮겨도 사라지지 않아, 단어와 기록을 화면마다 다시 꺼내고 계산하지 않는다.
 * 여기는 메뉴를 옮길 때 다시 실행되지 않으므로 주인인지는 화면마다 따로 확인한다.
 */
export default async function OwnerLayout({ children }: { children: ReactNode }) {
  const account = accountOf(await requireOwner());
  return (
    <AppFrame>
      <DeviceProvider account={account}>{children}</DeviceProvider>
      <AppNav />
    </AppFrame>
  );
}
