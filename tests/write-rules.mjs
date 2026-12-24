// Writes docs/RULES.md from src/lib/rules.ts. Run: npm run rules
import { writeFileSync } from 'fs';
import { rules, DEFAULTS, LANGS } from '../src/lib/rules.ts';
const title = { en: 'Player auction rules', hi: 'खिलाड़ी नीलामी के नियम', mr: 'खेळाडू लिलावाचे नियम' };
const out = LANGS.map(([l]) => `# ${title[l]}\n\n` + rules(DEFAULTS, l).map((s) => `## ${s.h}\n\n${s.items.map((x, i) => `${i + 1}. ${x}`).join('\n')}`).join('\n\n'));
writeFileSync(new URL('../docs/RULES.md', import.meta.url), `<!-- Made by "npm run rules" from src/lib/rules.ts with the standard numbers. Edit that file, not this one. -->\n\n${out.join('\n\n---\n\n')}\n`);
