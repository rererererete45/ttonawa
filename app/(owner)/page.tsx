import { TodayScreen } from "@/app/today-screen";
import { requireOwner } from "@/lib/auth/owner";

export default async function HomePage() {
  await requireOwner();
  return <TodayScreen />;
}
