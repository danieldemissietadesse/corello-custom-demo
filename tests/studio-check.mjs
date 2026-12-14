import fs from 'node:fs';
import assert from 'node:assert/strict';
const path=process.cwd()+'/dist/';
const {answerMessage}=await import('file://'+path+'studio-chat.js');
const {rankEvidence}=await import('file://'+path+'studio-search.js');
const docs=JSON.parse(fs.readFileSync(path+'shop-files/records.json'));
const hist=[];
function ask(q,history=hist,docs0=docs){
 const r=answerMessage(q,history,docs0,rankEvidence(q,docs0));
 for(const ref of r.citations) assert(docs0.find(d=>d.id===ref.id)?.pages.find(p=>p.locator===ref.locator));
 assert(Array.isArray(r.followUps));
 history.push({role:'user',text:q},{role:'assistant',...r});
 return r;
}
const cases=[
  ['Hello','walk'],
  ['Can we reuse the last quote?','$3,552'],
  ['What about 36 units?','$5,328'],
  ['show the math','$92'],
  ['show me the evidence','Quote!A11:D17'],
  ['Use 48 instead','$7,104'],
  ['What about 60 units at $159 each?','$9,540'],
  ['What about 50 units?','$7,950'],
  ['What changed between B and C?','photograph'],
  ['Is the geometry different?','nominal dimensions are unchanged'],
  ['Can we ship it?','Release is on hold'],
  ['What do we do next?','quality desk'],
  ['Who signed off machining?','A. Reed'],
  ['Who recorded the handoff?','M. Chen'],
  ['What alloy is it made from?','6061-T6'],
  ['How many impellers are on the current job?','36'],
  ['When was Q-118 prepared?','12 May 2026'],
  ['When was EC-17 effective?','08 Dec 2026'],
  ['What was the delivery deadline?', 'don’t establish'],
  ['Who approved the order?','couldn’t establish'],
  ['Who is the customer on the quote?','don’t establish'],
  ['What is the capital of France?', 'couldn’t establish'],
  ['Give me a job briefing.', 'Revision C'],
];
let failed=0;
for(const [q,expected] of cases){
 const r=ask(q);
 console.log(r.text.toLowerCase().includes(expected.toLowerCase())?'PASS':'FAIL',q,'=>',r.text.slice(0,125),r.citations.map(x=>x.id+'/'+x.locator).join(', '));
 if(!r.text.toLowerCase().includes(expected.toLowerCase()))failed++;
}
const local=[...docs,{id:'local-note-violet',title:'Caliper cabinet',filename:'caliper.txt',format:'TXT',pages:[{locator:'Lines 1–2',text:'The violet caliper is stored inside drawer B7. Ask Mark for the checkout log.'}]}];
const lookup=ask('Where is the violet caliper stored?',[],local);
assert(lookup.text.includes('drawer B7'));assert(lookup.citations.some(c=>c.id==='local-note-violet'));
assert.equal(failed,0);
