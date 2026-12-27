import { rules, LANGS, type Lang, type RuleNumbers } from '../lib/rules';
import { limitsHtml } from '../lib/explain';
import { esc } from './room';

/** Language buttons plus the rules with this auction's numbers. */
export function showRules(box: HTMLElement, n: RuleNumbers) {
  let lang: Lang = 'en';
  try { const l = localStorage.getItem('lang'); if (LANGS.some(([c]) => c === l)) lang = l as Lang; } catch {}
  const draw = () => {
    box.innerHTML = `<div class="row" role="group" aria-label="Language">${LANGS.map(([c, name]) => `<button type="button" class="btn btn-sm ${c === lang ? 'btn-primary' : 'btn-ghost'}" data-l="${c}" lang="${c}" aria-pressed="${c === lang}">${name}</button>`).join('')}</div>
      <div class="rules" lang="${lang}">${rules(n, lang).map((s) => `<h3>${esc(s.h)}</h3><ol>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`).join('')}${n.draw ? '' : `<div class="limits">${limitsHtml(n, lang)}</div>`}</div>`;
    box.querySelectorAll<HTMLElement>('[data-l]').forEach((b) => b.addEventListener('click', () => { lang = b.dataset.l as Lang; try { localStorage.setItem('lang', lang); } catch {} draw(); }));
  };
  draw();
}
