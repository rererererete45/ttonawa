import Link from "next/link";

const TABS = [
  { href: "/quiz", label: "단어" },
  { href: "/quiz/practice", label: "실전 문제" },
] as const;

/** 시험 화면에서 단어 시험과 실전 문제를 오간다. */
export function QuizTabs({ here }: { here: (typeof TABS)[number]["href"] }) {
  return (
    <nav className="quiz-tabs" aria-label="시험 종류">
      {TABS.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={href === here ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
