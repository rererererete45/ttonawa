// 엑셀 파일(.xlsx)에서 칸에 저장된 값만 읽는다. xlsx는 XML 파일을 묶은 zip이다.
import "server-only";
import { inflateRawSync } from "node:zlib";

const END_OF_ZIP = 0x06054b50;
const ENTRY = 0x02014b50;
const DEFLATED = 8;

/** 파일이 엑셀이 아니거나 읽을 수 없다. 메시지에 칸의 내용을 넣지 않는다. */
export class XlsxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XlsxError";
  }
}

/** zip 끝의 목록을 따라 파일을 찾는다. */
function readZip(file: Buffer): Map<string, () => string> {
  let end = file.length - 22;
  while (end >= 0 && file.readUInt32LE(end) !== END_OF_ZIP) end -= 1;
  if (end < 0) throw new XlsxError("엑셀(.xlsx) 파일이 아닙니다.");
  const files = new Map<string, () => string>();
  let at = file.readUInt32LE(end + 16);
  for (let count = file.readUInt16LE(end + 10); count > 0; count -= 1) {
    if (file.readUInt32LE(at) !== ENTRY) throw new XlsxError("엑셀 파일이 깨졌습니다.");
    const method = file.readUInt16LE(at + 10);
    const size = file.readUInt32LE(at + 20);
    const nameEnd = at + 46 + file.readUInt16LE(at + 28);
    const header = file.readUInt32LE(at + 42);
    files.set(file.toString("utf8", at + 46, nameEnd), () => {
      // 이름과 덧붙은 정보의 길이는 목록이 아니라 파일 앞의 것을 따른다.
      const start = header + 30 + file.readUInt16LE(header + 26) + file.readUInt16LE(header + 28);
      const data = file.subarray(start, start + size);
      return (method === DEFLATED ? inflateRawSync(data) : data).toString("utf8");
    });
    at = nameEnd + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
  }
  return files;
}

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (text: string): string =>
  text.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (whole, decimal, hex, name) =>
    name ? (NAMED[name] ?? whole) : String.fromCodePoint(decimal ? Number(decimal) : parseInt(hex, 16)),
  );
const attribute = (tag: string, name: string): string =>
  decode(new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1] ?? "");
/** 한 칸의 글자가 모양에 따라 여러 조각일 수 있다. 읽는 법(rPh)은 뺀다. */
const textOf = (xml: string): string =>
  [...xml.replace(/<rPh\b[^]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)]
    .map(([, text]) => decode(text))
    .join("")
    .replace(/\r\n?/g, "\n");

/** `AB12`의 열을 0부터 센다. */
const columnOf = (reference: string): number =>
  [...reference.replace(/\d+$/, "")].reduce((sum, letter) => sum * 26 + letter.charCodeAt(0) - 64, 0) - 1;

/** 시트 이름으로 찾은 행. 빈칸은 빈 글자이고, 수식은 엑셀이 마지막으로 계산해 둔 값이다. */
export function readSheet(file: Buffer, name: string): string[][] {
  const files = readZip(file);
  const read = (path: string): string => {
    const content = files.get(path);
    if (!content) throw new XlsxError("엑셀(.xlsx) 파일이 아닙니다.");
    return content();
  };
  const tagsOf = (xml: string, tag: string) =>
    [...xml.matchAll(new RegExp(`<${tag}\\s([^>]*)>`, "g"))].map(([, attributes]) => attributes);

  const sheet = tagsOf(read("xl/workbook.xml"), "sheet").find((each) => attribute(each, "name") === name);
  if (!sheet) throw new XlsxError(`${name} 시트가 없습니다.`);
  const relation = tagsOf(read("xl/_rels/workbook.xml.rels"), "Relationship").find(
    (each) => attribute(each, "Id") === attribute(sheet, "r:id"),
  );
  const target = attribute(relation ?? "", "Target");
  const xml = read(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  const shared = files.has("xl/sharedStrings.xml")
    ? [...read("xl/sharedStrings.xml").matchAll(/<si>([^]*?)<\/si>/g)].map(([, item]) => textOf(item))
    : [];

  return [...xml.matchAll(/<row\b[^>]*?(?:\/>|>([^]*?)<\/row>)/g)].map(([, cells = ""]) => {
    const row: string[] = [];
    for (const [, tag, content = ""] of cells.matchAll(/<c\b([^>]*?)(?:\/>|>([^]*?)<\/c>)/g)) {
      const value = decode(/<v>([^<]*)<\/v>/.exec(content)?.[1] ?? "");
      const type = attribute(tag, "t");
      const text = type === "inlineStr" ? textOf(content) : type === "s" ? (shared[Number(value)] ?? "") : value;
      const column = columnOf(attribute(tag, "r"));
      while (row.length < column) row.push("");
      row[column] = text;
    }
    return row;
  });
}
