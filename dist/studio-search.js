// Offline passage retrieval. The index is fitted to the actual file locators on first use.
const passageIndexes = new WeakMap();
const noise = new Set(('a about above after again all also am an and any are as at be been before being both but by can cannot could did do does each either else for from get give go had has have having he her here him his how i if in into is it its just last let me more most my new next now of on once one only or other our out over please previous prior say see she should show since so some still such tell than that the their them then there these they this those through to too under us use very was we were what when where which who why will with would you your').split(' '));

// Each group represents a shop-floor concept, and lets ordinary phrasing match file terminology.
// Compound aliases are whole phrases, so "cost" cannot spuriously match "costume."
const conceptAliases = {
  quote: ['quote','quoted','quotation','price','priced','pricing','pricing sheet','charge','charged','charging','cost','costs','costing','estimate','estimated','bid','selling price','how much','dollars','budget'],
  unit: ['unit','unit price','per piece','per part','each part','apiece','per unit','per impeller','piece price','one piece','each'],
  breakdown: ['breakdown','break down','component','line item','itemized','itemise','itemize','show the math','math','calculation','work out','made up','cost split','price split','subtotals','their sum','sum of','cost composition','cost components'],
  quantity: ['quantity','qty','pieces','units','pcs','batch','lot','order size','how many','piece count','count','volume'],
  total: ['total','extended','extended price','subtotal','line total','all in','altogether','entire order','whole order','bottom line'],
  drawing: ['drawing','blueprint','print','technical drawing','engineering packet','design document','schematic','part drawing'],
  revision: ['revision','revised','rev','version','rework the drawing','amendment','release level','supersede','supersedes','superseded','revision history'],
  change: ['change','changed','changes','difference','different','differs','diff','delta','added','updated','update','compare','comparison','what is new','what is different','what is new in','versus','vs','modified'],
  geometry: ['geometry','geometric','dimensions','dimension','dimensionally','size','sizing','nominal','shape','profile','diameter','thickness','physical design','geometry change'],
  inspection: ['inspection','inspector','inspect','inspected','quality','qc','qa','checklist','quality check','final check','acceptance','verification'],
  blocker: ['blocked','blocking','blocker','hold','held','holding','holdup','hold up','holding up','pending','awaiting','missing','open','outstanding','incomplete','waiting','preventing','left to do','still needed','release gate'],
  signoff: ['signoff','sign off','sign offs','signed off','signatures','approval','approved','release','release to ship','close out','clearance','clear for release','authorize'],
  photo: ['photo','photos','photograph','photographs','photographic','picture','pictures','image','images','snapshot','close up','closeup','camera','visual evidence','photographic evidence'],
  handoff: ['handoff','hand off','handover','hand over','operator note','shift note','shift log','outgoing shift','incoming shift','next shift','pass down','message','operator request','outgoing crew','incoming crew','previous crew','last crew','last operator','next operator','shift team'],
  route: ['traveler','traveller','route sheet','routing','job card','routing slip','operation sequence','job traveler','production log','operation sheet'],
  machine: ['machine','machines','mill','station','equipment','work center','workcentre','machine center','machining center','machine tool','cnc'],
  machining: ['machining','machined','machine time','cut time','spindle time','cycle time'],
  deburr: ['deburr','deburring','deburred','edge finishing','burr removal'],
  material: ['material','metal','alloy','aluminium','aluminum','raw stock','raw material','made of','stock material'],
  alloyIdentity: ['metal','alloy','aluminium','aluminum','6061','alloy grade','material grade','made of','material specification'],
  date: ['date','dated','issued','issue date','when was','on what day','quotation date'],
  job: ['work order','wo','job','production order','shop order'],
  part: ['component id','part number','part','impeller','impellers'],
  complete: ['completed','complete','finished','done','signed off','completed operations','already done']
};

const aliasesByFirstWord = new Map();
for (const [concept, phrases] of Object.entries(conceptAliases)) {
  for (const phrase of phrases) {
    const terms = phrase.split(' ');
    if (!aliasesByFirstWord.has(terms[0])) aliasesByFirstWord.set(terms[0], []);
    aliasesByFirstWord.get(terms[0]).push({concept: '@' + concept, terms});
  }
}

function normalize(value) {
  return String(value ?? '').toLowerCase().normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/(?<=\d),(?=\d{3}\b)/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}
function increment(map, key, amount = 1) {
  map.set(key, (map.get(key) || 0) + amount);
}
function termCounts(value) {
  const words = normalize(value).split(/\s+/);
  const counts = new Map();
  const concepts = new Set();
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    if (word && !noise.has(word) && (word.length > 1 || /\d/.test(word))) {
      // Light plural folding retains meaningful operation names and identifiers.
      const stem = word.length > 4 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
      increment(counts, stem);
    }
    for (const match of aliasesByFirstWord.get(word) || []) {
      if (match.terms.every((term, offset) => words[i + offset] === term)) concepts.add(match.concept);
    }
    const next = words[i + 1];
    if (['revision','rev'].includes(word) && /^[a-z]$/.test(next || '')) increment(counts, '#rev-' + next, 2);
    if (['job','traveler','q','im','mill','note'].includes(word) && /^\d+$/.test(next || '')) {
      increment(counts, '#' + word + '-' + next, 2.5);
    }
  }
  for (const concept of concepts) increment(counts, concept, 1.6);
  return counts;
}

