import { finish } from './kit.mjs';
import { play } from './full.mjs';
await play([[2, 'A'.repeat(13), .5], [5, 'ABBBBCCCCCCC' + 'D'.repeat(20), 0], [2, 'ABCDEFGHIJ'.repeat(3), .9]]);
finish();
