"use client";

import { useWords } from "@/app/words/words-context";

/** 시트에 일본어 탭이 아직 없을 때 */
export function NoSheet() {
  const { refresh, loading } = useWords();
  return (
    <div className="plan panel">
      <h2>일본어 단어가 아직 시트에 없어요</h2>
      <p>
        구글 시트에서 파일, 가져오기를 누르고 받은 엑셀 파일을 고른 뒤 ‘새 시트 삽입’으로 넣어 주세요. 탭 이름은
        kanji와 japanese 그대로 두세요.
      </p>
      <button type="button" disabled={loading} onClick={() => void refresh()}>
        {loading ? "읽는 중…" : "다시 읽기"}
      </button>
    </div>
  );
}
