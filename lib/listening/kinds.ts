// 토익 듣기 문제의 유형 (명세서 6.7). 묻는 말의 글만 보고 정하므로 시트에 유형을 적지 않아도 된다.
import type { ToeicPart } from "./rules";

export const HEARD_KINDS = {
  1: ["person", "thing", "done", "being"],
  2: ["who", "when", "where", "what", "why", "how", "yes", "neg", "or", "offer", "state"],
  3: ["topic", "place", "trouble", "detail", "ask", "next", "intent", "graphic"],
  4: ["topic", "place", "trouble", "detail", "ask", "next", "intent", "graphic"],
} as const satisfies Record<ToeicPart, readonly string[]>;
export type HeardKind = (typeof HEARD_KINDS)[ToeicPart][number];

export const HEARD_KIND_NAMES: Record<HeardKind, string> = {
  person: "사람의 동작과 자세", thing: "사물의 위치와 상태", done: "해 둔 상태 (been p.p.)", being: "하는 중 (being p.p.)",
  who: "Who", when: "When", where: "Where", what: "What·Which", why: "Why", how: "How",
  yes: "일반 의문문", neg: "부정·부가 의문문", or: "선택 의문문", offer: "제안·요청", state: "평서문",
  topic: "주제와 목적", place: "장소와 직업", trouble: "문제점과 걱정", detail: "세부 내용",
  ask: "부탁과 제안", next: "앞으로 할 일", intent: "말한 뜻", graphic: "시각 자료",
};

/** 유형마다 무엇을 들어야 하는가 */
export const HEARD_TIPS: Record<HeardKind, string> = {
  person: "주어 다음의 동사 하나만 잡으세요. 틀린 보기는 사람과 물건이 같고 동작만 달라요.",
  thing: "물건 이름 뒤의 위치를 끝까지 들으세요. on, under, next to, against에서 갈려요.",
  done: "has been, have been이 들리면 이미 그렇게 되어 있는 장면이에요. 하고 있는 사람은 없어도 돼요.",
  being: "is being, are being이 들리면 누군가 지금 그 일을 하고 있어야 해요.",
  who: "사람 이름, 직책, 부서가 답이에요. “제가 할게요”나 “아직 안 정했어요”도 자주 정답이에요.",
  when: "첫소리 When과 Where를 가려 들으세요. 시각이나 때가 답이고, 장소를 말하는 보기는 함정이에요.",
  where: "첫소리 Where와 When을 가려 들으세요. 장소뿐 아니라 가진 사람이나 찾아볼 곳도 답이 돼요.",
  what: "What이나 Which 바로 뒤의 명사까지 한 덩어리로 들으세요. The one으로 시작하는 보기가 자주 정답이에요.",
  why: "Because가 없어도 까닭을 말하면 답이에요. Why don't you는 까닭이 아니라 제안이에요.",
  how: "How 다음 낱말이 답을 정해요. How long은 기간, How often은 횟수, How much는 값이에요.",
  yes: "첫 동사와 주어를 들으세요. Yes나 No 없이 바로 까닭이나 상황을 말하는 답이 많아요.",
  neg: "not이나 꼬리 물음은 못 들은 것으로 치세요. 맞으면 Yes, 아니면 No로 답하면 돼요.",
  or: "or 앞뒤의 두 가지를 기억하세요. 하나를 고르거나, 둘 다 좋다거나, 다른 것을 말해요. Yes와 No는 거의 답이 아니에요.",
  offer: "받아들이거나 거절하는 말을 고르세요. Sure, That sounds good, I'd love to but이 자주 나와요.",
  state: "무슨 상황인지 그려 보고 맞장구, 해결책, 되묻는 말을 고르세요. 같은 낱말이 들리는 보기는 조심하세요.",
  topic: "첫 두 문장에 답이 있어요. I'm calling about, Welcome to 뒤를 놓치지 마세요.",
  place: "앞부분의 장소 이름과 쓰는 물건으로 짐작하세요. 직업도 하는 말에서 드러나요.",
  trouble: "but, unfortunately, I'm afraid 바로 뒤가 답이에요.",
  detail: "문제의 이름, 요일, 숫자를 미리 표시해 두고 그 말이 들리는 문장을 기다리세요.",
  ask: "Could you, Please, Why don't you, I can 뒤가 답이에요. 누가 누구에게 부탁하는지도 보세요.",
  next: "마지막 두 문장에 답이 있어요. I'll, Let me, Next 뒤를 들으세요.",
  intent: "그 문장의 뜻이 아니라 바로 앞말을 들어야 해요. 무엇에 대답한 말인지로 고르세요.",
  graphic: "표에는 있지만 보기에는 없는 정보를 들려줘요. 보기와 짝이 되는 칸을 미리 봐 두세요.",
};

const PERSON = /\b(?:he|she|they|\w*(?:wo)?m[ae]n|people|person|clerk|librarian|colleague|passenger|pedestrian|diner|shopper|customer|cyclist|musician|audience|crowd|chef|cook|mechanic|patron|group|visitor|tourist|crew|child|children|\w+(?:er|or|ist|ee)s?)s?$/;
/** er로 끝나지만 사람이 아닌 것 */
const THINGS = /\b(?:skyscraper|sprinkler|computer|monitor|printer|copier|container|counter|drawer|ladder|trailer|flower|paper|poster|water|river|tower|corner|shutter|shelter|banner|folder|pier|door|floor|mirror|umbrella|heater|cooler|register|sweater|helicopter|scooter|car|tractor|elevator|escalator|propeller|planter|speaker|cupboard|calculator|projector|refrigerator|conveyor|other|cover|power|fender|lever|letter|tree|coffee|railing)s?$/;

