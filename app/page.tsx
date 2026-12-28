import { requireOwner } from "@/lib/auth/owner";
import { SignOutButton } from "./sign-out-button";

export default async function HomePage() {
  await requireOwner();
  return (
    <main>
      <h1>또나와</h1>
      <p>틀린 단어는 또 나온다.</p>
      <SignOutButton />
    </main>
  );
}
