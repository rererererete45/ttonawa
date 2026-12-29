// 테스트용 엑셀 파일을 만든다. 엑셀에서 저장한 모양(sharedStrings, 압축)과 비밀과외 파일의 모양(inlineStr)을 모두 만든다.
import { crc32, deflateRawSync } from "node:zlib";

function zip(files: Record<string, string>): Buffer {
  const bodies: Buffer[] = [];
  const entries: Buffer[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text);
    const data = deflateRawSync(raw);
    const path = Buffer.from(name);
    const common = Buffer.alloc(26);
    common.writeUInt16LE(20, 0);
    common.writeUInt16LE(8, 4);
    common.writeUInt32LE(crc32(raw), 10);
    common.writeUInt32LE(data.length, 14);
    common.writeUInt32LE(raw.length, 18);
    common.writeUInt16LE(path.length, 22);
    const local = Buffer.concat([Buffer.from("PK\u0003\u0004"), common, path, data]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    entries.push(Buffer.concat([Buffer.from("PK\u0001\u0002"), Buffer.from([20, 0]), common, tail, path]));
    bodies.push(local);
    offset += local.length;
  }
  const directory = Buffer.concat(entries);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(entries.length, 4);
  end.writeUInt16LE(entries.length, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(offset, 12);
  return Buffer.concat([...bodies, directory, Buffer.from("PK\u0005\u0006"), end]);
}

const escape = (text: string) => text.replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
const letterOf = (column: number) => String.fromCharCode(65 + column);

/** 칸이 null이면 파일에 적지 않는다. */
export function toXlsx(
  sheets: Record<string, readonly (readonly (string | number | null)[])[]>,
  strings: "shared" | "inline" = "inline",
): Buffer {
  const names = Object.keys(sheets);
  const shared: string[] = [];
  const cell = (value: string | number, at: string) => {
    if (typeof value === "number") return `<c r="${at}" t="n"><v>${value}</v></c>`;
    if (strings === "inline") return `<c r="${at}" s="3" t="inlineStr"><is><t xml:space="preserve">${escape(value)}</t></is></c>`;
    return `<c r="${at}" t="s"><v>${shared.push(value) - 1}</v></c>`;
  };
  const files: Record<string, string> = {
    "xl/workbook.xml": `<workbook><sheets>${names.map((name, index) => `<sheet name="${escape(name)}" sheetId="${index + 1}" r:id="rId${index + 7}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<Relationships>${names.map((_, index) => `<Relationship Id="rId${index + 7}" Type="worksheet" Target="${index % 2 ? "/xl/" : ""}worksheets/sheet${index + 1}.xml"/>`).join("")}</Relationships>`,
  };
  names.forEach((name, index) => {
    const rows = sheets[name].map(
      (row, at) =>
        `<row r="${at + 1}" ht="22">${row.map((value, column) => (value === null ? "" : cell(value, `${letterOf(column)}${at + 1}`))).join("")}</row>`,
    );
    files[`xl/worksheets/sheet${index + 1}.xml`] = `<worksheet><sheetData>${rows.join("")}<row r="999"/></sheetData></worksheet>`;
  });
  if (strings === "shared") {
    // 한 칸의 글자를 두 모양으로 나눈 것과 읽는 법을 섞는다.
    files["xl/sharedStrings.xml"] = `<sst>${shared.map((text) => `<si><r><rPr><b/></rPr><t>${escape(text.slice(0, 1))}</t></r><r><t xml:space="preserve">${escape(text.slice(1))}</t></r><rPh sb="0" eb="1"><t>읽는 법</t></rPh></si>`).join("")}</sst>`;
  }
  return zip(files);
}