function kindOfScene(text: string): HeardKind {
  if (/\b(?:is|are) being\b/.test(text)) return "being";
  if (/\b(?:has|have|'s|'ve) been\b/.test(text)) return "done";
  const [, subject = ""] = /^(.*?)(?:'s|'re)?\s(?:is|are|has|have|[a-z]+ing)\b/.exec(text) ?? /^(\w+)(?:'s|'re)/.exec(text) ?? [];
  // “the back of the man's bag”가 아니라 주어의 끝말이나 of 앞말로 사람인지 본다.
  const heads = [subject, subject.split(/ (?:in|on|at|with|of|near|from) /)[0]];
  return heads.some((head) => PERSON.test(head) && !THINGS.test(head)) ? "person" : "thing";
}

const TAG = /,? (?:(?:is|are|was|were|do|does|did|have|has|had|will|would|can|could|should)(?:n't)?|won't|can't) (?:i|you|he|she|it|they|we|there)$/;
const OFFER = /^(?:please|let's|why don't (?:we|you|i)|why not|how about|what about|would you (?:like|mind|care)|could you|can you|will you please|would you|can i|could i|may i|should (?:we|i)|shall|do you (?:want|need) (?:me|help)|do you mind|would it be)\b/;

function kindOfAsked(text: string): HeardKind {
  // “Well,”이나 부르는 이름은 떼고 본다.
  const asked = text.replace(/^(?:(?:excuse me|[a-z.']+(?: [a-z']+)?), )+/, "");
  const whole = asked.replace(/[?.!\s]+$/, "");
  const word = /^(who|when|where|what|which|why|how)(?:'s|'re|'ll|m|se)?\b/.exec(asked)?.[1];
  if (!asked.endsWith("?")) return OFFER.test(asked) ? "offer" : "state";
  if ((whole.includes(",") && TAG.test(whole)) || /, (?:right|correct|okay)$/.test(whole)) return "neg";
  if (!word && /\bor\b/.test(asked)) return "or";
  if (OFFER.test(asked)) return "offer";
  if (word) return word === "which" ? "what" : (word as HeardKind);
  if (/^[a-z]+n't\b/.test(asked)) return "neg";
  if (/^(?:is|are|was|were|am|do|does|did|have|has|had|will|would|can|could|should|may)\b/.test(asked)) return "yes";
  return "state";
}

function kindOfTalk(text: string): HeardKind {
  if (/\bgraphic\b/.test(text)) return "graphic";
  if (/\b(?:mean|imply|implies|means)\b.*\bwhen\b|\bwhy (?:does|do|did) .* (?:say|mention),? "/.test(text)) return "intent";
  if (/\b(?:problems?|issues?|concern(?:ed|s)?|worried|upset|complain\w*|delay(?:ed)?|disappointed|apologi[sz]e)\b/.test(text)) return "trouble";
  // “무엇에 대해 묻나요”는 부탁이 아니라 내용을 묻는 것이다.
  const isAboutAsking = /\basks?(?: the \w+)? (?:about|for (?:information|advice))\b|\b(?:special|what does .*'s) offer\b/.test(text);
  if (!isAboutAsking && /\b(?:ask(?:ed|s)?|request(?:ed|s)?|suggest(?:ed|s|ing)?|recommend(?:ed|s)?|offer(?:s|ed)?|advis(?:es?|ed)|encouraged?s?|propos(?:es?|ed)|instruct(?:ed|s)?|invite[ds]?|remind(?:s|ed)?|urge[ds]?|told|would .* like .* to|should the listeners?)\b/.test(text)) return "ask";
  if (/\bnext\b|\bwill (?:\w+ ){0,6}?(?:do|happen|take place|occur|be doing)\b|\bplan(?:s|ned|ning)?\b|\b(?:going|agrees?|promises?|intends?) to\b|\bscheduled\b/.test(text)) return "next";
  if (/\bmain(?:ly)?\b|\bpurpose\b|\btopic\b|\bsubject\b|\bdiscuss(?:ing|ed)?\b|\btalk(?:ing)? about\b|\bmostly about\b|\b(?:conversation|broadcast|talk|report|podcast|episode|message|announcement) (?:mainly )?about\b|\b(?:why|what) (?:is|are) the .*\bcalling\b|\bbeing (?:advertised|described|introduced|discussed|announced)\b/.test(text)) return "topic";
  if (/^where\b.*\b(?:being held|work|works|working|speakers?|listeners?|man|woman|conversation|announcement|talk|introduction|meeting|taking place)\b|^who (?:most likely |probably )?(?:is|are) (?:the|most)|\b(?:job|profession|occupation|industry)\b|\b(?:field|department)\b.*\bwork\b|\bwhat (?:type|kind) of (?:business|company|store|organization|event)\b|\bintended for\b/.test(text)) return "place";
  return "detail";
}

const lower = (text: string): string => text.toLowerCase().replace(/[’‘]/g, "'").replace(/[“”]/g, '"').trim();

/** en은 Part 1이면 들려주는 문장, 나머지는 묻는 말이다. */
export function heardKindOf(part: ToeicPart, en: string, hasGraphic = false): HeardKind {
  const text = lower(en);
  if (part === 1) return kindOfScene(text);
  if (part === 2) return kindOfAsked(text);
  return hasGraphic ? "graphic" : kindOfTalk(text);
}
