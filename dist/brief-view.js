import { createHandoffService, evidenceLabels, roles } from './handoff.js';

export function setupHandoff({ records, readChecklist, scenario, inspect, shortName, el, action, money, changeEvidence }) {
  const $ = id => document.getElementById(id);
  const service = createHandoffService(records, readChecklist);
  const live = document.documentElement.hasAttribute('data-local-api');
  const role = $('brief-role'), qty = $('brief-qty'), comparison = $('brief-compare');
  const result = $('brief-result'), details = $('api-panel');
  const params = new URLSearchParams(location.search);
  if (Object.hasOwn(roles, params.get('role'))) role.value = params.get('role');
  if (/^[1-9]\d{0,5}$/.test(params.get('quantity')) && +params.get('quantity') <= 100000) {
    qty.value = params.get('quantity');
  }
  for (const [id, label] of Object.entries(evidenceLabels)) {
    if (id !== scenario) comparison.add(new Option(label, id));
  }
  if (Object.hasOwn(evidenceLabels, params.get('compareTo')) && params.get('compareTo') !== scenario) {
    comparison.value = params.get('compareTo');
  }
  let version = 0;

  function card(brief, alternate = false) {
    const { inspection, evidence, steps, comparison } = brief;
    const section = el('article', undefined, 'brief-card');
    const label = el('p', (alternate ? 'Alternative' : 'Current') + ' · ' + evidenceLabels[evidence], 'brief-label');
    label.dataset.state = inspection.state;
    section.append(label, el('h2', inspection.title), el('p', inspection.text));
    if (alternate) {
      section.append(action('Open this inspection record', () => changeEvidence(evidence), 'ink-btn'));
      return section;
    }
    const citation = source => action(shortName(source.id) + ' · ' + source.locator,
      () => inspect(source.id, source.locator, true), 'source-chip');
    const chips = el('div', undefined, 'sources');
    for (const ref of inspection.citations) chips.append(citation(ref));
    section.append(chips);
    if (comparison) {
      const total = el('p', 'Rev B comparison · ' + comparison.quantity + ' × ' + money(comparison.unitPrice), 'brief-total');
      total.append(el('strong', money(comparison.total)), 'A new quote needs review.');
      section.append(total);
    }
    const list = el('ol');
    list.setAttribute('aria-label', roles[brief.role] + ' tasks');
    for (const step of steps) {
      const item = el('li', step.task);
      item.append(citation(step.source));
      list.append(item);
    }
    section.append(list);
    return section;
  }

  async function render() {
    const token = ++version;
    const isEstimate = role.value === 'estimator';
    $('brief-qty-label').hidden = !isEstimate;
    qty.disabled = !isEstimate;
    details.hidden = true;
    if (isEstimate && !qty.validity.valid) {
      result.textContent = 'Enter a whole quantity from 1 to 100,000.';
      return;
    }
    const input = { evidence: scenario, role: role.value };
    if (isEstimate) input.quantity = qty.valueAsNumber;
    const compare = !!comparison.value;
    if (compare) input.compareTo = comparison.value;
    const operation = compare ? 'compare' : 'handoff';
    const path = '/api/v1/jobs/1842/' + operation + (compare ? '' : '?' + new URLSearchParams(input));
    const method = compare ? 'POST' : 'GET';
    result.textContent = 'Reading job records…';
    try {
      let response;
      if (live) {
        const res = await fetch(path, compare ? {
          method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input)
        } : {});
        if (!res.ok) throw Error('Handoff unavailable');
        response = await res.json();
      } else {
        response = await service[operation](input);
      }
      if (token !== version) return;
      const current = compare ? response.current : response;
      result.replaceChildren(card(current));
      if (compare) {
        result.append(el('p', response.statusChanged
          ? current.inspection.title + ' → ' + response.alternate.inspection.title
          : 'The inspection status stays the same.', 'brief-change'), card(response.alternate, true));
      }
      $('brief-mode').textContent = live
        ? 'This request ran on the local demo server. Only sample job selections are sent.'
        : 'This edition runs the same rules in your browser. The request below shows how to call the local demo server.';
      $('brief-request').textContent = method + ' ' + path +
        (compare ? '\nContent-Type: application/json\n\n' + JSON.stringify(input, null, 2) : '');
      $('brief-response').textContent = JSON.stringify(response, null, 2);
      details.hidden = false;
    } catch {
      if (token === version) result.textContent = 'The job records are unavailable. Reload the demo before making a decision.';
    }
  }

  $('brief-download').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([$('brief-response').textContent], { type: 'application/json' }));
    a.download = 'job-1842-' + role.value + '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('brief-form').onsubmit = e => e.preventDefault();
  role.onchange = comparison.onchange = qty.oninput = render;
  return render;
}
