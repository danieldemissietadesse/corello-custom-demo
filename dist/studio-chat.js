import {evaluateRelease} from './release.js';
// The chat reads the same manifest and locators as the source viewer. All amounts
// in estimates are either evidenced workbook fields or explicit user assumptions.
const IDs = { drawing: 'drawing-c', traveler: 'traveler-1842', quote: 'quote-118', inspection: 'inspection-1842', note: 'note-07' };
const prompts = {
  overview: 'Give me a job briefing.',
  cost: 'Can we reuse the last quote?',
  change: 'What changed between Rev B and Rev C?',
  estimate: 'What about 36 units?',
  breakdown: 'Show the math.',
  release: 'Can we release this lot?',
  instruction: 'What does the next shift need to do?',
  evidence: 'Show me the evidence.'
};
const money = value => new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD',
  minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2}).format(value);
const count = value => new Intl.NumberFormat('en-US').format(value);
const normalize = value => String(value || '').toLowerCase().normalize('NFKC').replace(/[‐‑‒–—−]/g,'-').replace(/[’‘]/g,"'").replace(/\s+/g,' ').trim();
const clean = value => String(value || '').replace(/\s+/g,' ').trim();
const contentWords = text => normalize(text).match(/[a-z0-9]+/g) || [];
const stops = new Set(('a an about all and any are as at be before can did do does file files for from give had has have help how i in is it its job kind like me my of on or our please record records say says see shop show some tell that the their these this those through to us was we were what when which who why will with would you your').split(' '));
function signals(text) { return [...new Set(contentWords(text).filter(t => t.length > 1 && !stops.has(t)))]; }
function sameRef(a,b) { return a?.id === b?.id && a?.locator === b?.locator; }
function result(text, sources = [], suggestions = []) {
  const citations = [];
  for (const ref of sources) if (ref && !citations.some(x=>sameRef(x,ref))) citations.push({id:ref.id,locator:ref.locator});
  return {text, citations:citations.slice(0,6), followUps:[...new Set(suggestions)].slice(0,3)};
}
function documentPages(docs) {
  return docs.flatMap(doc => (Array.isArray(doc.pages) ? doc.pages : []).map(page => ({
    id:doc.id, title:doc.title || doc.filename, locator:page.locator, text:page.text, norm:normalize(page.text), doc
  }))).filter(page => page.id && page.locator && typeof page.text === 'string' && page.text.trim());
}
function bestPage(pages,id,terms=[]) {
  return pages.filter(p=>p.id===id).map(p=>({p,hits:terms.filter(re=>re.test(p.norm)).length}))
    .sort((a,b)=>b.hits-a.hits)[0]?.p;
}
function segments(text) {
  return String(text).split(/\n+|(?<=[.!?])\s+(?=[A-Z0-9])/).map(clean).filter(Boolean);
}
function excerpt(page, query = '', max = 230) {
  const parts = segments(page.text);
  const terms = signals(query);
  const chosen = parts.map((text,i)=>({i, hits:terms.reduce((v,t)=>v + (normalize(text).includes(t) ? 1 : 0),0)}))
    .sort((a,b)=>b.hits-a.hits || a.i-b.i)[0]?.i || 0;
  let text = parts[chosen] || '';
  if (text.length < 90 && parts[chosen+1]) text += ' ' + parts[chosen+1];
  if (text.length > max) text = text.slice(0,max).replace(/\s+\S*$/,'') + '…';
  return text;
}
function knownDocumentIds(query) {
  const patterns = [
    [IDs.drawing,/\b(drawing|rev(?:ision)? packet|engineering packet|geometry)\b/],
    [IDs.traveler,/\b(travell?er|routing sheet|production order)\b/],
    [IDs.quote,/\b(quote|quotation|q[- ]?118|workbook|spreadsheet|xlsx)\b/],
    [IDs.inspection,/\b(inspection|csv|checklist|release log)\b/],
    [IDs.note,/\b(shift note|operator note|handoff note|shift[- ]?07|note[- ]?07)\b/]
  ];
  return patterns.filter(([,re])=>re.test(query)).map(([id])=>id);
}
function sourceLookup(question, pages, extra, restrict) {
  const allowed = restrict?.length ? pages.filter(p=>restrict.includes(p.id)) : pages;
  const terms = signals(question);
  const tokensFor = p => new Set(contentWords(p.title+' '+p.text+' '+p.locator));
  const indexed = allowed.map(p=>({p,tokens:tokensFor(p)}));
  return indexed.map(({p,tokens})=>{
    let score = 0, hits = 0;
    for(const term of terms) {
      if(!tokens.has(term)) continue;
      hits++;
      const frequency=indexed.filter(doc=>doc.tokens.has(term)).length;
      score += 1 + Math.log((indexed.length+1)/(frequency+1));
    }
    const hint = extra.find(item=>sameRef(item,p));
    return {p,hits,score:score + (hint ? Math.min(1, Number(hint.score)||0) : 0)};
  }).filter(row=>row.hits && (restrict?.length || row.hits>=Math.max(1,Math.ceil(terms.length*.45))))
    .sort((a,b)=>b.score-a.score);
}
function qtyFrom(question) {
  const s = normalize(question).replace(/\b(thirty-six|thirty six)\b/g,'36').replace(/\b(twenty-four|twenty four)\b/g,'24');
  const qty = s.match(/(?:\bqty\.?|\bquantity|\blot of|\bbatch of|\border of|\border size|\brun of)\s*(?:of|is|=|:)?\s*(\d[\d,]*)\b/) ||
    s.match(/\b(\d[\d,]*)\s*(?:units?|pieces?|pcs|impellers?|parts?|items?)\b/) ||
    s.match(/\b(?:what about|how about|estimate for|quote for|cost for|total for|make it|use|instead of that use|if we (?:make|need|order))\s+(\d[\d,]*)\b/) ||
    s.match(/^(\d[\d,]*)[?.!]?$/);
  if (!qty) return null;
  const n=Number(qty[1].replaceAll(',',''));
  return Number.isSafeInteger(n) && n>0 && n<=1000000 ? n : null;
}
function explicitUnitPrice(question) {
  const m=normalize(question).match(/(?:\bat\s+\$|\bunit price (?:of |is |to )?\$|\buse \$)(\d[\d,]*(?:\.\d{1,2})?)\b/) ||
    normalize(question).match(/\$(\d[\d,]*(?:\.\d{1,2})?)\s*(?:each|per (?:unit|piece|part)|a (?:piece|unit))/);
  return m ? Number(m[1].replaceAll(',','')) : null;
}
function projected(history) {
  // Carry user-entered assumptions through consecutive turns about an estimate.
  const previous = [...history].reverse();
  const latest = previous.find(m=>m.role==='assistant' && m.citations?.length);
  // The rendered estimate retains the effective quantity after relative requests such as “double it.”
  const computed = latest?.citations?.some(c=>c.id===IDs.quote) && latest.text.match(/([\d,]+) × \$([\d,]+(?:\.\d{1,2})?)/);
  if (computed) return {qty:Number(computed[1].replaceAll(',','')), unit:asNumber(computed[2])};
  let qty=null, unit=null;
  for (const m of previous) {
    if(m.role==='assistant' && m.citations?.length && !m.citations.some(c=>c.id===IDs.quote)) break;
    if(m.role!=='user') continue;
    if(qty===null) qty=qtyFrom(m.text);
    if(unit===null) unit=explicitUnitPrice(m.text);
    if(qty!==null && unit!==null) break;
  }
  return {qty,unit};
}
function asNumber(value) {
  if (value === null || value === undefined || value==='') return null;
  const parsed = Number(String(value).replace(/[$,]/g,''));
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}
function factsFrom(docs,pages) {
  const quote=docs.find(d=>d.id===IDs.quote), traveler=docs.find(d=>d.id===IDs.traveler);
  const quoteText=pages.filter(p=>p.id===IDs.quote).map(p=>p.text).join('\n');
  const travelerText=pages.filter(p=>p.id===IDs.traveler).map(p=>p.text).join('\n');
  function fact(key,text,expressions,typed) {
    const value=asNumber(typed?.[key]);
    if(value!==null) return value;
    for (const pattern of expressions) { const m=text.match(pattern); if(m) return asNumber(m[1]); }
    return null;
  }
  const m='([0-9][0-9,]*(?:\\.\\d{1,2})?)';
  function dollarAfter(label) { return new RegExp('\\b(?:'+label+')[^\\n$]{0,45}?\\$\\s*'+m,'i'); }
  const amount=(name,labels)=>fact(name,quoteText,[dollarAfter(labels)],quote?.fields);
  return {
    quantity:fact('quantity',quoteText,[/(?:quoted |order )?(?:quantity|lot size)\s*[:|=]?\s*(\d[\d,]*)/i,/(\d+)\s*(?:pcs|units|impellers|pieces)/i],quote?.fields),
    unit:amount('unitPrice','unit price|price per unit|unit total|quoted unit price|total per piece'),
    machining:amount('machining','machining'), material:amount('material','material'), inspection:amount('inspection','inspection'),
    target:fact('targetQuantity',travelerText,[/(?:target (?:lot|quantity)|lot size|production qty|target qty)\s*(?:size)?\s*[:|=]?\s*(\d+)/i,/(\d+)\s*(?:pcs|units|impellers|pieces)/i],traveler?.fields)
  };
}

