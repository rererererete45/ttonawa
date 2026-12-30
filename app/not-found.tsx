import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "없는 화면 | 또나와" };

export default function NotFound() {
  return (
    <main className="cover">
      <div className="face">
        <h1 className="cover-title">없는 화면이에요</h1>
        <p>주소가 바뀌었거나 잘못 적혔어요.</p>
      </div>
      <Link className="button primary" href="/">
        오늘 화면으로 가기
      </Link>
    </main>
  );
}
