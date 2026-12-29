// Next가 화면을 시작하기 전에 브라우저에서 한 번 실행하는 파일이다.
import { isTab } from "@/app/places";
import { openBackGate } from "@/lib/back-gate";

openBackGate(isTab);
