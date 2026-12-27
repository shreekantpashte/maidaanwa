// The whole database as one SQL file. Running that file brings deleted rows back and changes no row that is still there.
type Call = (fn: string, args?: Record<string, unknown>) => Promise<any>;
const text = (x: unknown) => `'${JSON.stringify(x).replace(/'/g, "''")}'`;

export async function backupSql(call: Call, note: (table: string) => void = () => {}) {
  const { tables, people } = await call('backup'), out: string[] = [];
  let count = 0;
  for (const t of tables as string[]) {
    note(t);
    for (let from: number | null = 0; from !== null;) {
      const { rows, next }: { rows: unknown[]; next: number | null } = await call('backup', { p_table: t, p_from: from });
      if (rows.length) out.push(`insert into public.${t} overriding system value select * from jsonb_populate_recordset(null::public.${t}, ${text(rows)}) on conflict do nothing;`);
      count += rows.length; from = next;
    }
  }
  return { count, sql: `-- Maidaanwa backup of ${new Date().toISOString()}, ${count} rows. PRIVATE: it contains names, phone numbers and secret links.\n-- To restore, ask for help first: every row that was deleted after this backup comes back.\n-- Accounts: ${JSON.stringify(people)}\nbegin;\nset local session_replication_role = replica;\n${out.join('\n')}\ncommit;\n` };
}
