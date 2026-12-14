// Shared by the static page, portable HTML and loopback HTTP service.
// Only the prepared job packet can influence the handoff.
import { evaluateRelease, filenames, snapshot } from './release.js';

export const roles = Object.freeze({
  operator: 'Operator',
  quality: 'Quality desk',
  estimator: 'Estimator'
});

export const evidenceLabels = Object.freeze({
  original: 'Missing photo', pending: 'Photo attached', cleared: 'Quality signed',
  conflict: 'Records conflict', unknown: 'Missing record'
});

const instructions = {
  held: ['Photo required', 'Flag the missing blade-edge photo for Quality.',
    'Attach the blade-edge close-up to operation 30 before signing.'],
  pending: ['Review required', 'Leave this lot with Quality for review.',
    'Check photo PH-1842-C and record the final decision.'],
  cleared: ['Inspection cleared', 'Pass the signed inspection record to dispatch for a separate decision.',
    'Keep PH-1842-C and QA-1842-C together in the job packet.'],
  conflict: ['Conflicting records', 'Keep the lot on hold and flag the conflicting records.',
    'Reconcile the signature with the missing photo before proceeding.'],
  unknown: ['Incomplete record', 'Pause the handoff and request a complete inspection record.',
    'Recover the current checklist and verify the final row for this job.']
};

export class RequestError extends Error {}

function checkOptions(params, compare) {
  const fields = ['evidence', 'role', 'quantity', ...(compare ? ['compareTo'] : [])];
  if (!params || typeof params !== 'object' || Array.isArray(params) ||
      Object.keys(params).some(k => !fields.includes(k))) {
    throw new RequestError('Use only ' + fields.join(', ') + '.');
  }
  const { evidence = 'original', role = 'operator', quantity = 36, compareTo } = params;
  if (typeof evidence !== 'string' || !Object.hasOwn(filenames, evidence)) {
    throw new RequestError('Choose a known inspection record.');
  }
  if (typeof role !== 'string' || !Object.hasOwn(roles, role)) {
    throw new RequestError('Choose operator, quality or estimator.');
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100000) {
    throw new RequestError('Enter a whole quantity from 1 to 100,000.');
  }
  if (compare && (typeof compareTo !== 'string' || !Object.hasOwn(filenames, compareTo) || compareTo === evidence)) {
    throw new RequestError('Choose a different inspection record to compare.');
  }
  return { evidence, role, quantity, compareTo };
}

function brief(records, csv, evidence, role, quantity) {
  const packet = snapshot(records, evidence, csv);
  const { state, text, citations } = evaluateRelease(packet);
  const [title, operator, quality] = instructions[state];
  const job = packet.find(d => d.id === 'traveler-1842');
  const rate = packet.find(d => d.id === 'quote-118')?.fields;
  if (!job?.fields?.targetQuantity || !Number.isFinite(rate?.unitPrice) || rate.currency !== 'USD') {
    throw new Error('The job packet is incomplete.');
  }
  const step = (task, id, locator) => {
    if (!packet.some(d => d.id === id && d.pages.some(p => p.locator === locator))) {
      throw new Error('The handoff needs a source.');
    }
    return { task, source: { id, locator } };
  };
  const revision = step('Use revision C. The change adds a photo requirement and keeps the same dimensions.', 'drawing-c', 'Page 2');
  const rows = packet.find(d => d.id === 'inspection-1842').pages;
  const finalCheck = role === 'quality' ? quality : operator;
  const steps = [];
  if (role === 'estimator') {
    steps.push(step('Use the previous unit price only as a comparison.', 'quote-118', 'Quote!A11:D17'),
      step('Review the added photo work before issuing a revision C quote.', 'drawing-c', 'Page 2'));
  } else {
    const first = role === 'quality' ? revision :
      step('Verify the Mill 04 handoff against the traveler before moving the lot.', 'note-07', 'Lines 1–5');
    steps.push(first);
    if (rows.length) {
      const target = state === 'held' || state === 'unknown' ? rows[0] : rows.at(-1);
      steps.push(step(finalCheck, 'inspection-1842', target.locator));
    } else {
      steps.push(step(finalCheck, 'traveler-1842', 'Page 1'));
    }
  }
  return {
    job: '1842', part: 'IM-042', revision: 'C', lot: job.fields.targetQuantity,
    evidence, role, inspection: { state, title, text, citations }, steps,
    ...(role === 'estimator' ? { comparison: {
      reference: 'Q-118', revision: rate.revision, currency: rate.currency,
      unitPrice: rate.unitPrice, quantity, total: rate.unitPrice * quantity, approvedQuote: false
    }} : {}),
    dispatchAuthorized: false
  };
}

export function createHandoffService(records, readChecklist) {
  async function load(evidence, role, quantity) {
    return brief(records, await readChecklist(filenames[evidence]), evidence, role, quantity);
  }
  return {
    async handoff(params) {
      const { evidence, role, quantity } = checkOptions(params, false);
      return load(evidence, role, quantity);
    },
    async compare(params) {
      const { evidence, role, quantity, compareTo } = checkOptions(params, true);
      const [current, alternate] = await Promise.all([
        load(evidence, role, quantity), load(compareTo, role, quantity)
      ]);
      return { current, alternate, statusChanged: current.inspection.state !== alternate.inspection.state };
    }
  };
}
