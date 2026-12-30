import { keep, readKept } from "@/app/kept";
import { modeFrom, type Mode } from "./logic";
const KEY = "ttonawa.ttotto.mode";
export const getMode = () => modeFrom(readKept(KEY));
export const saveMode = (val: Mode) => keep(KEY, val);
