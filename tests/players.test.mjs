import assert from 'node:assert/strict';
import { parsePlayers } from '../src/lib/players.ts';
assert.deepEqual(parsePlayers('Amit Rao, a, Batter\r\nRavi,B').players, [{ name: 'Amit Rao', grp: 'A', role: 'Batter' }, { name: 'Ravi', grp: 'B', role: '' }]);
assert.deepEqual(parsePlayers('\uFEFFFlat,Grade,Name\nB-702,Group C,"Rao, ""Bunty"" Amit"\n').players, [{ name: 'Rao, "Bunty" Amit', grp: 'C', role: '' }]);
assert.equal(parsePlayers('Name\tGroup\tRole\nAmit\tA\tBowler').players[0].role, 'Bowler');
assert.equal(parsePlayers('Amit,A\namit,B\nRavi,\nX,A').errors.length, 3);
assert.deepEqual(parsePlayers(''), { players: [], errors: [] });
console.log('players OK');
