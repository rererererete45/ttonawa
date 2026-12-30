import { describe, expect, it } from "vitest";
import { NO_COACH, type Answer, type Question, type Session } from "@/lib/quiz/session";
import { type PracticeAnswer } from "@/lib/practice/session";
import { bonus, chooseLine, finishCue, modeFrom, poolFor, practiceCue, splitLine, streak, want, wordCue, type ImageKey } from "./logic";
import data from "./lines.json";

const a = (correct: boolean, id = "A", q_type: Answer["q_type"] = "en2ko"):Answer =>
  ({ correct, word_id:id, attempt:1, grade:null, response_ms:1000, user_answer:"선택",q_type });
const p = (guessed: boolean, ms=800):PracticeAnswer =>
  ({correct:true, guessed, ms, picked:1, cause:null});
function sample(answers:Answer[], phase:Session["phase"], change:Partial<Question> = {}) {
  const question: Question = {
    type:"en2ko",again:false,isNew:false,isTrap:false,isCheck:false,doubted:false,number:answers.length+(phase==="ask"?1:0),options:[],needs:1,
    word: {word_id:"A",word:"apply",meaning:"지원하다",pos:"동사",book:"A",day:1,no:1,topic:"채용",
      memo:"",archived:false,updated_at:""}, ...change
  };
  return {question, answers, phase, coach:NO_COACH};
}

describe("또또 리액션",()=>{
  it("18장, 기본 대사 70개, 숨은 대사 10개가 모두 다르다",()=>{
    expect(Object.keys(data.lines)).toHaveLength(18);
    const all=Object.values(data.lines).flat();
    expect(all).toHaveLength(70);
    expect(new Set([...all,...data.eggs.map(x=>x.line)]).size).toBe(80);
    expect(new Set(data.eggs.map(x=>x.id)).size).toBe(10);
    expect(data.mascot).toBe("again");
    for(const e of data.eggs) expect(poolFor(bonus(e.id))).toEqual([e.line]);
  });
  it("한 장면에서 같은 대사를 연이어 뽑지 않는다",()=>{
    for(const image of Object.keys(data.lines) as ImageKey[]) {
      const cue={image,show:true};
      for(const line of poolFor(cue)) for(const roll of [0,.25,.5,.99]) {
        const next=chooseLine(cue,line,roll);
        expect(next).not.toBe(line);
        expect(poolFor(cue)).toContain(next);
      }
    }
  });
  it("기본 모드에서 평범한 채점은 조용하고 끄면 보너스도 숨긴다",()=>{
    expect(modeFrom(null)).toBe("quiet");
    expect(modeFrom("unknown")).toBe("quiet");
    expect([1,2,3,4,5,6,7].map(n=>want(streak(true,n),"quiet"))).toEqual([false,false,true,false,true,false,false]);
    expect(want(bonus("ten"),"off")).toBe(false);
    expect(want(streak(true,1),"always")).toBe(true);
  });
  it("정답 5, 오답 3 이후에는 기본 그림을 유지한다",()=>{
    expect([1,2,3,4,5,6,30].map(n=>streak(true,n).image)).toEqual([
      "correct_1","correct_2","correct_3","correct_4","correct_5_plus","correct_5_plus","correct_5_plus"]);
    expect([1,2,3,4,6].map(n=>streak(false,n).image)).toEqual([
      "wrong_1","wrong_2","wrong_3_plus","wrong_3_plus","wrong_3_plus"]);
    expect(wordCue(sample([a(true),a(true),a(false)],"wrong"))?.image).toBe("wrong_1");
    expect(wordCue(sample([a(false),a(true)],"right"))?.image).toBe("correct_1");
  });
  it("보너스는 조건에 맞는 한 번의 채점에서만 고른다",()=>{
    for(const [count,id] of [[10,"ten"],[20,"twenty"]] as const) {
      expect(wordCue(sample(Array(count).fill(a(true)),"right"))?.egg).toBe(id);
      expect(streak(true,count+1).egg).toBeUndefined();
    }
    expect(wordCue(sample(Array(5).fill(a(false)),"wrong"))?.egg).toBe("breather");
    expect(wordCue(sample(Array(3).fill(a(true,"B","hear")),"right",{type:"hear"}))?.egg).toBe("ears");
    expect(wordCue(sample([],"ask"),true)?.egg).toBe("owl");
    expect(wordCue(sample([a(true)],"ask"),true)?.egg).toBeUndefined();
  });
  it("같은 단어의 재등장 횟수를 다른 단어와 구분한다",()=>{
    const prev=[a(false),a(true,"B")];
    const show=(rows:Answer[])=>wordCue(sample(rows,"ask",{again:true}))!;
    expect(chooseLine(show(prev),null,.8)).toBe("나 또 나왔어!");
    expect(chooseLine(show([...prev,a(false)]),null,.1)).toBe("우리 자주 보네?");
    expect(show([...prev,a(false),a(false)]).egg).toBe("familiar");
    expect(wordCue(sample([...prev,a(false),a(false),a(true)],"right",{again:true}))?.egg).toBe("comeback");
    expect(wordCue(sample([...prev,a(true)],"right",{again:true}))?.image).toBe("recovered");
  });
  it("처음 본 단어를 배우는 경우를 오답으로 연출하지 않는다",()=>{
    expect(wordCue(sample([a(false)],"wrong",{isNew:true}))?.image).toBe("new_word");
    const s=sample([a(false,"C"),a(false,"B"),a(false)],"wrong");
    s.coach={...NO_COACH,stageOf:id=>id==="B"?"new":"known"};
    expect(wordCue(s)?.image).toBe("wrong_1");
    expect(wordCue(sample([{...a(false),user_answer:""}],"wrong"))?.image).toBe("unknown");
    expect(wordCue(sample([],"ask",{type:"hear"}))?.image).toBe("hear");
  });
  it("실전 시간 경계와 세 번째 찍었어요를 구분한다",()=>{
    expect(practiceCue([p(false,15000)],15000)?.image).toBe("on_time");
    expect(practiceCue([p(false,15001)],15000)).toBeNull();
    expect(practiceCue([p(true)],15000)?.image).toBe("guessed");
    expect(practiceCue([p(true),p(false),p(true),p(true)],15000)?.egg).toBe("lucky");
  });
  it("성과가 겹쳐도 백 문제, 졸업, 만점 순으로 하나만 보여 준다",()=>{
    expect(finishCue(true,true,true)?.egg).toBe("hundred");
    expect(finishCue(true,true,false)?.image).toBe("graduated");
    expect(finishCue(true,false,false)?.egg).toBe("perfect");
    expect(finishCue(false,false,false)).toBeNull();
  });
});

describe("말풍선의 줄", () => {
  it("짧으면 한 줄, 길면 가운데에 가까운 빈칸에서 나눈다", () => {
    expect(splitLine("정답!", 7)).toEqual(["정답!"]);
    expect(splitLine("백 문제라니, 오늘 좀 했다!", 9)).toEqual(["백 문제라니,", "오늘 좀 했다!"]);
    expect(splitLine("빈칸없는아주긴말이에요", 7)).toEqual(["빈칸없는아주긴말이에요"]);
  });
  it("모든 대사가 카드 안에 들어가게 한 줄이 열 자를 넘지 않는다", () => {
    for (const line of [...Object.values(data.lines).flat(), ...data.eggs.map((egg) => egg.line)]) {
      for (const part of splitLine(line, 7)) expect(part!.length, line).toBeLessThanOrEqual(10);
    }
  });
});
