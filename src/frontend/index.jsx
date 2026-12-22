import React, {useEffect,useState} from 'react';
import ForgeReconciler, {
  useProductContext, Stack, Inline, Text, Button, Heading, Lozenge,
  DynamicTable, SectionMessage, ProgressBar, Select, Label
} from '@forge/react';
import {requestJira} from '@forge/bridge';
import {example, InputError, loadIssue, replay, handoff, routes, visibleRows} from './engine.js';

// Standard React element calls keep this file syntax-checkable in plain Node.
const h=React.createElement;
const txt=(text,props={})=>h(Text,props,text);
const stack=(...nodes)=>h(Stack,{space:'space.150'},...nodes);
const line=(...nodes)=>h(Inline,{space:'space.100',shouldWrap:true},...nodes);
const button=(label,onClick,isDisabled=false,appearance='default')=>h(Button,{onClick,isDisabled,appearance},label);
const message=(title,body,appearance='information')=>h(SectionMessage,{appearance,title},txt(body));
const badge=(text,appearance)=>h(Lozenge,{appearance},text);

function Setup(){
  return stack(
    h(Heading,{size:'small'},'Set up a synthetic recall drill'),
    txt('In a new Jira task, paste these eight plain lines into Description. Save, then Refresh.'),
    ...example.split('\n').map((s,i)=>txt(s,{key:String(i),weight:'medium'})),
    txt('One issue per product. Number rows from 1. IN and RETURN record stock events. ADD includes a lot. CHECK records a completed review for this site and lot.'),
    txt('Optional subtask summary format: LD EAST A1. Task status never replaces a check.')
  );
}

