/** 명세서 8장의 탭과 열. 순서까지 같다. */
export const TAB_COLUMNS = {
  words: [
    "word_id", "book", "day", "no", "topic", "word", "pos", "meaning",
    "memo", "archived", "updated_at",
  ],
  logs: [
    "log_id", "session_id", "answered_at", "word_id", "word", "q_type",
    "scope", "attempt", "correct", "user_answer", "response_ms", "grade",
    "device", "example_id",
  ],
  states: [
    "word_id", "word", "due", "last_review", "stability", "difficulty",
    "reps", "lapses", "state", "attempts", "wrongs", "in_wrong_note",
  ],
  examples: [
    "example_id", "word_id", "status", "priority", "sense_ko", "en", "ko",
    "target", "patterns_json", "tip_ko", "model", "prompt_version",
    "gpu_seconds", "created_at",
  ],
  settings: ["key", "value"],
  questions: [
    "question_id", "day", "no", "part", "kind", "question", "a", "b", "c", "d",
    "answer", "ko", "note", "terms", "archived", "updated_at",
  ],
  listening: [
    "line_id", "section", "title", "title_ko", "audio", "en", "ko", "start", "end", "times", "terms",
    "archived", "updated_at", "role", "unit",
  ],
  listening_questions: [
    "line_id", "a", "b", "c", "d", "answer", "evidence", "graphic", "note", "archived", "updated_at",
  ],
  japanese: [
    "word_id", "day", "no", "kanji", "word", "reading", "ruby", "pos", "meaning", "also", "memo",
    "archived", "updated_at",
  ],
  jlpt: [
    "word_id", "level", "no", "word", "reading", "ruby", "pos", "meaning", "also", "example", "translation", "memo",
    "archived", "updated_at",
  ],
  kanji: ["kanji", "day", "no", "level", "topic", "hun", "eum", "kun", "on", "alike", "note", "updated_at"],
} as const;

export type TabName = keyof typeof TAB_COLUMNS;
export const TAB_NAMES = Object.keys(TAB_COLUMNS) as TabName[];
