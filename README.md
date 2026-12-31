<div align="center">

<img src="public/icons/icon-192.png" width="96" alt="슬쩍 아이콘">

# 슬쩍

**잊을 만하면 슬쩍, 나만의 토익 단어장**

[![확인](https://github.com/rererererete45/ttonawa/actions/workflows/check.yml/badge.svg)](https://github.com/rererererete45/ttonawa/actions/workflows/check.yml)

</div>

슬쩍은 토익과 일본어 단어를 외우는 설치형 웹앱이다. 갤럭시와 Windows에 앱처럼 설치하고, 인터넷이 끊겨도 단어 시험을 볼 수 있다. 푼 기록으로 단어마다 잊을 때를 계산해 그 직전에 다시 낸다. 단어장과 기록은 내 구글 시트에 쌓인다.

혼자 쓰려고 만든 앱이라 [배포한 주소](https://ttonawa.vercel.app)는 허용한 구글 계정 하나로만 열린다.

<div align="center">
<img src="public/screens/today.png" width="240" alt="오늘 화면. 남은 단어 수와 이어서 풀기 버튼이 있다">
<img src="public/screens/quiz.png" width="240" alt="단어 시험 화면. 뜻 카드와 네 개의 보기가 있다">
<img src="public/screens/stats.png" width="240" alt="기록 화면. 외운 정도와 앞으로 7일의 복습량이 있다">
</div>

- [할 수 있는 것](#할-수-있는-것)
- [한눈에 보는 학습 흐름](#한눈에-보는-학습-흐름)
- [작동 방식](#작동-방식)
- [자료 더하기](#자료-더하기)
- [직접 실행하기](#직접-실행하기)
- [코드 안내](#코드-안내)

## 할 수 있는 것

| 메뉴 | 내용 |
| --- | --- |
| **오늘** | 복습할 단어, 새 단어, 한 번 더 확인할 단어를 섞어 한 묶음에 30개까지 추천한다. |
| **단어 시험** | 뜻과 단어 고르기, 소리 듣고 고르기, 철자 쓰기. 보기를 가리고 먼저 떠올릴 수도 있다. |
| **실전 문제** | 토익 Part 5~7. 틀린 문제와 찍어서 맞힌 문제는 3일 뒤에, 다시 맞히면 10일 뒤에 한 번 더 낸다. |
| **듣기** | 한 줄씩 듣기, 빈칸 채우기, Part 1~4 연습과 LC 모의시험. 충분히 풀었을 때만 예상 점수를 범위로 보여 준다. |
| **일본어** | JLPT N5~N1을 단계마다 정한 기간에 맞춰 공부한다. 한자가 든 새 단어는 읽기부터 묻는다. |
| **단어장, 기록** | 단어 검색과 메모, 오답노트, 외운 정도, 앞으로 7일의 복습량. |

## 한눈에 보는 학습 흐름

<div align="center">
<img src="docs/images/pipeline.png" width="560" alt="슬쩍의 학습 파이프라인. 앱을 열면 마지막으로 공부한 언어로 시작하고, 영어나 일본어 단어를 골라 휴대폰에서 출제하고 채점한다. 틀린 단어는 같은 시험에서 다시 나오고, 기록은 FSRS-7로 다음 복습일을 정하는 데 쓰인다. 답은 기기에 저장한 뒤 Vercel을 거쳐 구글 시트와 동기화한다">
</div>

## 작동 방식

### 1. 무엇을 낼지 고른다

출제와 채점, 추천 계산은 모두 기기에서 한다. 서버는 자료를 전달하고 기록을 시트에 적는다.

```mermaid
flowchart TD
  A["앱 열기"] --> B{"인터넷"}
  B -->|연결됨| C["시트에서 바뀐<br>자료와 기록 받기"]
  B -->|끊김| D["기기에 저장한<br>자료 쓰기"]
  C --> E["오늘 낼 단어 고르기"]
  D --> E
  P["실전 문제에서<br>놓친 어휘"] --> E
  E --> F["시험"]
  F --> G["답과 걸린 시간 기록"]
  G -->|복습일 다시 계산| E
```

복습할 단어가 많으면 급한 것부터 낸다. 급한 정도는 잊었을 가능성 50%, 최근 30일 오답률 30%, 주제 약점 20%로 계산한다.

### 2. 틀린 단어를 다시 묻는다

```mermaid
flowchart TD
  A["단어에 답하기"] --> B{"맞혔나"}
  B -->|틀림| C["정답 확인"]
  C --> D["2~4문제 뒤<br>다른 유형으로 다시"]
  D --> A
  B -->|맞힘| E{"더 확인할 단어인가"}
  E -->|예| F["6~9문제 뒤 한 번 더"]
  F --> A
  E -->|아니요| G["이번 시험에서 끝"]
```

맞혔다고 바로 외운 것으로 치지 않는다.

| 판단 | 기준 |
| --- | --- |
| 오늘 틀린 단어를 외웠다 | 마지막으로 틀린 뒤 두 번 이상 맞히고, 그중 한 번은 다른 시험에서 제때 맞혔다. 한자가 든 일본어 단어는 읽기도 맞혀야 한다. |
| 오늘은 그만한다 | 하루에 다섯 번 틀리면 내일로 넘긴다. |
| 오답노트에서 뺀다 | 서로 다른 날에 두 번 연속, 첫 시도로 맞혔다. |

### 3. 다음 복습일을 정한다

복습일은 [FSRS-7](https://github.com/open-spaced-repetition/ts-fsrs)로 계산한다. 단어마다 **오래 남는 기억**과 **방금 본 기억**을 따로 세므로, 오늘 여러 번 맞힌 것을 외운 것으로 착각하지 않는다.

![처음 틀렸다가 10분 뒤에 맞힌 단어를 기억할 확률. 방금은 외운 것 같지만 하루 뒤에는 70%로 떨어진다](docs/images/fsrs7-memory.svg)

기억할 확률이 목표(영어 90%, 일본어 85%)로 내려올 때쯤 다시 낸다. 복습을 거듭하면 곡선이 완만해지고 간격이 벌어진다.

![복습할 때마다 기억이 천천히 떨어지는 그래프. 처음에 맞힌 단어는 3일, 17일, 62일째에 복습하고, 처음에 틀린 단어는 더 자주 복습한다](docs/images/fsrs7-review.svg)

- **4지선다는 찍어서도 맞힌다.** 그래서 서로 다른 날에 맞힌 횟수에 따라 간격을 3일, 14일, 45일, 180일까지만 둔다. 처음 보자마자 맞힌 단어는 10일부터 시작한다.
- **내 기록에 맞춘다.** 복습이 400번 넘게 쌓이면 서버가 기록의 앞 80%로 잊는 속도를 맞추고, 뒤 20%로 확인한다. 예측이 나아졌을 때만 바꾼다.

두 그림은 앱의 계산식에 기본값을 넣어 그렸다. 내 기록에 맞춘 뒤에는 간격이 달라진다.

### 4. 기록을 저장한다

```mermaid
flowchart LR
  A["답 하나"] --> B["기기<br>IndexedDB"]
  B --> C{"인터넷"}
  C -->|끊김| D["기기에 보관"]
  D -->|다시 연결| C
  C -->|연결됨| E["Vercel<br>Next.js API"]
  E --> F["구글 시트<br>logs"]
  F -->|다른 기기가 받아 감| B
```

- 답은 기기에 먼저 저장하고 20문제마다, 시험이 끝날 때, 다시 연결될 때 시트에 올린다.
- 답마다 고유 번호가 있어 여러 번 보내도 한 번만 적힌다.
- 원본은 `logs` 하나다. 복습일과 오답노트는 `logs`를 처음부터 다시 계산해 얻는다.

## 자료 더하기

시트에 탭을 넣으면 앱에 새 교재가 생긴다. 코드를 고치거나 다시 배포하지 않는다.

| 더할 것 | 탭 이름 | 꼭 있어야 하는 열 |
| --- | --- | --- |
| 영어 단어장 | `words_교재이름` | `day` `no` `word` `meaning` |
| Part 5~7 문제집 | `questions_교재이름` | `day` `no` `question` `a` `b` `c` `d` `answer` |
| 듣기 | `listening_교재이름`, `listening_questions_교재이름` | [명세서 8장](또나와_프로젝트_명세서.md#8-데이터-설계-스프레드시트) |
| 일본어 단어 | `jlpt` 탭에 줄 추가 | [명세서 8장](또나와_프로젝트_명세서.md#8-데이터-설계-스프레드시트) |

- 탭 이름의 `교재이름`이 앱에 그대로 나온다.
- 한 번이라도 푼 뒤에는 탭 이름과 `day`, `no`를 바꾸지 않는다. 기록이 이 번호에 붙어 있다.
- 읽지 못한 행은 까닭과 함께 화면에 나온다.
- Part 7 지문을 적는 법과 있으면 좋은 열은 [명세서 3.7](또나와_프로젝트_명세서.md#37-자료를-더하는-방법)에 있다.

> [!IMPORTANT]
> 이 저장소에는 교재의 단어, 문제, 음원이 들어 있지 않다. 자료는 각자 가진 것을 시트에 넣어야 한다. `data/` 폴더와 `.env.local`은 올리지 않는다.

## 직접 실행하기

Node.js 26이 필요하다. 명령어는 macOS와 Linux 기준이다.

**1. 구글 준비**

1. 스프레드시트를 테스트용과 실제용으로 두 개 만든다.
2. Google Cloud에서 Sheets API와 Drive API를 켜고 서비스 계정을 만든다. 두 시트는 편집자로, 음원 폴더는 뷰어로 그 계정에 공유한다.
3. OAuth 클라이언트를 만들고 리디렉션 주소에 `http://localhost:3001/api/auth/callback/google`을 넣는다.

**2. 설치와 환경변수**

```bash
git clone https://github.com/rererererete45/ttonawa.git
cd ttonawa
npm ci
cp .env.example .env.local
```

| 이름 | 값 |
| --- | --- |
| `AUTH_SECRET` | 로그인 쿠키를 잠그는 긴 무작위 문자열. `openssl rand -base64 32`로 만든다. |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | OAuth 클라이언트의 ID와 비밀번호 |
| `ALLOWED_EMAIL` | 로그인을 허용할 구글 이메일 하나 |
| `NEXTAUTH_URL` | `http://localhost:3001` |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY` | 서비스 계정의 이메일과 키 |
| `TEST_SHEET_ID` | 테스트용 시트. 내 컴퓨터에서는 늘 이것만 쓴다. |
| `SHEET_ID` | 실제용 시트. 배포한 앱에서만 쓴다. |

`HF_TOKEN`, `HF_SPACE_ID`, `CRON_SECRET`은 지금 쓰지 않는다.

**3. 실행**

```bash
npm run sheets:init   # 시트에 기본 탭을 만든다
npm run dev           # http://localhost:3001
```

개발 모드에서는 오프라인 기능이 꺼진다. 확인하려면 `npm run build` 뒤에 `npm start`로 연다.

**4. 배포**

Vercel에 저장소를 연결하고 같은 환경변수를 넣는다. `NEXTAUTH_URL`은 배포 주소로 바꾸고, 그 주소의 `/api/auth/callback/google`을 OAuth 리디렉션 주소에 더한다. `main`에 합친 것만 배포된다.

## 코드 안내

| 명령 | 하는 일 |
| --- | --- |
| `npm test` | 자동 테스트 |
| `npm run test:http` | 빌드한 앱을 띄워 로그인, 공개 파일, 목록 응답을 확인한다. 먼저 `npm run build`를 한다. |
| `npm run typecheck`, `npm run lint` | 형식과 규칙 확인 |

PR을 올리면 GitHub Actions가 형식, 규칙, 테스트, 빌드를 확인한다.

```text
app/            화면과 API
  (owner)/      로그인해야 열리는 주소
  api/          시트와 드라이브를 읽고 쓰는 서버
  quiz/ words/ listen/ ja/ stats/ settings/
  ttotto/       정답과 오답에 반응하는 캐릭터
  sw.ts         설치와 오프라인
lib/            화면과 떨어진 규칙과 계산
  study/        추천, 복습일, 외웠는지 판정
  quiz/         단어 시험 출제
  practice/     실전 문제
  listening/    듣기와 음원
  japanese/     일본어 진도
  logs/         기록 저장과 동기화
  store/        구글 시트와 드라이브
scripts/        자료를 시트에 넣는 명령
tests/http/     빌드한 앱을 확인하는 테스트
```

| 궁금한 것 | 볼 곳 |
| --- | --- |
| 추천에 쓰는 숫자 | [`lib/study/config.ts`](lib/study/config.ts) |
| 복습일 계산 | [`lib/study/schedule.ts`](lib/study/schedule.ts) |
| 내 기록에 맞추기 | [`lib/study/tune.ts`](lib/study/tune.ts), [`lib/store/memory.ts`](lib/store/memory.ts) |
| 틀린 단어를 다시 내는 순서 | [`lib/quiz/session.ts`](lib/quiz/session.ts) |
| 외웠는지 판정 | [`lib/study/proof.ts`](lib/study/proof.ts) |
| 기기와 시트 동기화 | [`lib/logs/recorder.ts`](lib/logs/recorder.ts) |
| 더한 교재 읽기 | [`lib/added.ts`](lib/added.ts) |
| 모든 설계와 그렇게 정한 까닭 | [명세서](또나와_프로젝트_명세서.md) |

**쓴 것:** Next.js 16, React 19, TypeScript, ts-fsrs, IndexedDB, Serwist, NextAuth, Google Sheets와 Drive, Vercel

## 출처

- 캐릭터 그림은 [いらすとや](https://www.irasutoya.com/)의 것이다. 그림의 권리는 원작자에게 있고 이용 규약을 따른다.
- 글꼴은 [Pretendard](https://github.com/orioncactus/pretendard), [Atkinson Hyperlegible Next](https://www.brailleinstitute.org/freefont/), [BIZ UDPGothic](https://github.com/googlefonts/morisawa-biz-ud-gothic)이다.
- 저장소 이름 `ttonawa`는 앱의 옛 이름 `또나와`에서 왔다.
