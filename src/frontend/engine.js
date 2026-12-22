// LotDelta v1. One synthetic product, one issue, one ordered event stream.
// The result describes evidence in the input, never physical safety or legal status.
export const example = [
  '1 IN EAST A1','2 IN WEST A1','3 IN SOUTH B2','4 ADD A1',
  '5 CHECK EAST A1','6 CHECK WEST A1','7 RETURN EAST A1','8 ADD B2'
].join('\n');

export class InputError extends Error {}
function reject(reason) { throw new InputError(reason); }

export function fromADF(doc) {
  if (!doc) return '';
  if (doc.type !== 'doc' || !Array.isArray(doc.content)) reject('Expected a Jira description.');
  return doc.content.map(block => {
    if (!['paragraph','codeBlock'].includes(block.type))
      reject('Use plain lines or a code block. Remove tables, headings and lists.');
    return (block.content || []).map(n => {
      if (n.type === 'hardBreak') return '\n';
      if (n.type !== 'text' || typeof n.text !== 'string' || n.marks?.some(m => !['strong','em','code'].includes(m.type)))
        reject('Paste plain text only. Remove links, mentions and formatting.');
      return n.text;
    }).join('');
  }).join('\n').replace(/\u00A0/g,' ');
}

export function parseLog(raw) {
  if (typeof raw !== 'string' || !raw.trim()) reject('Paste an event log into Description and save.');
  if (raw.length > 20000) reject('This drill accepts at most 20,000 characters.');
  const lines = raw.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
  if (lines.length > 200) reject('Use at most 200 events in this drill.');
  const lots = new Set(), seen = new Set();
  const id = /^[A-Z0-9][A-Z0-9_-]{0,15}$/;
  const events = lines.map((line,i) => {
    const p = line.split(/\s+/);
    const [n,kind] = p, seq = i+1;
    if (n !== String(seq)) reject('Expected event #'+seq+'. Check gaps, order or duplicates.');
    if (kind === 'ADD') {
      const lot=p[2];
      if (p.length!==3 || !id.test(lot)) reject('#'+seq+' needs ADD and one uppercase lot ID.');
      if (lots.has(lot)) reject('#'+seq+' repeats an ADD. Each lot enters scope once.');
      lots.add(lot);
      return {seq,kind,lot};
    }
    const site=p[2], lot=p[3];
    if (p.length!==4 || !['IN','RETURN','CHECK'].includes(kind) || !id.test(site) || !id.test(lot))
      reject('#'+seq+' needs IN, RETURN or CHECK followed by uppercase site and lot IDs.');
    const key=site+'/'+lot;
    if (kind==='CHECK' && (!lots.has(lot) || !seen.has(key)))
      reject('#'+seq+' needs an earlier ADD for this lot and IN or RETURN at this site.');
    seen.add(key);
    return {seq,kind,site,lot};
  });
  if (!lots.size) reject('Add at least one ADD event to declare a lot in scope.');
  return events;
}

export function replay(events, until=events.length) {
  if (!Number.isInteger(until) || until<1 || until>events.length) reject('Invalid replay point.');
  const scope=new Map(), pairs=new Map();
  for (const e of events.slice(0,until)) {
    if (e.kind==='ADD') {scope.set(e.lot,e.seq);continue;}
    const k=e.site+'/'+e.lot;
    const pair=pairs.get(k) || {site:e.site,lot:e.lot,check:0};
    if(e.kind==='CHECK') pair.check=e.seq;
    else { pair.move=e.seq;pair.kind=e.kind; }
    pairs.set(k,pair);
  }
  const rows=[], unknown=[];
  let ignored=0;
  for (const [lot,added] of scope) {
    if (![...pairs.values()].some(p=>p.lot===lot)) unknown.push(lot);
  }
  for (const p of pairs.values()) {
    const added=scope.get(p.lot);
    if(!added){ ignored++;continue; }
    const state=!p.check ? 'MISSING' : p.check>Math.max(p.move,added) ? 'CURRENT' : 'RECHECK';
    const cause=state==='RECHECK' ? p.kind+' #'+p.move+' after check #'+p.check :
      state==='MISSING' ? 'No check since #'+Math.max(added,p.move) :
      'Check #'+p.check+' after #'+Math.max(p.move,added);
    rows.push({...p,added,state,cause});
  }
  const rank={RECHECK:0,MISSING:1,CURRENT:2};
  rows.sort((a,b)=>rank[a.state]-rank[b.state] || a.site.localeCompare(b.site) || a.lot.localeCompare(b.lot));
  const open=rows.filter(r=>r.state!=='CURRENT');
  const current=rows.length-open.length;
  return {rows,open,current,unknown,ignored,until,lots:[...scope.keys()],
    incomplete:!rows.length || !!unknown.length || !!open.length};
}

// Optional convention. Visible Jira subtasks supply routing hints only.
export function routes(row,subtasks) {
  if(!Array.isArray(subtasks)) return 'Subtasks unavailable';
  const matches=subtasks.filter(t=>t?.fields?.summary?.trim()==='LD '+row.site+' '+row.lot);
  if(!matches.length) return 'No visible match';
  return matches.map(t=>t.key+' · '+(t.fields.status?.name || 'status unknown')).join(' / ');
}

export function visibleRows(model,site='',onlyGaps=false) {
  const rows=onlyGaps ? model.open : model.rows;
  return site ? rows.filter(row=>row.site===site) : rows;
}

export function handoff(model,key) {
  const parts=[key+' · event #'+model.until+' · '+model.current+'/'+model.rows.length+' known pairs current.'];
  for (const r of model.open) parts.push(r.site+' / '+r.lot+' — '+r.state+' ('+r.cause+').');
  for (const lot of model.unknown) parts.push(lot+' — distribution unknown. Verify the source records.');
  parts.push('QA owner to verify the ledger and physical checks. No automatic closure.');
  return parts.join(' ');
}

export async function loadIssue(request,key) {
  if(!/^[A-Z][A-Z0-9_]*-[1-9][0-9]*$/.test(key || '')) reject('Open a Jira work item.');
  const path='/rest/api/3/issue/'+encodeURIComponent(key)+'?fields=description,status,assignee,updated,subtasks';
  const resp=await request(path);
  if(!resp.ok) reject(({401:'Authorize the app and retry.',403:'Check Browse permissions, consent and read:jira-work.',
    404:'Work item unavailable. Check visibility and refresh.',429:'Rate limited. Wait, then refresh.'})[resp.status] || 'Jira read failed. Refresh later.');
  const issue=await resp.json();
  if(!issue?.fields || issue.key!==key) reject('Issue changed or unavailable. Reload Jira.');
  return {fields:issue.fields,events:parseLog(fromADF(issue.fields.description))};
}
