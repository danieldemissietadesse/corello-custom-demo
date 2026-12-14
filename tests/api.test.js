import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createDemoServer } from '../server/http.js';
import { createHandoffService, roles } from '../dist/handoff.js';
import { filenames, snapshot } from '../dist/release.js';

const read = file => readFile('dist/shop-files/' + file, 'utf8');
const records = JSON.parse(await read('records.json'));
const browser = createHandoffService(records, read);
const server = await createDemoServer();
let origin, endpoint;
before(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  origin = 'http://127.0.0.1:' + server.address().port;
  endpoint = origin + '/api/v1/jobs/1842/';
});
after(() => server.close());
const post = data => fetch(endpoint + 'compare', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: typeof data === 'string' ? data : JSON.stringify(data)
});
const states = { original:'held', pending:'pending', cleared:'cleared', conflict:'conflict', unknown:'unknown' };

for (const [evidence, expected] of Object.entries(states)) {
  test('GET ' + evidence + ' matches browser rules for every role and resolves each citation', async () => {
    const packet = snapshot(records, evidence, await read(filenames[evidence]));
    for (const role of Object.keys(roles)) {
      const params = { evidence, role, quantity: 48 };
      const res = await fetch(endpoint + 'handoff?' + new URLSearchParams(params));
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('cache-control'), 'no-store');
      const body = await res.json();
      assert.deepEqual(body, await browser.handoff(params));
      assert.equal(body.inspection.state, expected);
      assert.equal(body.dispatchAuthorized, false);
      assert.equal(body.lot, 36);
      for (const ref of [...body.inspection.citations, ...body.steps.map(s => s.source)]) {
        assert.ok(packet.find(d => d.id === ref.id)?.pages.some(p => p.locator === ref.locator));
      }
      if (role === 'estimator') {
        assert.equal(body.comparison.total, 7104);
        assert.equal(body.comparison.approvedQuote, false);
      } else assert.equal(body.comparison, undefined);
    }
  });
}

test('POST compares every distinct pair without updating the current record', async () => {
  for (const evidence of Object.keys(states)) for (const compareTo of Object.keys(states)) {
    if (compareTo === evidence) continue;
    const params = { evidence, compareTo, role: 'quality' };
    const response = await post(params);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result, await browser.compare(params));
    assert.equal(result.current.inspection.state, states[evidence]);
    assert.equal(result.alternate.inspection.state, states[compareTo]);
    assert.equal(result.statusChanged, true);
  }
  const original = await (await fetch(endpoint + 'handoff')).json();
  assert.equal(original.inspection.state, 'held');
});

test('same CSV can produce no change and a malformed signed checklist cannot clear', async () => {
  const same = createHandoffService(records, () => read(filenames.original));
  const result = await same.compare({ evidence: 'original', compareTo: 'cleared' });
  assert.equal(result.statusChanged, false);
  assert.equal(result.alternate.inspection.state, 'held');
  const malformed = createHandoffService(records, async () => 'incomplete');
  const brief = await malformed.handoff({ evidence: 'cleared' });
  assert.equal(brief.inspection.state, 'unknown');
  assert.equal(brief.dispatchAuthorized, false);
});

test('API validates fields, job, content type, methods and size', async () => {
  for (const query of ['role=admin','role=quality&role=operator','evidence=__proto__','quantity=1.5','quantity=0','quantity=100001','filename=job.csv']) {
    const response = await fetch(endpoint + 'handoff?' + query);
    assert.equal(response.status, 400);
    assert.ok((await response.json()).error);
  }
  for (const body of ['{', null, [], {}, { compareTo:'cleared', quantity:'12' }, { compareTo:'constructor' },
    { compareTo:'original' }, { compareTo:'pending', role:['operator'] }, { compareTo:'cleared', approved:true }]) {
    assert.equal((await post(body)).status, 400);
  }
  assert.equal((await post('a'.repeat(2049))).status, 413);
  assert.equal((await fetch(endpoint + 'compare', {method:'POST', body:'{}'})).status, 415);
  const denied = await fetch(endpoint + 'compare');
  assert.equal(denied.status, 405);
  assert.equal(denied.headers.get('allow'), 'POST');
  assert.equal((await fetch(origin + '/api/v1/jobs/1843/handoff')).status, 404);
  assert.equal((await fetch(origin + '/server/http.js')).status, 404);
});

test('only the loopback app opts into transport, static builds run in the browser', async () => {
  const index = await (await fetch(origin)).text();
  assert.match(index, /<html lang="en" data-local-api>/);
  assert.doesNotMatch(await readFile('dist/index.html','utf8'), /data-local-api/);
  assert.match(index, /Corello.ai Custom Demo/);
  assert.equal((await fetch(origin + '/shop-files/inspection-1842.csv')).status, 200);
});

test('docs show exact responses returned by both API endpoints', async () => {
  const loadExample = async file => JSON.parse(await readFile('docs/' + file + '.json', 'utf8'));
  const handoff = await fetch(endpoint + 'handoff?evidence=original&role=estimator&quantity=36');
  assert.deepEqual(await handoff.json(), await loadExample('handoff'));
  const comparison = await post({ evidence:'original', compareTo:'pending', role:'quality' });
  assert.deepEqual(await comparison.json(), await loadExample('comparison'));
});
