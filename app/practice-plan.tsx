"use client";

import { useMemo } from "react";
import { planPractice, type PracticePlan } from "@/lib/practice/plan";
import { usePractice } from "./practice";
import { useReadiness, useSettings, useToday, type Readiness } from "./study";

/** none: 시트에 문제가 아직 없음. 나머지는 app/study.tsx의 Readiness와 같다. */
export type PracticeReadiness = Readiness | "none";

export function usePracticePlan(): { plan: PracticePlan | null; state: PracticeReadiness } {
  const { questions, history, loading } = usePractice();
  const { settings } = useSettings();
  const today = useToday();
  const readiness = useReadiness();
  const plan = useMemo(
    () => (questions && questions.length > 0 && today
      ? planPractice({ questions, history, goal: settings.dailyQuestions, today })
      : null),
    [questions, history, settings.dailyQuestions, today],
  );
  if (!plan) return { plan: null, state: questions?.length === 0 || (!questions && !loading) ? "none" : "loading" };
  return { plan: readiness === "ready" || readiness === "checking" ? plan : null, state: readiness };
}
