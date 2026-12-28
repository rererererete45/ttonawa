// API가 받은 단어 값을 검사한다. 받은 JSON을 믿지 않는다.
import type { NewWord, WordChanges } from "@/lib/store/words";
import type { Book } from "./rules";

/** 칸별 설명. 메시지에 받은 값을 넣지 않는다. */
export class InputError extends Error {
  constructor(readonly fields: Record<string, string>) {
    super("입력한 값을 확인해 주세요.");
    this.name = "InputError";
  }
}

const TEXT_RULES = {
  word: { required: true, max: 200 },
  pos: { required: true, max: 50 },
  meaning: { required: true, max: 1000 },
  topic: { required: false, max: 100 },
  memo: { required: false, max: 2000 },
} as const;
type TextField = keyof typeof TEXT_RULES;
const TEXT_FIELDS = Object.keys(TEXT_RULES) as TextField[];

function checkText(name: TextField, value: unknown): { text: string } | { problem: string } {
  if (typeof value !== "string") return { problem: "글자로 적어 주세요." };
  // 맥에서 붙여 넣은 한글은 자모가 풀려 있을 수 있어 모은다.
  const text = value.normalize("NFC").replace(/\r\n?/g, "\n").trim();
  const { required, max } = TEXT_RULES[name];
  if (required && text === "") return { problem: "비워 둘 수 없어요." };
  if (text.length > max) return { problem: `${max}자까지 쓸 수 있어요.` };
  // 메모만 여러 줄을 쓸 수 있다.
  const plain = name === "memo" ? text.replace(/[\n\t]/g, "") : text;
  if (/[\p{Cc}\p{Cs}\u2028\u2029]/u.test(plain)) return { problem: "쓸 수 없는 글자가 들어 있어요." };
  return { text };
}

function readFields(body: Record<string, unknown>, allowed: readonly string[]) {
  const problems: Record<string, string> = {};
  const values: Record<string, string | boolean> = {};
  for (const [name, value] of Object.entries(body)) {
    if (!allowed.includes(name)) {
      // 받은 이름을 그대로 돌려주지 않는다.
      problems._ = `${allowed.join(", ")}만 보낼 수 있어요.`;
    } else if (name === "archived") {
      if (typeof value === "boolean") values[name] = value;
      else problems[name] = "true나 false여야 해요.";
    } else {
      const result = checkText(name as TextField, value);
      if ("text" in result) values[name] = result.text;
      else problems[name] = result.problem;
    }
  }
  return { problems, values };
}

export function readNewWord(body: Record<string, unknown>): NewWord {
  const { problems, values } = readFields(body, TEXT_FIELDS);
  for (const name of TEXT_FIELDS) {
    if (Object.hasOwn(body, name)) continue;
    if (TEXT_RULES[name].required) problems[name] = "꼭 적어 주세요.";
    else values[name] = "";
  }
  if (Object.keys(problems).length > 0) throw new InputError(problems);
  return values as NewWord;
}

/** 교재 단어(A~C)의 주제는 Day로 정해지므로 내 단어장(D)에서만 고칠 수 있다. */
export function readWordChanges(body: Record<string, unknown>, book: Book): WordChanges {
  const allowed = [...TEXT_FIELDS, "archived"].filter((name) => book === "D" || name !== "topic");
  const { problems, values } = readFields(body, allowed);
  if (Object.keys(body).length === 0) problems._ = "바꿀 내용이 없어요.";
  if (Object.keys(problems).length > 0) throw new InputError(problems);
  return values as WordChanges;
}
