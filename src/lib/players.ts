// Player list from a CSV file or pasted from Excel / Google Sheets. Columns: name, group (A to J), role (optional).
// With a heading row the columns can be in any order ("grade" also works); without one the order is name, group, role.
export type NewPlayer = { name: string; grp: string; role: string };

export function parsePlayers(text: string): { players: NewPlayer[]; errors: string[] } {
  text = text.replace(/^\uFEFF/, '');
  const sep = text.includes('\t') ? '\t' : ',';
  const rows: string[][] = [[]];
  let cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep || c === '\n') { rows.at(-1)!.push(cell.trim()); cell = ''; if (c === '\n') rows.push([]); }
    else cell += c;
  }
  rows.at(-1)!.push(cell.trim());

  const head = rows[0].map((h) => h.toLowerCase());
  const find = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const nameCol = find('name', 'full name', 'player', 'player name');
  const [n, g, r] = nameCol >= 0 ? [nameCol, find('group', 'grade', 'category'), find('role', 'playing role')] : [0, 1, 2];

  const players: NewPlayer[] = [], errors: string[] = [], seen = new Set<string>();
  rows.forEach((row, i) => {
    if ((nameCol >= 0 && i === 0) || row.every((c) => !c)) return;
    const name = row[n] ?? '', grp = (row[g] ?? '').toUpperCase().replace(/^GROUP\s*/, '');
    if (name.length < 2 || name.length > 60) errors.push(`Line ${i + 1}: the name is missing or too long`);
    else if (!/^[A-J]$/.test(grp)) errors.push(`Line ${i + 1}: ${name} needs a group from A to J`);
    else if (seen.has(name.toLowerCase())) errors.push(`Line ${i + 1}: ${name} is in the list twice. Add a surname or flat number`);
    else { seen.add(name.toLowerCase()); players.push({ name, grp, role: (row[r] ?? '').slice(0, 40) }); }
  });
  return { players, errors };
}
