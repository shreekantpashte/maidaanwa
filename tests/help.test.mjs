// Help search: half sentences, spelling mistakes, other words. The topics here are only examples.
import assert from 'node:assert';
import { near, search } from '../src/lib/help.ts';
const T = (id, q, words = '', a = 'The player and the team are in the auction.') => ({ id, area: 'auction', section: 'S', q, a, words });
const list = [T(1, 'A player is injured before the match', 'injury hurt chot replacement'), T(2, 'New players joined after the auction', 'late extra naya'), T(3, 'The Bid button is grey', 'disabled press'), T(4, 'How do I add photos and logos?', 'image picture'), T(5, 'क्या नाम गलत है', 'नाम')];
const first = (q) => search(list, q)[0]?.id;
for (const [q, id] of [['injured', 1], ['injurd player need replacment', 1], ['chot lag gayi', 1], ['3 new players joined and want auction', 2], ['LATE player!!', 2], ['bid buton not working', 3], ['add image', 4], ['नाम', 5]]) assert.equal(first(q), id, q);
for (const q of ['', '   ', '???', 'the', 'pizza recipe', '<script>']) assert.deepEqual(search(list, q), [], q);
assert.ok(near('injured', 'injurd') && near('buton', 'button') && near('auciton', 'auction') && near('same', 'same') && !near('late', 'lost') && !near('team', 'teeth'));
console.log('ALL OK');
