import { deflateRawSync, inflateRawSync } from "node:zlib";

type Cell = string | number | boolean | null | undefined;

function xml(value: unknown): string {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
function unxml(value: string): string {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
function colName(index: number): string {
  let n = index + 1, out = "";
  while (n > 0) { const r = (n - 1) % 26; out = String.fromCharCode(65 + r) + out; n = Math.floor((n - 1) / 26); }
  return out;
}
function crc32(data: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of data) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); }
  return (crc ^ 0xffffffff) >>> 0;
}
function zip(files: Array<{ name: string; data: string }>): Buffer {
  const locals: Buffer[] = [], centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name), raw = Buffer.from(file.data, "utf8"), compressed = deflateRawSync(raw), crc = crc32(raw);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(raw.length, 22); local.writeUInt16LE(name.length, 26);
    locals.push(local, name, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8); central.writeUInt16LE(8, 10); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    centrals.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const centralSize = centrals.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, ...centrals, end]);
}
export function createXlsx(rows: Cell[][], sheetName = "Data"): Buffer {
  const safeName = sheetName.replace(/[\\/?*:[\]]/g, " ").slice(0, 31) || "Data";
  const sheetRows = rows.map((row, r) => {
    const cells = row.map((value, c) => {
      const ref = colName(c) + (r + 1);
      if (typeof value === "number" && Number.isFinite(value)) return `<c r="${ref}"><v>${value}</v></c>`;
      if (typeof value === "boolean") return `<c r="${ref}" t="b"><v>${value ? 1 : 0}</v></c>`;
      return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
    }).join("");
    return `<row r="${r + 1}">${cells}</row>`;
  }).join("");
  return zip([
    { name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>' },
    { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${xml(safeName)}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
    { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>' },
    { name: "xl/worksheets/sheet1.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheetRows}</sheetData></worksheet>` },
  ]);
}
const MAX_XLSX_ENTRIES = 64;
const MAX_XLSX_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_XLSX_TOTAL_BYTES = 16 * 1024 * 1024;
const MAX_XLSX_ROWS = 1001;
const MAX_XLSX_COLUMNS = 64;

function unzip(buffer: Buffer): Map<string, Buffer> {
  let eocd = -1;
  for (let i = Math.max(0, buffer.length - 65557); i <= buffer.length - 22; i++) {
    if (buffer.readUInt32LE(i) === 0x06054b50) eocd = i;
  }
  if (eocd < 0 || eocd + 22 > buffer.length) throw new Error("Struktur file Excel (.xlsx) tidak valid.");

  const count = buffer.readUInt16LE(eocd + 10);
  const directoryOffset = buffer.readUInt32LE(eocd + 16);
  if (count < 1 || count > MAX_XLSX_ENTRIES || directoryOffset >= eocd) {
    throw new Error("Workbook Excel memiliki struktur atau jumlah file internal yang tidak didukung.");
  }

  const files = new Map<string, Buffer>();
  let pos = directoryOffset;
  let totalUncompressed = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > eocd || buffer.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error("Daftar isi file Excel rusak.");
    }
    const flags = buffer.readUInt16LE(pos + 8);
    const method = buffer.readUInt16LE(pos + 10);
    const compressedSize = buffer.readUInt32LE(pos + 20);
    const uncompressedSize = buffer.readUInt32LE(pos + 24);
    const nameLength = buffer.readUInt16LE(pos + 28);
    const extraLength = buffer.readUInt16LE(pos + 30);
    const commentLength = buffer.readUInt16LE(pos + 32);
    const localOffset = buffer.readUInt32LE(pos + 42);
    const entryEnd = pos + 46 + nameLength + extraLength + commentLength;
    if (entryEnd > eocd || localOffset + 30 > buffer.length) throw new Error("Daftar isi file Excel tidak valid.");

    const name = buffer.toString("utf8", pos + 46, pos + 46 + nameLength);
    if (!name || name.startsWith("/") || name.split(/[\\/]/).includes("..") || files.has(name)) {
      throw new Error("Nama file internal Excel tidak valid atau duplikat.");
    }
    if ((flags & 1) !== 0) throw new Error("File Excel terenkripsi tidak didukung.");
    if (uncompressedSize > MAX_XLSX_ENTRY_BYTES || totalUncompressed + uncompressedSize > MAX_XLSX_TOTAL_BYTES) {
      throw new Error("Isi Excel terlalu besar setelah dibuka. Maksimal total 16 MB.");
    }
    if (buffer.readUInt32LE(localOffset) !== 0x04034b50) throw new Error("Isi file Excel rusak.");
    const localName = buffer.readUInt16LE(localOffset + 26);
    const localExtra = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localName + localExtra;
    if (dataStart + compressedSize > buffer.length) throw new Error("Data terkompresi Excel terpotong.");
    const packed = buffer.subarray(dataStart, dataStart + compressedSize);
    let data: Buffer;
    if (method === 0) data = packed;
    else if (method === 8) {
      try {
        data = inflateRawSync(packed, { maxOutputLength: MAX_XLSX_ENTRY_BYTES });
      } catch {
        throw new Error("Isi Excel tidak valid atau melebihi batas dekompresi.");
      }
    } else throw new Error("Kompresi Excel tidak didukung.");

    if (data.length !== uncompressedSize) throw new Error("Ukuran isi file Excel tidak sesuai dengan daftar isinya.");
    files.set(name, data);
    totalUncompressed += data.length;
    pos = entryEnd;
  }
  return files;
}
function attr(tag: string, name: string): string | null {
  const match = new RegExp(name + '="([^"]*)"').exec(tag);
  return match ? unxml(match[1]) : null;
}
export function readXlsx(buffer: Buffer): string[][] {
  const files = unzip(buffer);
  const workbook = files.get("xl/workbook.xml");
  const rels = files.get("xl/_rels/workbook.xml.rels");
  if (!workbook || !rels) throw new Error("Workbook Excel tidak ditemukan.");
  const workbookXml = workbook.toString("utf8");
  const sheetTags = [...workbookXml.matchAll(/<sheet\\b[^>]*>/g)];
  if (sheetTags.length !== 1) throw new Error("Workbook harus berisi tepat satu sheet data. Pisahkan sheet lain sebelum mengimpor.");
  const relationId = /<sheet\\b[^>]*r:id="([^"]+)"/.exec(workbookXml)?.[1];
  if (!relationId) throw new Error("Sheet Excel tidak ditemukan.");
  const relation = [...rels.toString("utf8").matchAll(/<Relationship\b[^>]*\/>/g)].map(m => m[0]).find(tag => attr(tag, "Id") === relationId);
  const target = relation ? attr(relation, "Target") : null;
  if (!target) throw new Error("Lokasi sheet Excel tidak valid.");
  const sheetPath = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");
  const sheet = files.get(sheetPath);
  if (!sheet) throw new Error("Data sheet Excel tidak ditemukan.");
  const shared = files.get("xl/sharedStrings.xml");
  const strings = shared ? [...shared.toString("utf8").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map(t => unxml(t[1])).join("")) : [];
  const rows: string[][] = [];
  for (const rowMatch of sheet.toString("utf8").matchAll(/<row\\b([^>]*)>([\\s\\S]*?)<\\/row>/g)) {
    const rowTag = rowMatch[0].slice(0, rowMatch[0].indexOf(">") + 1);
    const declaredRow = Number(attr(rowTag, "r") ?? rows.length + 1);
    if (!Number.isSafeInteger(declaredRow) || declaredRow < 1 || declaredRow > MAX_XLSX_ROWS) {
      throw new Error("Excel melebihi batas 1.000 baris data.");
    }
    const row: string[] = [];
    for (const cellMatch of rowMatch[2].matchAll(/<c\\b([^>]*)>([\\s\\S]*?)<\\/c>/g)) {
      const meta = cellMatch[1], body = cellMatch[2];
      if (/<f\\b[^>]*(?:\\/>|>[\\s\\S]*?<\\/f>)/i.test(body)) {
        throw new Error("Sel berisi rumus Excel tidak dapat diimpor. Salin hasilnya sebagai nilai terlebih dahulu.");
      }
      const ref = attr(meta, "r") ?? "A1", col = /^[A-Z]+/.exec(ref)?.[0] ?? "A";
      let index = 0; for (const ch of col) index = index * 26 + ch.charCodeAt(0) - 64; index--;
      if (index < 0 || index >= MAX_XLSX_COLUMNS) throw new Error("Excel melebihi batas 64 kolom.");
      const cellRow = Number(/\\d+$/.exec(ref)?.[0] ?? declaredRow);
      if (!Number.isSafeInteger(cellRow) || cellRow !== declaredRow || cellRow > MAX_XLSX_ROWS) {
        throw new Error("Referensi sel Excel tidak valid atau melebihi batas baris.");
      }
      const type = attr(meta, "t"), value = /<v\\b[^>]*>([\\s\\S]*?)<\\/v>/.exec(body)?.[1] ?? "";
      let text = "";
      if (type === "s") {
        const stringIndex = Number(value);
        if (!Number.isSafeInteger(stringIndex) || stringIndex < 0 || stringIndex >= strings.length) {
          throw new Error("Indeks shared string Excel tidak valid.");
        }
        text = strings[stringIndex];
      } else if (type === "inlineStr") text = [...body.matchAll(/<t\\b[^>]*>([\\s\\S]*?)<\\/t>/g)].map(m => unxml(m[1])).join("");
      else text = unxml(value);
      row[index] = text;
    }
    rows.push(row.map(value => value ?? ""));
  }
  return rows;
}
