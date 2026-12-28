import { deflateRawSync } from "node:zlib";
import { expect, test } from "@playwright/test";
import { createXlsx, readXlsx } from "../../src/lib/xlsx";

type Entry = { name: string; data: string };

function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries: Entry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const raw = Buffer.from(entry.data, "utf8");
    const compressed = deflateRawSync(raw);
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + compressed.length;
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

function workbook(sheetXml: string, options: { sharedStrings?: string; secondSheet?: boolean } = {}): Buffer {
  const sheetTags = '<sheet name="Data" sheetId="1" r:id="rId1"/>' +
    (options.secondSheet ? '<sheet name="Other" sheetId="2" r:id="rId2"/>' : "");
  const entries: Entry[] = [
    {
      name: "xl/workbook.xml",
      data: '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + sheetTags + '</sheets></workbook>',
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
    },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml },
  ];
  if (options.sharedStrings !== undefined) entries.push({ name: "xl/sharedStrings.xml", data: options.sharedStrings });
  return makeZip(entries);
}

test.describe("XLSX parser security and compatibility", () => {
  test("round-trips Kasira-generated workbooks with inline strings", () => {
    const file = createXlsx([
      ["Nama produk", "Harga jual"],
      ["Teh Hijau", 12500],
    ], "Produk");
    expect(readXlsx(file)).toEqual([
      ["Nama produk", "Harga jual"],
      ["Teh Hijau", "12500"],
    ]);
  });

  test("reads standard shared-string cells", () => {
    const file = workbook(
      '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2"><v>12000</v></c></row></sheetData>',
      { sharedStrings: "<sst><si><t>Nama</t></si><si><t>Harga</t></si><si><t>Kopi</t></si></sst>" },
    );
    expect(readXlsx(file)).toEqual([["Nama", "Harga"], ["Kopi", "12000"]]);
  });

  test("rejects formula cells instead of importing cached formula results", () => {
    const file = workbook('<sheetData><row r="1"><c r="A1"><f>1+1</f><v>2</v></c></row></sheetData>');
    expect(() => readXlsx(file)).toThrow(/rumus Excel/i);
  });

  test("rejects workbooks with multiple sheets instead of silently skipping data", () => {
    const file = workbook('<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Nama</t></is></c></row></sheetData>', {
      secondSheet: true,
    });
    expect(() => readXlsx(file)).toThrow(/tepat satu sheet/i);
  });

  test("rejects decompression bombs before inflating oversized entries", () => {
    const oversizedSharedStrings = "<sst>" + "x".repeat(9 * 1024 * 1024) + "</sst>";
    const file = workbook("<sheetData><row r=\"1\"/></sheetData>", { sharedStrings: oversizedSharedStrings });
    expect(() => readXlsx(file)).toThrow(/terlalu besar/i);
  });

  test("rejects worksheets with more than 1,000 data rows or 64 columns", () => {
    const tooManyRows = workbook('<sheetData><row r="1002"><c r="A1002" t="inlineStr"><is><t>x</t></is></c></row></sheetData>');
    const tooManyColumns = workbook('<sheetData><row r="1"><c r="BM1" t="inlineStr"><is><t>x</t></is></c></row></sheetData>');
    expect(() => readXlsx(tooManyRows)).toThrow(/1.000 baris/i);
    expect(() => readXlsx(tooManyColumns)).toThrow(/64 kolom/i);
  });
});
