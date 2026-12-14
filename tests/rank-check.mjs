import {readFileSync, existsSync} from 'node:fs';
const path = process.argv[2];
const {rankEvidence} = await import('data:text/javascript;base64,' + readFileSync(path + '/studio-search.js').toString('base64'));
const fixtures = [
  ['drawing-c', 'Impeller drawing change record', ['IM-042 Rev C supersedes Rev B. The geometry and nominal dimensions are unchanged.','Revision C adds a blade-edge photo requirement at final inspection. The machined dimensions do not change. Material 6061-T6 aluminum.']],
  ['traveler-1842','Job 1842 traveler', ['Job 1842 routes 36 impellers through Mill 04. Machining and deburring are signed off. Final inspection is pending.']],
  ['quote-118','Quote Q-118', ['Q-118 dated 12 May 2026 covered 24 units at $148 each under Revision B. Extended total $3,552.','Unit price breakdown: machining $92, material $38, inspection $18. Extended unit price $148.']],
  ['inspection-1842','Final inspection log', ['Job 1842. Machining and deburring complete. Final inspection awaiting sign-off. Blade edge close-up photographs missing.']],
  ['note-07','Shift handoff note', ['Shift 07 handoff: the incoming operator should attach a close-up photo of the blade edges.']]
];
const mock = fixtures.map(([id,title,texts]) => ({id,title,pages:texts.map((text,j) => ({locator:'p'+(j+1),text}))}));
const docs= existsSync(path+'/shop-files/records.json') ? JSON.parse(readFileSync(path+'/shop-files/records.json')) : mock;
const checks = [
  ['what metal is it made of?', ['drawing-c','traveler-1842']],
  ['What is the price per piece?', ['quote-118']],
  ['Can you show me the cost breakdown?', ['quote-118']],
  ['what station runs this part?', ['traveler-1842']],
  ['Do the blueprints specify a change in shape?', ['drawing-c']],
  ['Where is the pending QC release?', ['inspection-1842','traveler-1842']],
  ['What did the outgoing crew say?', ['note-07']],
  ['Why do we need a snapshot?', ['inspection-1842','note-07','drawing-c']],
  ['which purchase order was used to buy bitcoin?', []],
  ['who won Wimbledon yesterday?', []],
  ['What is Q-118?', ['quote-118']],
];
let good=0;
for (const [q,acceptable] of checks) {
 const hits=rankEvidence(q,docs); const ok=acceptable.length?hits.slice(0,3).some(h=>acceptable.includes(h.id)):hits.length===0;
 console.log(ok?'PASS':'FAIL',q,hits.slice(0,3).map(h=>h.id+'/'+h.locator+':'+h.score.toFixed(2)).join(', ')); if(ok)good++;
}
console.log(good+'/'+checks.length, docs===mock?'fixture':'actual documents');

if(good!==checks.length) throw Error('Retrieval regression');