function dotSparse(a, b) {
  if (a.size > b.size) return dotSparse(b, a);
  let total = 0;
  for (const [term, weight] of a) total += weight * (b.get(term) || 0);
  return total;
}
function normalizedVector(counts, idf) {
  const vector = new Map();
  for (const [term, count] of counts) {
    if (idf.has(term)) vector.set(term, Math.log1p(count) * idf.get(term));
  }
  const length = Math.sqrt(dotSparse(vector, vector));
  if (length) for (const [term, weight] of vector) vector.set(term, weight / length);
  return vector;
}
function dot(a, b) {
  let sum = 0;
  for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
  return sum;
}

// Truncated SVD through eigenvectors of the document Gram matrix AᵀA.
// The small per-workspace basis captures terms that co-occur across different source records.
function latentBasis(vectors) {
  const count = vectors.length;
  if (count < 3 || count > 96) return [];
  const gram = vectors.map(a => vectors.map(b => dotSparse(a, b)));
  const basis = [];
  const rank = Math.min(8, Math.ceil(Math.sqrt(count)), count - 1);
  for (let k = 0; k < rank; k++) {
    let axis = gram.map((_, i) => 1 + Math.sin((k + 2) * (i + 1)) / 3);
    for (let iter = 0; iter < 24; iter++) {
      const next = gram.map(row => dot(row, axis));
      for (const prior of basis) {
        const along = dot(next, prior.axis);
        for (let j = 0; j < count; j++) next[j] -= along * prior.axis[j];
      }
      const norm = Math.sqrt(dot(next, next));
      if (norm < 1e-9) return basis;
      axis = next.map(x => x / norm);
    }
    const eigenvalue = dot(axis, gram.map(row => dot(row, axis)));
    if (eigenvalue < 1e-8) break;
    basis.push({axis, eigenvalue});
  }
  return basis;
}

function buildIndex(docs) {
  const records = [];
  const frequencies = new Map();
  for (const doc of docs) {
    for (const page of doc.pages || []) {
      if (!doc.id || !page.locator || !page.text) continue;
      const counts = termCounts(page.text);
      // Metadata disambiguates an explicit file request without drowning out the passage.
      for (const [term, amount] of termCounts([doc.title, doc.id, page.locator].join(' '))) {
        increment(counts, term, amount * .46);
      }
      for (const term of counts.keys()) increment(frequencies, term);
      records.push({id:doc.id, locator:page.locator, counts, length:Math.max(1, normalize(page.text).split(' ').length)});
    }
  }
  const n = records.length;
  const idf = new Map([...frequencies].map(([t, f]) => [t, Math.log1p((n - f + .5) / (f + .5))]));
  const vectors = records.map(record => normalizedVector(record.counts, idf));
  return {records, idf, vectors, basis:latentBasis(vectors), meanLength:records.reduce((t,r) => t + r.length, 0) / Math.max(1,n)};
}

export function rankEvidence(question, docs) {
  if (typeof question !== 'string' || !question.trim() || !Array.isArray(docs) || !docs.length) return [];
  let index = passageIndexes.get(docs);
  if (!index) { index = buildIndex(docs); passageIndexes.set(docs, index); }
  const query = termCounts(question.slice(0, 3000));
  const vector = normalizedVector(query, index.idf);
  if (!vector.size) return [];
  const cosines = index.vectors.map(passage => dotSparse(vector, passage));
  const components = index.basis.map(({axis, eigenvalue}) => dot(axis, cosines) / Math.sqrt(eigenvalue));
  const queryLength = Math.sqrt(dot(components, components));
  const results = index.records.map((record, i) => {
    let lexical = 0, possible = 0;
    for (const [term, queryWeight] of query) {
      const frequency = record.counts.get(term) || 0;
      const rarity = index.idf.get(term) || 0;
      const weight = rarity * Math.min(2.5, queryWeight);
      possible += weight;
      if (frequency) lexical += weight * frequency * 2.2 / (frequency + 1.2 * (.5 + .5 * record.length / index.meanLength));
    }
    if (!lexical) return null;
    const coordinates = index.basis.map(({axis, eigenvalue}) => axis[i] * Math.sqrt(eigenvalue));
    const length = Math.sqrt(dot(coordinates, coordinates));
    const latent = queryLength && length ? Math.max(0, dot(components, coordinates) / (queryLength * length)) : 0;
    const coverage = Math.min(1, lexical / Math.max(.01, possible));
    const score = .54 * coverage + .31 * cosines[i] + .15 * latent;
    return {id:record.id, locator:record.locator, score:Math.max(0, Math.min(1, score))};
  }).filter(Boolean).sort((a,b) => b.score - a.score);
  const cutoff = Math.max(.16, (results[0]?.score || 0) * .40);
  return results.filter(hit => hit.score >= cutoff).slice(0, 6);
}