export function answerMessage(question, history = [], docs = [], extraEvidence = []) {
  const q=normalize(question).replace(/[?!.]+$/, '');
  const pages=documentPages(Array.isArray(docs)?docs:[]);
  const turns=Array.isArray(history)?history.filter(m=>m && typeof m.text==='string'):[];
  const hints=Array.isArray(extraEvidence)?extraEvidence:[];
  const last=[...turns].reverse().find(m=>m.role==='assistant' && m.citations?.length);
  const prior=(last?.citations||[]).map(ref=>pages.find(p=>sameRef(p,ref))).filter(Boolean);
  const quoteContext=prior[0]?.id===IDs.quote;
  const quoteSummary=bestPage(pages,IDs.quote,[/rev(?:ision)?\.? b\b/,/\bquantity\b/,/may|2026/]);
  const costs=bestPage(pages,IDs.quote,[/\bmachining\b/,/\bmaterial\b/,/\binspection\b/,/148/]);
  const release=bestPage(pages,IDs.inspection,[/release/,/hold|open|pending|await/]);
  const check=bestPage(pages,IDs.inspection,[/blade/,/photo/,/open|pending|await|missing/]);
  const revision=bestPage(pages,IDs.drawing,[/blade/,/photo/,/geometry/,/change notice/,/ec-17/]);
  const drawing=bestPage(pages,IDs.drawing,[/released|current/,/6061/,/millimet|dimensions/]);
  const traveler=bestPage(pages,IDs.traveler);
  const handoff=bestPage(pages,IDs.note,[/blade/,/photo/,/next|handoff|attach/]);
  const decision=evaluateRelease(docs);
  const defaults=[prompts.cost,prompts.change,prompts.release];
  const unavailable=()=>result('I couldn’t establish that from the files in this workspace. I can trace the drawing change, the historical quote, or the inspection hold to their sources.',[],defaults);
  if(!q || /^((hi|hey|hello|good (morning|evening)|thanks|thank you|ok|okay|help)[!. ]*)+$/.test(q) || /what can (?:i ask|you do)|how (?:does (?:this|it) work|do i start)/.test(q)) {
    return result('I can walk you through job 1842. Ask about the drawing change, the quote, or what the next shift needs to finish. You can open the evidence behind each answer.',[],defaults);
  }
  if(!pages.length) return result('The job files are unavailable. Reload the workspace to load its source pack.',[],[]);
  if(q.length>3000) return result('Send one question about the job at a time so I can trace it to a source.',[],defaults);

  // Keep the scope tied to the sample order when the user names a different record.
  const foreign=[...q.matchAll(/\b(job|travell?er|im[- ]?|q[- ]?)[ #:-]*(\d+)\b/g)]
    .some(([,kind,id])=>id!==(kind.startsWith('im')?'042':kind.trim().startsWith('q')?'118':'1842'));
  if(foreign && !pages.some(p=>signals(q).some(t=>/^(?:\d{3,})$/.test(t) && !['1842','118','042'].includes(t) && p.norm.includes(t)))) return unavailable();
  const named=knownDocumentIds(q);
  if(/(?:list|what|which|show|see|available|download).*(?:source files|documents|files (?:are |do )?(?:available|included|in|you)|files\??$)|^source pack\b/.test(q) && !/support|prove|back up|used|that|your answer/.test(q)) {
    const available=docs.filter(d=>d.pages?.length);
    return result('The workspace includes '+available.length+' source files. Select a citation to inspect the record and download its original.\n\n'+available.map(d=>'• '+d.title+' ('+d.format+')').join('\n'),available.map(d=>bestPage(pages,d.id)),defaults);
  }
  const availableNotes=pages.filter(page=>page.id.startsWith('local-note-'));
  if(availableNotes.length && !/\b(ship|release|inspection|approve|quality|hold|sign[- ]?off)\b/.test(q)) {
    const hits=sourceLookup(q,availableNotes,hints);
    const uniqueTerm=signals(q).some(term=>availableNotes.some(page=>contentWords(page.title+' '+page.text).includes(term))
      && !pages.some(page=>!page.id.startsWith('local-note-') && contentWords(page.title+' '+page.text).includes(term)));
    if(uniqueTerm && hits.length) {
      const p=hits[0].p;
      return result(p.title+' records, “'+excerpt(p,q,360)+'”',[p],[prompts.evidence,prompts.overview]);
    }
  }

  const evidenceRequest=/show (?:me )?(?:(?:the|your) )?(?:evidence|sources?|proof)|how do you know|where (?:is that|did (?:you|that)|does it say|can i (?:see|verify))|(?:cite|back up|verify|prove) (?:it|that|your answer)|which (?:file|source|record) (?:says|supports|shows|backs)|where'?s (?:the )?(?:evidence|source)|^sources?\??$/.test(q);
  if(evidenceRequest && prior.length && !named.length) {
    const refs=prior.slice(0,3);
    return result(refs.map(p=>p.title+' · '+p.locator+'\n“'+excerpt(p,last.text,190)+'”').join('\n\n'),refs,defaults);
  }

  const evidenceSummary=/tell me about (?:the |this )?(?:job|order|lot)|what (?:is|are|am i) (?:going on|we (?:looking at|making)|looking at)|what is (?:this|the) (?:job|order) (?:about|for)|^job (?:1842|overview)$|\b(?:summari[sz]e|summary|overview|briefing|recap|catch me up|walk me through|give me the rundown)\b/.test(q);
  if(evidenceSummary && !named.length && traveler && revision && check) {
    return result('Job 1842 is the current run of open impeller IM-042. The traveler calls for Revision C. It adds a blade-edge photograph at final inspection. Machining and deburring are signed off. '+decision.text,[traveler,revision,...decision.citations],defaults);
  }
  if(/\b(?:subscription|weather|stock market|revenue|salary|api key|capital of|joke|poem|bitcoin|credit card)\b/.test(q)) return unavailable();

  const f=factsFrom(docs,pages);
  const asksQuote=/\b(?:inspection|material|machining) allowance\b|\b(quot(?:e|es|ed|ing|ation)|re[- ]?quote|cost(?:s|ing)?|price(?:s|d)?|pricing|estimate|charge|worth|budget|dollars?|q[- ]?118|unit rate|how much|subtotal|breakdown|show the math|show your work|do the math|calculate|what.?s the total)\b/.test(q);
  const math=/\b(math|formula|breakdown|break (?:it|that|this|the (?:price|cost|total)) down|components?|itemi[sz]e|per piece|per unit|per part|unit cost|unit price|show your work|add up|calculated|calculation)\b/.test(q);
  const quantity=qtyFrom(q);
  const priorAssumptions=projected(turns);
  const explicitRate=explicitUnitPrice(q);
  const wantsProductionQty=/\b(?:target|current|production|planned|this (?:job|run|lot)|job 1842)\b/.test(q) && /\b(?:quantity|qty|lot|how many|size|units?|pieces?)\b/.test(q);
  const when=/\b(when|date|dated|issued)\b/.test(q);
  const dateId=named.length===1 ? named[0] : quoteContext && /^(when|when was (?:it|that)|what date|what was the date)$/.test(q) ? IDs.quote : null;
  const datePage=dateId && when ? bestPage(pages,dateId,[/\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\b|2026[-/]/]) : null;
  if(datePage) {
    const match=datePage.text.match(/\b(?:\d{1,2}\s+(?:Jan\w*|Feb\w*|Mar\w*|Apr\w*|May|Jun\w*|Jul\w*|Aug\w*|Sep\w*|Oct\w*|Nov\w*|Dec\w*)\s+20\d\d|20\d\d[-/]\d{2}[-/]\d{2}|(?:May|June|July)\s+\d{1,2},?\s+20\d\d)\b/i);
    if(match && (dateId===IDs.quote || /issue date|dated|drawing date/.test(q))) return result(datePage.title+' shows '+match[0]+'.',[datePage],[prompts.cost,prompts.change]);
  }
  if(wantsProductionQty && !asksQuote && !math && f.target!==null && traveler) {
    return result('The current job traveler lists a target lot of '+count(f.target)+' impellers on job 1842.'+(quoteSummary && f.quantity!==null?' Q-118 covered '+count(f.quantity)+' on the earlier revision.':''),[traveler,quoteSummary],[prompts.estimate,prompts.change]);
  }
  const missingCommercial=/\b(?:profit|margin|markup|discount|tax|freight|shipping|delivery|lead time|customer|buyer|approved by|annual|warranty)\b/.test(q);
  const isEstimate=quantity!==null || (quoteContext && /\b(instead|double|twice|same quantity|same number|that many|this many|the current lot|how much (?:more|less)|difference|total for (?:those|that))\b/.test(q));
  const inQuote=asksQuote || isEstimate || (quoteContext && /\b(math|rate|total|break it down|per unit|per piece|same price|reuse it|why (?:is|was) that|explain that|how many were there)\b/.test(q));
  const invalidQty = q.match(/(?:^|[^\w$.,-])(-?\d[\d,]*(?:\.\d+)?)\s*(?:units?|pieces?|pcs|impellers?|parts?)\b/);
  if(invalidQty && (!Number.isSafeInteger(Number(invalidQty[1].replaceAll(',',''))) || Number(invalidQty[1].replaceAll(',',''))<1 || Number(invalidQty[1].replaceAll(',',''))>1000000)) {
    return result('Enter a whole-number lot size from 1 to 1,000,000 to calculate an estimate at the historical unit rate.',[],[prompts.estimate]);
  }
  if(inQuote && !when && !/\b(who|whose|weight|weigh|torque|speed|diameter|mass)\b/.test(q) && !missingCommercial && costs && quoteSummary && f.unit!==null && f.quantity!==null) {
    const original=money(f.quantity*f.unit);
    const costLine=/\b(machining|machine time|material|inspection)\b/.exec(q);
    if(costLine && !/\b(?:all|total|overall|changes?|review|assumptions?|carry|reuse|breakdown)\b/.test(q) && /cost|allowance|per (?:unit|part|piece)|how much|rate for|price (?:for|of)/.test(q)) {
      const key=costLine[1]==='machine time'?'machining':costLine[1];
      if(f[key]!==null) return result('Q-118 allows '+money(f[key])+' per impeller for '+key+' on Rev B. The full unit price was '+money(f.unit)+'.',[costs,quoteSummary],[prompts.breakdown,prompts.estimate]);
    }
    const currentLot=/current (?:lot|job|run|order)|whole (?:lot|batch|order)|this (?:lot|order)|target (?:lot|quantity)|all of (?:them|these)/.test(q);
    let qty=quantity ?? (currentLot ? f.target : priorAssumptions.qty) ?? f.quantity;
    if(/\b(?:double|twice)\b/.test(q) && quantity===null) qty*=2;
    const unit=explicitRate ?? (isEstimate || math ? priorAssumptions.unit : null) ?? f.unit;
    const customRate=unit!==f.unit;
    const compare=/\b(?:difference|more than|how much (?:more|less)|compare|increase)\b/.test(q);
    const subtotal=qty*unit,delta=subtotal-f.quantity*f.unit;
    const quoteRefs=[costs,quoteSummary];
    if(math && !customRate && [f.machining,f.material,f.inspection].every(v=>v!==null)) {
      const estimate=qty!==f.quantity;
      return result(money(f.machining)+' machining + '+money(f.material)+' material + '+money(f.inspection)+' inspection = '+money(f.unit)+' per impeller.\n\n'+count(qty)+' × '+money(unit)+' = '+money(subtotal)+'. '+(estimate?'That is a planning estimate at the historic rate. Review the new Rev C inspection requirement before issuing a quote.':'That matches the historical Rev B quote.'),[...quoteRefs,...(estimate?[revision]:[])],[prompts.change,prompts.release]);
    }
    if(isEstimate || customRate || math || currentLot && (asksQuote && /cost|total|price/.test(q))) {
      const text='At '+money(unit)+' per impeller, '+count(qty)+' units come to '+money(subtotal)+' ('+count(qty)+' × '+money(unit)+').';
      const detail=customRate?'This uses your assumed unit price. Q-118 records '+money(f.unit)+' each on Rev B.':'The unit rate comes from Q-118 on Rev B.';
      return result(text+' '+detail+(compare?' The difference from the historical '+original+' total is '+money(Math.abs(delta))+' '+(delta>=0?'higher.':'lower.'):'')+' Treat this as a planning estimate until the Rev C inspection change is reviewed.',[...quoteRefs,revision,...(currentLot?[traveler]:[])],[prompts.breakdown,prompts.change,prompts.evidence]);
    }
    return result('Q-118 priced '+count(f.quantity)+' Rev B impellers at '+money(f.unit)+' each, for '+original+'. Use it as a starting point. The current job calls for Rev C, which adds an inspection photo. Confirm the inspection allowance before issuing a repeat quote.',[...quoteRefs,revision,traveler],[prompts.estimate,prompts.breakdown,prompts.change]);
  }

  const asksUnavailableSpec=/\b(?:exact|what (?:are|is)|give me|provide|how (?:wide|big|thick|long))\b.*\b(?:dimensions?|diameter|thickness|tolerances?|width|length|weight|torque|rpm)\b/.test(q) && !/chang|different|same|unchanged/.test(q);
  if(asksUnavailableSpec && drawing) return result('The revision packet confirms that the nominal geometry is unchanged. It does not specify the requested measurement.',[drawing,revision],[prompts.change,prompts.evidence]);
  const commercialGap=missingCommercial || /\b(?:delivery|shipment date|ship date|deadline|due date|due by|expected (?:to )?(?:ship|arrive)|eta|customer|buyer|purchase order|supplier|vendor|invoice|payment terms|profit|sales tax|revenue|freight|address|email|phone|serial number|surface finish|coating|tolerance value)\b/.test(q);
  if(commercialGap || /\b(ship|shipping|deliver|finish|release)\b.*\b(when|by (?:monday|tuesday|wednesday|thursday|friday|tomorrow|today)|how (?:soon|long))\b/.test(q)
      || /\bwhen (?:will|can|does|is|do).*(?:ship|release|deliver|finish|ready)\b/.test(q)) {
    return result('The sample files don’t establish that detail.'+(release && /ship|release|deadline|deliver/.test(q)?' '+decision.text:''),release && /ship|release|deadline|deliver/.test(q)?[release]:[],defaults);
  }
  if(/\bwho\b|\bowner\b|\bwhose\b|\bby whom\b/.test(q)) {
    if(/\b(approv\w*|sign\w*|issu\w*)\b/.test(q) && /\b(order|quote|quotation|drawing|revision)\b/.test(q) && !/machining|deburring|quality|handoff/.test(q)) return unavailable();
    if(/machining|deburr|op(?:eration)?\s*(?:10|20)\b/.test(q) && traveler) {
      const matches=[...traveler.text.matchAll(/operation (10 machining|20 deburring) was signed off by ([A-Z]\.\s*[A-Z][a-z]+)/gi)];
      if(matches.length) return result(matches.filter(m=>q.includes('machining') && !q.includes('deburr') ? m[1].includes('machining') : q.includes('deburr') && !q.includes('machining') ? m[1].includes('deburr') : true).map(m=>m[2]+' signed off operation '+m[1]+'.').join(' '),[traveler],[prompts.release,prompts.instruction]);
    }
    if(/note|shift|handoff|recorded/.test(q) && handoff) {
      const author=handoff.text.match(/recorded by ([A-Z]\.\s*[A-Z][a-z]+)/i);
      if(author) return result(author[1]+' recorded the shift handoff. The original note asked the next shift to attach the blade-edge photo.',[handoff],[prompts.release]);
    }
    if(/inspection|release|quality|sign(?:ed)?[- ]?off|photo|image|picture/.test(q) && release) {
      return result('The quality desk owns the final inspection sign-off. '+decision.text,decision.citations,[prompts.instruction,prompts.evidence]);
    }
    return unavailable();
  }
  const revisionContext=prior[0]?.id===IDs.drawing;
  const currentRevision=/\b(revision|rev\.? [bc]|drawing|supersed\w*|ec-17|blueprint|design change|change notice|geometry|geometrical|dimensions?|geometric|shape|redesign)\b/.test(q);
  const asksChange=/\b(what(?:'s| is)? changed|what changed|what.?s (?:new|different)|what (?:is|was) different|how (?:was|is) it different|what changed between|change from|revision change|previous (?:revision|version)|difference between|what did .* change)\b/.test(q);
  if((currentRevision || asksChange || revisionContext && /\b(same|different|unchanged|why|details|what about (?:b|c)|which one)\b/.test(q)) && revision && !/machin(?:e|ed|ing)|material|alloy|made (?:of|from)|inspection (?:status|signed|owner)|who/.test(q)) {
    if(when && /change|effect|ec-17|rev(?:ision)? c/.test(q)) {
      const date=revision.text.match(/(?:took effect|effective)\s+([\d]{1,2} [a-z]+ 20\d\d)/i);
      if(date) return result('Change notice EC-17 took effect '+date[1]+'. It introduced the blade-edge photo requirement for final inspection.',[revision],[prompts.evidence]);
    }
    if(/(?:what|which|current|released|applies|uses?|using|correct)\b/.test(q) && !asksChange && !/\b(?:change|differs?|different|geometry|dimensions?|new|b versus c|b vs c|compare|comparison|ec-17)\b/.test(q) && !q.includes('rev b')) {
      return result('Revision C is the released drawing for IM-042 on job 1842. The traveler calls out the same revision. It supersedes Rev B.',[drawing,traveler],[prompts.change,prompts.release]);
    }
    return result('Rev C adds a close-up photograph of the blade edges to the final inspection record before sign-off. The geometry and nominal dimensions are unchanged from Rev B. EC-17 documents the change.',[revision,drawing],[prompts.release,prompts.cost,prompts.evidence]);
  }

  const groupStatus=/\b(?:ship|shipping|ready to go|can (?:it|this|we|they) go|releas\w*|close (?:out|the job)|sign[- ]?off|signed off|passed|block\w*|hold|holding|open checks?|pending|outstanding|unresolved|remaining|missing|still (?:open|needed)|inspect\w*|quality|blade edges?|photo\w*|image|pictures?|handoff|hand[- ]?over|next shift|next step|what(?:'s| is) next|finish|status|unfinished|checklist)\b/.test(q);
  if((groupStatus || prior.some(p=>[IDs.inspection,IDs.note].includes(p.id)) && /\b(?:what (?:should|do) (?:we|i) do|then what|why|anything else|what happens next)\b/.test(q))) {
    return result(decision.text,decision.citations,[prompts.evidence,prompts.change,prompts.estimate]);
  }
  if(/\b(machine|station|equipment|mill|where was .*machined|where did .*run)\b/.test(q) && traveler) {
    const machine=traveler.text.match(/\bMill\s+\d+\b/i);
    if(machine) return result('The traveler assigns machining to '+machine[0]+' for job 1842. Its machining operation is signed off.',[traveler],[prompts.instruction,prompts.evidence]);
  }
  if(/\b(material|alloy|made (?:of|from)|metal|aluminum|aluminium)\b/.test(q) && drawing) {
    const material=drawing.text.match(/\b\d{4}[-–][A-Za-z]\d+\s+alumin(?:um|ium)\b/i);
    if(material) return result('IM-042 is an open impeller in '+material[0]+'. The traveler specifies the same material.',[drawing,traveler],[prompts.change,prompts.evidence]);
  }

  // A direct file request or an unfamiliar, answerable field can use the actual
  // prose of a matching passage without generating new facts about the job.
  const direct=/\b(?:read|open|summari[sz]e|explain|show|contents of|what (?:is|does|did) (?:the|that)|what.?s in)\b/.test(q);
  if(named.length && direct && !/\b(?:temperature|humidity|length|diameter|torque|address|speed|rpm|voltage|weight|mass|height|password)\b/.test(q)) {
    const matches=sourceLookup(q,pages,hints,named);
    const p=matches[0]?.p || bestPage(pages,named[0]);
    if(p) return result(p.title+' · '+p.locator+'\n\n“'+excerpt(p,q,350)+'”',[p],[prompts.evidence,prompts.overview]);
  }
  const ranked=sourceLookup(q,pages,hints);
  const first=ranked[0];
  const rare=signals(q).filter(t=>!['1842','042','impeller','impellers','drawing','job','quote','part'].includes(t));
  if(first && rare.length && rare.filter(term=>contentWords(first.p.text+' '+first.p.title).includes(term)).length>=Math.ceil(rare.length*.65)) {
    return result(first.p.title+' records, “'+excerpt(first.p,q,300)+'”',[first.p],[prompts.evidence,prompts.overview]);
  }
  const bestHint=hints[0] && pages.find(p=>sameRef(p,hints[0]));
  const docVocabulary=/\b(crew|spindle|pass[- ]?down|print|version|cut time|raw stock|station|cnc|hold[- ]?up|work center|shop order|acceptance|bid|apiece|authorize|qc|qa|work order|amendment|evidence)\b/.test(q);
  if(bestHint && Number(hints[0].score)>=.50 && docVocabulary) {
    return result(bestHint.title+' records, “'+excerpt(bestHint,q,320)+'”',[bestHint],[prompts.evidence,prompts.overview]);
  }
  return unavailable();
}
