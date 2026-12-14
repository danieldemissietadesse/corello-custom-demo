// All records in the initial graph belong to the fictional IM-042 shop job.
const seed = [
  {
    id: 'im-042', type: 'part', label: 'Open impeller',
    summary: 'The aluminum impeller shared by the current job and its prior quote.',
    body: 'IM-042 is an open aluminum impeller. Its released drawing, job traveler, shift handoff, and earlier quotation all describe the same part.',
    meta: {part: 'IM-042', material: 'Aluminum', family: 'Open impeller'}
  },
  {
    id: 'job-1842', type: 'job', label: 'Job 1842',
    summary: 'The current production run for IM-042.',
    body: 'The shop is making IM-042 to Revision C on job 1842. The traveler records machining and deburring sign-offs. Final inspection is open.',
    meta: {job: '1842', part: 'IM-042', status: 'Final inspection open'}
  },
  {
    id: 'drawing-c', type: 'drawing', label: 'Drawing · Rev C',
    summary: 'Released drawing for the current impeller job.',
    body: 'Drawing IM-042, Revision C, is released for production. It supersedes Revision B and is the drawing called out by traveler 1842. Rev C adds a blade-edge photo at final inspection. The geometry and nominal dimensions are unchanged.',
    meta: {document: 'IM-042', revision: 'C', status: 'Released'}
  },
  {
    id: 'drawing-b', type: 'drawing', label: 'Drawing · Rev B',
    summary: 'Archived revision referenced by quote Q-118.',
    body: 'Drawing IM-042, Revision B, is retained with the historical quote. Revision C supersedes it on the current job.',
    meta: {document: 'IM-042', revision: 'B', status: 'Superseded'}
  },
  {
    id: 'traveler-1842', type: 'traveler', label: 'Traveler 1842',
    summary: 'Routing and sign-offs for the current production run.',
    body: 'Traveler 1842 specifies IM-042, Rev C. Machining and deburring are signed off. The final inspection sign-off is still open.',
    meta: {job: '1842', revision: 'C', machining: 'Signed off', deburring: 'Signed off', inspection: 'Awaiting sign-off'}
  },
  {
    id: 'note-07', type: 'note', label: 'Shift note 07',
    summary: 'A request for close-up photos at the shift handoff.',
    body: 'Please add a close-up of the blade edges to the inspection photos before this batch moves on.',
    meta: {shift: '02', job: '1842', origin: 'Sample handoff'}
  },
  {
    id: 'quote-118', type: 'quote', label: 'Quote Q-118',
    summary: 'Historical quotation for 24 impellers under Rev B.',
    body: 'Q-118 priced 24 impellers at $148 per piece on Revision B. The quoted total was $3,552. This quote is historical and does not set a price for Rev C.',
    meta: {quote: 'Q-118', quantity: '24', unitPrice: '148', currency: 'USD', revision: 'B'}
  },
  {
    id: 'inspection-1842', type: 'inspection', label: 'Final inspection',
    summary: 'The remaining inspection sign-off on job 1842.',
    body: 'Final inspection is awaiting sign-off. The outgoing shift requested a close-up of the blade edges with the inspection photos.',
    meta: {job: '1842', status: 'Awaiting sign-off', stage: 'Final inspection'}
  },
  {
    id: 'mill-04', type: 'machine', label: 'Mill 04',
    summary: 'Machining center assigned to the impeller run.',
    body: 'The traveler assigns the machining operation for job 1842 to Mill 04. Machining is recorded as signed off.',
    meta: {station: 'Mill 04', operation: 'Machining', assignment: 'Job 1842'}
  }
];

const links = [
  ['job-1842', 'im-042', 'produces'],
  ['im-042', 'drawing-c', 'has released drawing'],
  ['drawing-c', 'drawing-b', 'supersedes'],
  ['job-1842', 'traveler-1842', 'has traveler'],
  ['traveler-1842', 'drawing-c', 'requires'],
  ['traveler-1842', 'mill-04', 'routes to'],
  ['traveler-1842', 'inspection-1842', 'requires sign-off'],
  ['note-07', 'job-1842', 'records handoff for'],
  ['note-07', 'inspection-1842', 'requests evidence for'],
  ['quote-118', 'im-042', 'quotes'],
  ['quote-118', 'drawing-b', 'priced against']
].map(([from, to, label]) => ({from, to, label}));

const notePrefix = 'inspection.factory-demo.v1.note.';
const maxNotes = 80;
const maxTitle = 100;
const maxText = 4000;
const noteIdPattern = /^local-note-[a-f0-9-]{36}$/;
const seedIndex = new Map(seed.map(node => [node.id, node]));

function validNote(note, key) {
  return note && typeof note.id === 'string' && noteIdPattern.test(note.id) &&
    key === notePrefix + note.id && typeof note.title === 'string' &&
    note.title.trim().length > 0 && note.title.length <= maxTitle &&
    typeof note.text === 'string' && note.text.trim().length > 0 && note.text.length <= maxText &&
    seedIndex.get(note.partId)?.type === 'part' && seedIndex.get(note.jobId)?.type === 'job' &&
    typeof note.created === 'string' && Number.isFinite(Date.parse(note.created)) &&
    (note.relatedIds === undefined || (Array.isArray(note.relatedIds) && note.relatedIds.length <= 100 &&
      note.relatedIds.every(id => typeof id === 'string' && id.length <= 64)));
}

function noteKeys(storage) {
  return Array.from({length: storage.length}, (_, i) => storage.key(i))
    .filter(key => typeof key === 'string' && key.startsWith(notePrefix));
}