function Board({data,issueKey,reload}){
  const {fields,events}=data;
  const [point,setPoint]=useState(events.length);
  const [onlyGaps,setOnlyGaps]=useState(false);
  const [site,setSite]=useState('');
  const options=['',...Array.from(new Set(events.map(e=>e.site).filter(Boolean))).sort()]
    .map(value=>({value,label:value || 'All sites'}));
  const [draft,setDraft]=useState(false);
  const [guide,setGuide]=useState(false);
  const model=replay(events,point);
  const latest=point===events.length;
  const currentEvent=events[point-1];
  const owner=fields.assignee?.displayName || 'Unassigned';
  const done=fields.status?.statusCategory?.key==='done';
  const gapCount=model.open.length, total=model.rows.length;
  const recheckCount=model.open.filter(r=>r.state==='RECHECK').length;
  const missingCount=gapCount-recheckCount;
  const colors={RECHECK:'danger',MISSING:'warning',CURRENT:'success'};
  const rows=visibleRows(model,site,onlyGaps).map(r=>{
    const id=r.site+'/'+r.lot;
    return {key:id,cells:[
      {key:id+'-pair', content:txt(r.site+' / '+r.lot,{weight:'bold'})},
      {key:id+'-state', content:badge(r.state,colors[r.state])},
      {key:id+'-reason', content:txt(r.cause)},
      {key:id+'-task', content:txt(routes(r,fields.subtasks))}
    ]};
  });
  const head={cells:['Site / lot','Evidence','Why','Jira now'].map((content,i)=>({key:'c'+i,content}))};
  const move=p=>{setPoint(p);setDraft(false);};
  const eventLabel=[currentEvent.kind,currentEvent.site,currentEvent.lot].filter(Boolean).join(' ');
  const detail='Scope: '+(model.lots.join(', ') || 'none yet')+' · '+model.ignored+' site/lot pair(s) outside scope.';
  const filtered=Boolean(site || onlyGaps);
  const breakdown=recheckCount+' recheck · '+missingCount+' missing · '+model.current+' current (all sites).';
  const filterNote='Table filter active: '+(site || 'All sites')+' · '+(onlyGaps?'gaps only':'all states')+' — showing '+rows.length+' of '+total+' known pair(s).';
  return stack(
    line(badge(latest?'JIRA SNAPSHOT':'HISTORY',latest?'information':'warning'),txt(issueKey+' · '+(fields.status?.name || 'Status unavailable')+' · '+owner),button('Refresh',reload,false,'subtle')),
    h(Heading,{size:'medium'},'All sites · '+gapCount+' follow-up'+(gapCount===1?'':'s')+'  ·  '+model.unknown.length+' unmapped lot'+(model.unknown.length===1?'':'s')),
    txt(total ? model.current+' of '+total+' known pairs have a current check.' : 'No in-scope site records at this point.'),
    total ? txt(breakdown) : null,
    total ? h(ProgressBar,{value:model.current/total,ariaLabel:'Current known site-lot pairs',appearance:!model.incomplete?'success':'default'}) : null,
    txt(detail),
    !latest ? message('Viewing earlier events','Only the ledger is replayed. Jira status and subtasks are shown as of the latest refresh.','warning') : null,
    latest && total && !model.incomplete ? message('All known pairs have a later check','All '+total+' known site/lot pairs are current in this log. Verify record completeness and physical conditions before closing.','success') : null,
    latest && done && model.incomplete ? message('Done in Jira · evidence gaps remain','Ask the owner to review the discrepancy. No workflow change was made.','warning') : null,
    model.unknown.length ? message('Distribution unknown · All sites','No recorded movement for '+model.unknown.join(', ')+'. Check source records.','warning') : null,
    txt('Event '+point+' of '+events.length+'  ·  '+eventLabel,{weight:'medium'}),
    line(button('Back',()=>move(point-1),point<=1),button('Next',()=>move(point+1),latest),
      button('Latest',()=>move(events.length),latest)),
    h(Label,{labelFor:'site'},'Filter table by site'),
    h(Select,{inputId:'site',options,value:options.find(o=>o.value===site) || options[0],onChange:o=>setSite(o?.value || '')}),
    line(button(onlyGaps?'Show all states':'Gaps only',()=>setOnlyGaps(!onlyGaps)),
      button('Reset filters',()=>{setSite('');setOnlyGaps(false);},!filtered,'subtle')),
    filtered ? txt(filterNote) : null,
    rows.length ? h(DynamicTable,{key:point+'-'+onlyGaps+'-'+site,head,rows,rowsPerPage:6}) :
      txt('No matching rows at this event. Review the all-sites summary above.'),
    line(button(draft?'Hide handoff':'Draft handoff',()=>setDraft(!draft),!latest,'primary'),
      button(guide?'Hide guide':'Input guide',()=>setGuide(!guide),false,'subtle')),
    draft && latest ? message('All sites · Draft only · review and copy manually',handoff(model,issueKey)) : null,
    guide ? h(Setup) : null,
    txt('Read-only drill · Updated in Jira: '+(fields.updated || 'unknown')+'. Refresh after edits.'),
    txt('Current means a later CHECK is recorded. Physical conditions and record completeness require human verification.')
  );
}

function App(){
  const context=useProductContext();
  const issueKey=context?.extension?.issue?.key;
  const [tick,setTick]=useState(0);
  const [state,setState]=useState(null);
  const reload=()=>setTick(n=>n+1);
  useEffect(()=>{
    if(!issueKey) return;
    let live=true;
    loadIssue(requestJira,issueKey).then(
      data=>{if(live)setState({issueKey,tick,data});},
      err=>{if(live)setState({issueKey,tick,error:err instanceof InputError ? err.message : 'Jira data unavailable. Check access and retry.'});}
    );
    return ()=>{live=false;};
  },[issueKey,tick]);
  if(context && !issueKey) return txt('Open a Jira work item and choose LotDelta under Apps.');
  if(!state || state.issueKey!==issueKey || state.tick!==tick) return txt('Reading the Jira work item…');
  if(state.error) return stack(message('No result available',state.error,'warning'),line(button('Refresh',reload)),h(Setup));
  return h(Board,{key:issueKey+'-'+tick,issueKey,data:state.data,reload});
}
ForgeReconciler.render(h(App));
