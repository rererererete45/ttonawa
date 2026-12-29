import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";
import { AppNav } from "./app-nav";
import { DeviceProvider } from "./device-provider";
import { TodayScreen } from "./today-screen";

export default async function HomePage() {
  const account = accountOf(await requireOwner());
  return (
    <div className="app">
      <DeviceProvider account={account}>
        <TodayScreen />
      </DeviceProvider>
      <AppNav />
    </div>
  );
}
