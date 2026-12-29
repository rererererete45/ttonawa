import Link from "next/link";
import { accountOf } from "@/lib/auth/account";
import { requireOwner } from "@/lib/auth/owner";
import { AppNav } from "./app-nav";
import { DeviceProvider } from "./device-provider";
import { OfflineStatus } from "./offline";
import { RecordStatus } from "./records";
import { SignOutButton } from "./sign-out-button";

export default async function HomePage() {
  const account = accountOf(await requireOwner());
  return (
    <div className="app">
      <main className="cover">
        <h1>또나와</h1>
        <p>틀린 단어는 또 나온다.</p>
        <Link className="button primary" href="/quiz">
          시험 보기
        </Link>
        <Link className="button" href="/quiz?scope=wrong">
          오답노트 풀기
        </Link>
        <Link className="button" href="/words">
          단어장 열기
        </Link>
        <DeviceProvider account={account}>
          <RecordStatus onlyLeft />
          <OfflineStatus />
          <SignOutButton />
        </DeviceProvider>
      </main>
      <AppNav />
    </div>
  );
}
