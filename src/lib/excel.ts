// Reads the first sheet of an .xlsx file as tab-separated text for parsePlayers(). An .xlsx is a zip of small XML files.
// shortcut: text and plain numbers only, no dates or formats; use a library if we ever need more than a player list.
const unescape = (s: string) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(lt|gt|quot|apos|amp));/gi, (_, d, h, n) =>
  n ? { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[n as 'lt']! : String.fromCodePoint(d ? Number(d) : parseInt(h, 16)));
const text = (xml: string) => unescape([...xml.replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));

async function unzip(file: Blob) {
  const v = new DataView(await file.arrayBuffer());
  let end = v.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error();
  const files = new Map<string, () => Promise<string>>();
  for (let n = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true); n--;) {
    const size = v.getUint32(p + 20, true), name = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true), packed = v.getUint16(p + 10, true) === 8;
    files.set(new TextDecoder().decode(new Uint8Array(v.buffer, p + 46, name)), () => {
      const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = new Blob([new Uint8Array(v.buffer as ArrayBuffer, start, size)]);
      return new Response(packed ? data.stream().pipeThrough(new DecompressionStream('deflate-raw')) : data).text();
    });
    p += 46 + name + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return async (name: string) => (await files.get(name)?.())?.replace(/<(\/?)\w+:(?=\w)/g, '<$1') ?? '';     // some programs write <x:row>
}

export async function excelText(file: Blob): Promise<string> {
  try {
    const read = await unzip(file);
    const id = (await read('xl/workbook.xml')).match(/<sheet\s[^>]*?\br:id="([^"]+)"/)![1];
    const link = [...(await read('xl/_rels/workbook.xml.rels')).matchAll(/<Relationship\s[^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${id}"`))!;
    const path = link.match(/Target="([^"]+)"/)![1], sheet = await read(path.startsWith('/') ? path.slice(1) : 'xl/' + path);
    if (!sheet) throw new Error();
    const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => text(m[1]));
    return [...sheet.matchAll(/<row[\s>][\s\S]*?<\/row>/g)].map(([row]) => {
      const cells: string[] = [];
      for (const [, at, body = ''] of row.matchAll(/<c(\s[^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = [...(at.match(/\br="([A-Z]+)/)?.[1] ?? '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1, type = at.match(/\bt="(\w+)"/)?.[1];
        const raw = unescape(body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? '');
        const value = (type === 's' ? shared[Number(raw)] : type === 'inlineStr' ? text(body) : raw).trim();
        cells[col < 0 ? cells.length : col] = /[\t\n"]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
      }
      return Array.from(cells, (c) => c ?? '');
    }).filter((r) => r.some(Boolean)).map((r) => (r.length < 2 ? [...r, ''] : r).join('\t')).join('\n');
  } catch { throw new Error('This Excel file could not be read. Save it as .xlsx or CSV, or copy the rows and paste them here'); }
}