function readNotes() {
  try {
    const storage = globalThis.localStorage;
    const notes = [];
    for (const key of noteKeys(storage)) {
      let note;
      try {
        note = JSON.parse(storage.getItem(key));
      } catch {
        continue;
      }
      if (validNote(note, key)) notes.push(note);
    }
    return notes.sort((a, b) => a.created.localeCompare(b.created) || a.id.localeCompare(b.id));
  } catch {
    return [];
  }
}

function noteNode(note) {
  return {
    id: note.id, label: note.title, type: 'note', body: note.text,
    summary: note.text.length > 120 ? note.text.slice(0, 117).trimEnd() + '…' : note.text,
    meta: {origin: 'Browser note', created: note.created, job: seedIndex.get(note.jobId).meta.job, part: seedIndex.get(note.partId).meta.part}
  };
}

function normalized(value) {
  return String(value ?? '').toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Match on the original text so the inspection view can highlight exact source spans.
// These aliases are specific to the sample records. A bare job number is ambiguous.
const identifiers = [
  ['im-042', /\b(?:IM[\s\p{Pd}]*042|open\s+impeller)\b/giu],
  ['job-1842', /\bjob[\s#\p{Pd}]+1842\b/giu],
  ['drawing-c', /\b(?:(?:drawing[\s·\p{Pd}]+)?rev(?:ision)?[\s.\p{Pd}]+c|drawing[\s\p{Pd}]+c)\b/giu],
  ['drawing-b', /\b(?:(?:drawing[\s·\p{Pd}]+)?rev(?:ision)?[\s.\p{Pd}]+b|drawing[\s\p{Pd}]+b)\b/giu],
  ['quote-118', /\b(?:(?:quote\s+)?Q[\s\p{Pd}]*118|quote[\s#\p{Pd}]+118)\b/giu],
  ['traveler-1842', /\btravell?er[\s#\p{Pd}]+1842\b/giu],
  ['note-07', /\b(?:shift\s+)?note[\s#\p{Pd}]+0?7\b/giu],
  ['inspection-1842', /\b(?:final\s+inspection|inspection[\s#\p{Pd}]+1842)\b/giu],
  ['mill-04', /\bmill[\s#\p{Pd}]+0?4\b/giu]
];

export function extractReferences(text = '') {
  const spans = [];
  for (const [id, pattern] of identifiers) {
    for (const match of String(text).matchAll(pattern)) {
      spans.push({id, start: match.index, end: match.index + match[0].length});
    }
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const result = [];
  for (const span of spans) {
    if (!result.length || span.start >= result[result.length - 1].end) result.push(span);
  }
  return result;
}

export function getGraph() {
  const nodes = seed.map(node => ({...node, meta: {...node.meta}}));
  const edges = links.map(edge => ({...edge}));
  const notes = readNotes();
  nodes.push(...notes.map(noteNode));
  const knownIds = new Set(nodes.map(node => node.id));
  for (const note of notes) {
    edges.push({from: note.id, to: note.partId, label: 'describes part'});
    edges.push({from: note.id, to: note.jobId, label: 'logged against'});
    const references = new Set(note.relatedIds);
    for (const span of extractReferences(note.title + ' ' + note.text)) references.add(span.id);
    for (const id of references) {
      if (knownIds.has(id) && id !== note.id && id !== note.jobId && id !== note.partId) {
        edges.push({from: note.id, to: id, label: 'references'});
      }
    }
  }
  return {nodes, edges};
}

function adjacent(graph, id) {
  const index = new Map(graph.nodes.map(node => [node.id, node]));
  return graph.edges.filter(edge => edge.from === id || edge.to === id)
    .map(edge => ({node: index.get(edge.from === id ? edge.to : edge.from), edge}));
}

export function neighbors(id) {
  return adjacent(getGraph(), id);
}

export function addNote(values) {
  let {title, text, partId = 'im-042', jobId = 'job-1842', relatedIds = []} = values || {};
  if (typeof title !== 'string' || !title.trim() || typeof text !== 'string' || !text.trim()) {
    throw new Error('Enter a title and the text of your note.');
  }
  title = title.trim();
  text = text.trim();
  if (title.length > maxTitle || text.length > maxText) {
    throw new Error('Keep the title within 100 characters and the note within 4,000 characters.');
  }
  if (seedIndex.get(partId)?.type !== 'part' || seedIndex.get(jobId)?.type !== 'job' ||
      !links.some(edge => edge.from === jobId && edge.to === partId && edge.label === 'produces')) {
    throw new Error('Select a part and its matching job from the sample workspace.');
  }
  const notes = readNotes();
  if (notes.length >= maxNotes) throw new Error('This browser workspace holds up to 80 added notes.');
  const knownIds = new Set([...seedIndex.keys(), ...notes.map(note => note.id)]);
  if (!Array.isArray(relatedIds) || relatedIds.length > 100 || relatedIds.some(id => !knownIds.has(id))) {
    throw new Error('Select references from the connected records in this workspace.');
  }
  relatedIds = [...new Set(relatedIds)].filter(id => id !== partId && id !== jobId);
  const note = {id: 'local-note-' + globalThis.crypto.randomUUID(), title, text, partId, jobId, relatedIds,
    created: new Date().toISOString()};
  try {
    globalThis.localStorage.setItem(notePrefix + note.id, JSON.stringify(note));
  } catch {
    throw new Error('The browser could not save this note. Allow site storage or free up space and try again.');
  }
  return noteNode(note);
}

export function resetNotes() {
  try {
    const storage = globalThis.localStorage;
    for (const key of noteKeys(storage)) storage.removeItem(key);
  } catch {
    throw new Error('The browser could not clear this workspace’s saved notes.');
  }
}

