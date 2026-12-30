import { expect, test } from "vitest";
import { HEARD_KINDS, HEARD_KIND_NAMES, HEARD_TIPS, heardKindOf } from "./kinds";

// 문장은 모두 지어낸 것이다.
test.each([
  ["person", "Some zorpers are frindling a quando."],
  ["person", "One of the women is blimming a cart."],
  ["person", "She's holding a quando."],
  ["thing", "A ladder is propped against the frindle."],
  ["thing", "Skyscrapers are overlooking a blim."],
  ["thing", "There are some people near the zorp."],
  ["being", "A quando is being blimmed by a worker."],
  ["done", "Some zorps have been stacked outside."],
])("Part 1 %s: %s", (kind, text) => expect(heardKindOf(1, text)).toBe(kind));

test.each([
  ["who", "Who's blimming the zorp?"],
  ["when", "When will the quando arrive?"],
  ["where", "Mr. Blim, where should I put the zorps?"],
  ["what", "Which zorp is yours?"],
  ["what", "What time does the quando open?"],
  ["why", "Why isn't the zorp here?"],
  ["offer", "Why don't we blim the quando?"],
  ["how", "How many zorps do we need?"],
  ["yes", "Do you know where the quando is?"],
  ["neg", "Isn't the zorp closed?"],
  ["neg", "The zorp is closed, isn't it?"],
  ["neg", "You've blimmed the quando, right?"],
  ["or", "Should we blim it now or later?"],
  ["or", "Would you like a zorp or a quando?"],
  ["offer", "Could you blim this for me?"],
  ["offer", "Please close the zorp."],
  ["state", "The zorp is out of order."],
  ["state", "There's a charge for the quando?"],
])("Part 2 %s: %s", (kind, text) => expect(heardKindOf(2, text)).toBe(kind));

test.each([
  ["topic", "What are the speakers mainly discussing?"],
  ["topic", "Why is the man calling?"],
  ["place", "Where do the speakers most likely work?"],
  ["place", "Who most likely is the woman?"],
  ["trouble", "What is the man worried about?"],
  ["ask", "What does the woman ask the man to do?"],
  ["detail", "What does the woman ask about?"],
  ["next", "What will the man most likely do next?"],
  ["next", "What will happen in May?"],
  ["intent", "What does the man imply when he says, “That's a lot of zorps”?"],
  ["intent", "Why does the woman say, “I'm new here”?"],
  ["graphic", "Look at the graphic. Which zorp will the man visit?"],
  ["detail", "What did the woman do last week?"],
])("Part 3과 4 %s: %s", (kind, text) => {
  expect([heardKindOf(3, text), heardKindOf(4, text)]).toEqual([kind, kind]);
});

test("자료가 딸린 문제는 묻는 말이 어떻든 시각 자료이고, 모든 유형에 이름과 듣는 방법이 있다", () => {
  expect(heardKindOf(3, "What will the man do next?", true)).toBe("graphic");
  for (const kind of Object.values(HEARD_KINDS).flat()) {
    expect([kind, HEARD_KIND_NAMES[kind], HEARD_TIPS[kind]].every(Boolean)).toBe(true);
  }
});
