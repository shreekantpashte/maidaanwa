import assert from 'node:assert/strict';
import { parsePlayers } from '../src/lib/players.ts';
import { autoRules, DEFAULTS, rupees } from '../src/lib/rules.ts';
import { sameName } from '../src/lib/pictures.ts';
assert.deepEqual(parsePlayers('Amit Rao, a, Batter\r\nRavi,B').players, [{ name: 'Amit Rao', grp: 'A', role: 'Batter' }, { name: 'Ravi', grp: 'B', role: '' }]);
assert.deepEqual(parsePlayers('\uFEFFFlat,Grade,Name\nB-702,Group C,"Rao, ""Bunty"" Amit"\n').players, [{ name: 'Rao, "Bunty" Amit', grp: 'C', role: '' }]);
assert.equal(parsePlayers('Name\tGroup\tRole\nAmit\tA\tBowler').players[0].role, 'Bowler');
assert.equal(parsePlayers('Amit,A\namit,J\nRavi,K\nX,A').errors.length, 3);
assert.deepEqual(parsePlayers(''), { players: [], errors: [] });
assert.ok(sameName('amit_rao.JPG', 'Amit Rao') && sameName('अमित राव.png', 'अमित राव') && !sameName('Amit.jpg', 'Amit Rao'));
assert.deepEqual([rupees(1000), rupees(38), rupees(1000, 'mr')], ['₹1\u00a0Cr', '₹3.8\u00a0Lakh', '₹1\u00a0कोटी']);
assert.deepEqual([DEFAULTS.bases, DEFAULTS.reserve, DEFAULTS.max_bid], [[100, 50, 20], 20, 400]);
assert.ok(autoRules(1000, 15, 3).bases[0] < autoRules(1000, 6, 3).bases[0]);   // bigger teams, lower prices
console.log('players OK');
