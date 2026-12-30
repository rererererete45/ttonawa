"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { counterpart, languageOfPath, LANGUAGES, type Language } from "@/lib/languages";
import { ENGLISH, type Course } from "@/lib/quiz/session";
import { keep } from "./kept";

interface Studying {
  language: Language;
  /** 문제를 만드는 방법 */
  course: Course;
}
const LanguageContext = createContext<Studying>({ language: "en", course: ENGLISH });

/** 이 안의 화면은 모두 이 언어의 단어와 기록만 본다. */
export const LanguageProvider = LanguageContext;
export const useLanguage = (): Language => useContext(LanguageContext).language;
export const useCourse = (): Course => useContext(LanguageContext).course;

/** 다음에 앱을 열 때 돌아갈 언어. app/layout.tsx의 짧은 코드가 읽는다. */
export const LAST_LANGUAGE = "ttonawa.language";

/** 메뉴와 내용의 틀. 언어마다 색을 달리해 지금 무엇을 공부하는지 한눈에 보이게 한다. */
export function AppFrame({ children }: { children: ReactNode }) {
  const language = languageOfPath(usePathname() ?? "/");
  useEffect(() => keep(LAST_LANGUAGE, language), [language]);
  return (
    <div className="app" data-language={language}>
      {children}
    </div>
  );
}

/** 영어와 일본어를 오가는 띠. 넓은 화면에서는 메뉴 맨 위에, 휴대폰에서는 오늘 화면 맨 위에 있다. */
export function LanguageSwitch({ className = "" }: { className?: string }) {
  const pathname = usePathname() ?? "/";
  const now = languageOfPath(pathname);
  return (
    <div className={`languages ${className}`.trim()} role="group" aria-label="공부할 언어">
      {LANGUAGES.map(({ key, name }) => (
        <Link
          key={key}
          href={counterpart(pathname, key)}
          prefetch
          aria-current={key === now ? "true" : undefined}
          // 인터넷이 끊겨 화면을 새로 열게 되면, 새 화면이 이 값을 보고 어느 언어인지 안다.
          onClick={() => keep(LAST_LANGUAGE, key)}
        >
          {name}
        </Link>
      ))}
    </div>
  );
}
