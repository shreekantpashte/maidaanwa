// Sound effects made by the browser itself, so there are no sound files to download or license.
// Browsers stay silent until the first tap on the page; the button says so until then.
import { $ } from './room';
type Note = [freq: number, at: number, length: number, type?: OscillatorType];
const SOUNDS = {
  tick: [[1100, 0, .06, 'square']],
  bid: [[660, 0, .09], [990, .08, .14]],
  sold: [[150, 0, .12, 'square'], [150, .18, .12, 'square'], [523, .36, .18], [659, .5, .18], [784, .64, .5]],   // two knocks, then up
  turn: [[880, 1.3, .16], [1175, 1.5, .16], [1568, 1.7, .4]],                                                      // after the sound of the last card
  unsold: [[392, 0, .25, 'triangle'], [330, .25, .25, 'triangle'], [247, .5, .6, 'triangle']],                    // down
} satisfies Record<string, Note[]>;

const ctx = 'AudioContext' in window ? new AudioContext() : null;
let on = true;
try { on = localStorage.getItem('sound') !== 'off'; } catch {}

export function play(name: keyof typeof SOUNDS) {
  if (!on || ctx?.state !== 'running') return;
  for (const [freq, at, length, type = 'sine'] of SOUNDS[name] as Note[]) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(type === 'square' ? .08 : .25, t);
    g.gain.exponentialRampToValueAtTime(.001, t + length);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + length);
  }
}

export function soundButton() {
  const b = $('#sound'), ready = () => ctx?.state === 'running';
  b.hidden = !ctx;
  const paint = () => { b.textContent = !on ? '🔇 Sound is off' : ready() ? '🔊 Sound is on' : '🔈 Tap for sound'; };
  b.addEventListener('click', () => {
    on = !(on && ready());
    try { localStorage.setItem('sound', on ? 'on' : 'off'); } catch {}
    paint();
  });
  document.addEventListener('click', () => { if (on && !ready()) ctx?.resume().catch(() => {}); });   // after the button's own handler
  ctx?.addEventListener('statechange', paint);
  paint();
}
