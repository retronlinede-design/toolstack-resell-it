import {useState} from 'react';
import {WorkspaceBanner,BannerAction} from '../shared/WorkspaceBanner.jsx';
import {PACKAGING_MATERIALS,PACKAGING_SCOPES,packagingState,packagingSummary} from '../../packagingTracker.js';
import {isSoldStatus} from '../../resellitLogic.js';
import {DHL_PRESETS, dhlPreset} from '../../dhlParcelPresets.js';
import {emptyLucid,LUCID_STATUSES} from '../../lucidRegistration.js';
import {latestAdmin} from '../../businessAdministration.js';
const panel='min-w-0 rounded-2xl border border-[#ddcdb5] bg-[#fffdf8] p-4 shadow-sm';
const button='inline-flex w-fit items-center rounded-lg border border-[#bc9c78] bg-[#fffaf0] px-3 py-2 text-xs font-bold text-[#3b2b20] hover:bg-[#f1e4c9] disabled:opacity-40';
const primary='inline-flex w-fit items-center rounded-lg bg-[#20585c] px-3 py-2 text-xs font-bold text-white disabled:opacity-40';
const field='mt-1 block w-full min-w-0 rounded-lg border border-[#ddcdb5] bg-white p-2 text-sm';
const today=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
const newLot=()=>({kind:'lot',date:today(),name:'',scope:'private',material:'paper',unit:'piece',quantity:'',gramsPerUnit:'',cost:'',supplier:'',reference:'',dimensions:''});
const newUsage=()=>({kind:'usage',date:today(),scope:'private',shipmentRef:'',itemId:'',note:'',lines:[{lotId:'',quantity:''}]});
const euros=cents=>cents===null?'Unknown':(cents/100).toLocaleString('de-DE',{style:'currency',currency:'EUR'});
const kg=grams=>(grams/1000).toLocaleString('de-DE',{maximumFractionDigits:3})+' kg';
const qty=(n,unit)=>n.toLocaleString('de-DE')+(unit==='gram'?' g':' pcs');
function Input({label,value,onChange,type='text',placeholder,required=false,min,step,maxLength}) {
 return <label className="text-xs font-bold text-[#543b2b]">{label}<input className={field} {...{type,value,placeholder,required,min,step,maxLength}} onChange={e=>onChange(e.target.value)}/></label>;
}
function Select({label,value,onChange,options}) {
 return <label className="text-xs font-bold text-[#543b2b]">{label}<select className={field} value={value} onChange={e=>onChange(e.target.value)}>{options.map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>;
}
export function PackagingTracker({events,adminEvents=[],items,onSave,onAdminSave,onBackup,onBusiness}) {
 const [mode,setMode]=useState(''),[draft,setDraft]=useState(null),[error,setError]=useState(''),[message,setMessage]=useState(''),[year,setYear]=useState(today().slice(0,4)),[scope,setScope]=useState('private');
 const [lucidEdit,setLucidEdit]=useState(null),[lucidError,setLucidError]=useState('');
 const currentAdmin=latestAdmin(adminEvents,'packaging');
 const lucid=currentAdmin?.lucid||emptyLucid();
 function beginLucid(){setLucidError('');setLucidEdit({...lucid,expectedRevision:currentAdmin?.id??null});}
 function saveLucid(e){
  e.preventDefault();
  try{
   const {expectedRevision,...details}=lucidEdit;
   if(!onAdminSave({id:crypto.randomUUID(),taskId:'packaging',status:currentAdmin?.status||'not_started',reference:currentAdmin?.reference||'',note:currentAdmin?.note||'',reviewDate:currentAdmin?.reviewDate||'',expectedRevision,lucid:details}))throw Error('Save not confirmed.');
   setLucidEdit(null);setLucidError('');setMessage('LUCID details saved. Earlier records retained.');
  }catch(e){setLucidError(e.message);}
 }
 const state=packagingState(events), report=packagingSummary(events,year,scope);
 const stock=state.lots.filter(l=>l.scope===scope);
 const validLots=state.lots.filter(l=>l.scope===draft?.scope&&l.remaining>0&&l.date<=draft?.date);
 const update=(key,value)=>setDraft(d=>({...d,[key]:value}));
 const begin=(next)=>{setMode(next);setDraft(next==='lot'?newLot():newUsage());setError('');setMessage('');};
 const cancel=()=>{setDraft(null);setMode('');setError('');};
 function save(e) {
  e.preventDefault();
  try {
   if(!onSave({...draft,id:crypto.randomUUID()})) throw Error('Save not confirmed. Your details remain here.');
   setMessage(mode==='lot'?'Packaging stock recorded.':'Shipment recorded and stock deducted.');
   setScope(draft.scope);setYear(draft.date.slice(0,4));cancel();
  } catch(e){setError(e.message);}
 }
 function reverse(event) {
  const reason=window.prompt('Reason for reversing this record (history will be retained):');
  if(!reason?.trim())return;
  try {
   if(!onSave({kind:'void',id:crypto.randomUUID(),date:today(),targetId:event.id,reason}))throw Error('Correction not saved.');
   setError('');setMessage('Record reversed. Original history retained.');
  }catch(e){setError(e.message);}
 }
 const sold=items.filter(isSoldStatus);
 const years=[...new Set([today().slice(0,4),...events.map(e=>e.date.slice(0,4))])].sort().reverse();
 function exportTotals(){
  const rows=[['Year','Purpose','Material','grams','kg'],...Object.entries(report.materials).map(([m,g])=>[year,scope,PACKAGING_MATERIALS[m],g,(g/1000).toFixed(3)])];
  const url=URL.createObjectURL(new Blob([rows.map(r=>r.join(';')).join('\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='resellit-packaging-'+year+'-'+scope+'.csv';a.click();URL.revokeObjectURL(url);
 }
 return <section aria-label="Packaging tracker" className="grid min-w-0 gap-3">
  <WorkspaceBanner section="tools" eyebrow="fulfilment & materials" title="Packaging Tracker" description="Keep stock, actual material usage and shipment packaging costs together. Personal and business records stay separate.">
   <BannerAction primary onClick={()=>begin('lot')}>Add supplies</BannerAction><BannerAction onClick={()=>begin('usage')}>Record shipment</BannerAction><BannerAction onClick={onBusiness}>Business Admin</BannerAction><BannerAction onClick={onBackup}>Export backup</BannerAction>
  </WorkspaceBanner>
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['Supply lots',stock.length],['Shipments in '+year,report.shipments],['Material used',kg(report.grams)],['Known usage cost',euros(report.costCents)]].map(([label,v])=><article key={label} className={panel}><p className="text-xs font-bold uppercase text-[#81674f]">{label}</p><p className="mt-1 text-2xl font-extrabold tabular-nums text-[#3c2a20]">{v}</p></article>)}</div>
  <div className="flex flex-wrap items-end gap-3 rounded-xl border border-[#ddcdb5] bg-white p-3"><Select label="Purpose" value={scope} onChange={setScope} options={Object.entries(PACKAGING_SCOPES)}/><Select label="Reporting year" value={year} onChange={setYear} options={years.map(y=>[y,y])}/><button type="button" className={button} onClick={exportTotals}>Export material totals CSV</button></div>
  <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">Only confirmed shipment records count. Personal usage is never included in the business total. These are recorded material weights, not a filed LUCID declaration or determination of packaging liability. Packaging costs are informational; do not enter the same expense twice in Finance.{report.unknownCostLines>0?' '+report.unknownCostLines+' usage line(s) have unknown purchase cost.':''}</p>
  <div className="grid gap-3 lg:grid-cols-2">
   <section className={panel} aria-label="LUCID registration">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-extrabold text-[#3c2a20]">LUCID & system participation</h2><span className="rounded-md bg-[#eee5d7] px-2 py-1 text-[10px] font-bold">{LUCID_STATUSES[lucid.status]}</span></div>
    <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
     <div><dt className="font-bold">Current LUCID number</dt><dd>{lucid.number||'Not recorded'}</dd></div>
     <div><dt className="font-bold">Registered on</dt><dd>{lucid.registeredOn||'Not recorded'}</dd></div>
     <div><dt className="font-bold">Previous registration</dt><dd>{lucid.previousNumber||'Not recorded'}{lucid.previousEndedOn?' · ended '+lucid.previousEndedOn:''}</dd></div>
     <div><dt className="font-bold">System provider</dt><dd>{lucid.provider||'Not recorded'}</dd></div>
     <div><dt className="font-bold">Contract reference</dt><dd>{lucid.contractRef||'Not recorded'}</dd></div>
     <div><dt className="font-bold">Contract valid until</dt><dd>{lucid.contractUntil||'Not recorded'}</dd></div>
     <div><dt className="font-bold">Last data report</dt><dd>{lucid.lastReportOn||'Not recorded'}</dd></div>
     <div><dt className="font-bold">Next review</dt><dd>{lucid.nextReviewOn||'Not set'}</dd></div>
    </dl>
    <div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" className={button} onClick={beginLucid}>Edit LUCID details</button><a className="text-xs font-bold text-[#247e77] underline" href="https://lucid.verpackungsregister.org/" target="_blank" rel="noreferrer">LUCID portal</a></div>
    <p className="mt-2 text-[11px] text-stone-600">Private reference only. Recording details does not register, license or file anything; an ended number is not a current registration.</p>
   </section>
   <section className={panel} aria-label="DHL parcel presets">
    <h2 className="font-extrabold text-[#3c2a20]">DHL parcel presets</h2><p className="mt-1 text-xs text-stone-600">Select the service during item intake or in Listing Studio.</p>
    <div className="mt-2 grid grid-cols-2 gap-2">{DHL_PRESETS.map(p=><article key={p.service} className="rounded-xl border border-[#e5d7c5] bg-white p-3"><strong className="text-sm">{p.service}</strong><p className="text-xs text-stone-600">Max. {p.maxCm.join(' × ')} cm{p.girthCm?' · girth '+p.girthCm+' cm':''}</p><p className="mt-1 text-lg font-bold text-[#20585c]">{euros(Math.round(p.referencePrice*100))}</p><small className="text-stone-600">eBay label, 29 Dec 2026</small></article>)}</div>
    <p className="mt-2 text-xs">Usual box: 35 × 30 × 15 cm. Measure packed weight and dimensions; check current postage on purchase. These are service limits, not automatically deducted packaging stock or actual postage.</p>
   </section>
  </div>
  {lucidEdit&&<form className={panel} aria-label="Edit LUCID registration" onSubmit={saveLucid}>
   <h2 className="font-extrabold text-[#3c2a20]">Edit LUCID details</h2>
   <div className="mt-3 grid gap-3 sm:grid-cols-2">
    <Select label="Registration status" value={lucidEdit.status} onChange={v=>setLucidEdit(d=>({...d,status:v}))} options={Object.entries(LUCID_STATUSES)}/>
    {[['number','Current LUCID number'],['registeredOn','Registered on','date'],['previousNumber','Previous LUCID number'],['previousEndedOn','Previous registration ended','date'],['provider','System participation provider'],['contractRef','Contract reference'],['contractUntil','Contract valid until','date'],['lastReportOn','Last data report date','date'],['nextReviewOn','Next review date','date']].map(([key,label,type])=><Input key={key} label={label} type={type||'text'} maxLength={300} value={lucidEdit[key]} onChange={v=>setLucidEdit(d=>({...d,[key]:v}))}/>)}
   </div>
   {lucidError&&<p role="alert" className="mt-2 text-sm text-red-800">{lucidError}</p>}
   <div className="mt-3 flex gap-2"><button type="submit" className={primary}>Save LUCID details</button><button type="button" className={button} onClick={()=>{setLucidEdit(null);setLucidError('');}}>Cancel</button></div>
  </form>}
  {message&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p>}
  {error&&<p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{error}</p>}
  {draft&&<form onSubmit={save} className={panel} aria-label={mode==='lot'?'Add packaging supplies':'Record shipment'}>
   <h2 className="text-lg font-extrabold text-[#3c2a20]">{mode==='lot'?'Add packaging supplies':'Record actual shipment materials'}</h2>
   <div className="mt-3 grid gap-3 sm:grid-cols-2">
    <Select label="Purpose" value={draft.scope} onChange={v=>{update('scope',v);if(mode==='usage')update('lines',[{lotId:'',quantity:''}]);}} options={Object.entries(PACKAGING_SCOPES)}/>
    <Input label={mode==='lot'?'Stock received / opening date':'Shipment date'} type="date" required value={draft.date} onChange={v=>update('date',v)}/>
    {mode==='lot'?<>
     <Input label="Supply name" required maxLength={200} value={draft.name} onChange={v=>update('name',v)} placeholder="e.g. Standard box"/>
     <Select label="Material" value={draft.material} onChange={v=>update('material',v)} options={Object.entries(PACKAGING_MATERIALS)}/>
     <Select label="Inventory unit" value={draft.unit} onChange={v=>update('unit',v)} options={[[ 'piece','Pieces (boxes, labels, etc.)'],['gram','Grams (paper / tape rolls, loose material)']]}/>
     <Input label={draft.unit==='gram'?'Actual net material stock (g)':'Number of pieces'} required type="number" min="1" step="1" value={draft.quantity} onChange={v=>update('quantity',v)}/>
     {draft.unit==='piece'&&<Input label="Measured empty unit weight (g)" required type="number" min="1" step="1" value={draft.gramsPerUnit} onChange={v=>update('gramsPerUnit',v)}/>}
     <Input label="Outside dimensions (cm)" maxLength={100} value={draft.dimensions} onChange={v=>update('dimensions',v)} placeholder="35 × 30 × 15 (external)"/>
     <Input label="Total cost of this lot (€; blank = unknown)" value={draft.cost} onChange={v=>update('cost',v)} placeholder="0.00"/>
     <Input label="Supplier (optional)" maxLength={200} value={draft.supplier} onChange={v=>update('supplier',v)}/>
     <Input label="Receipt / purchase reference (optional)" maxLength={200} value={draft.reference} onChange={v=>update('reference',v)}/>
    </>:<>
     <Select label="Link sold item (optional)" value={draft.itemId} onChange={v=>{update('itemId',v);if(v&&!draft.shipmentRef)update('shipmentRef',v);}} options={[[ '', 'Choose existing sold item'],...sold.map(i=>[i.id,i.name||i.id])]}/>
     {dhlPreset(sold.find(i=>i.id===draft.itemId)?.plannedShippingService)&&<p className="text-xs font-semibold text-[#20585c]">Planned service: {sold.find(i=>i.id===draft.itemId).plannedShippingService}. Confirm the actual materials below.</p>}
     <Input label="Unique order / shipment reference" required maxLength={200} value={draft.shipmentRef} onChange={v=>update('shipmentRef',v)} placeholder="eBay order or tracking reference"/>
     <div className="sm:col-span-2"><p className="text-xs font-bold text-[#543b2b]">Materials used (enter the quantity actually consumed)</p>{draft.lines.map((l,i)=><div key={i} className="mt-2 grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_130px_auto]">
      <Select label={'Supply '+(i+1)} value={l.lotId} onChange={v=>update('lines',draft.lines.map((x,j)=>j===i?{...x,lotId:v}:x))} options={[[ '', 'Select supply'],...validLots.filter(x=>x.id===l.lotId||!draft.lines.some(line=>line.lotId===x.id)).map(x=>[x.id,x.name+' · '+qty(x.remaining,x.unit)+' left'])]}/>
      <Input label={validLots.find(x=>x.id===l.lotId)?.unit==='gram'?'Grams used':'Pieces used'} required type="number" min="1" step="1" value={l.quantity} onChange={v=>update('lines',draft.lines.map((x,j)=>j===i?{...x,quantity:v}:x))}/>
      <button type="button" className={button} disabled={draft.lines.length===1} onClick={()=>update('lines',draft.lines.filter((_,j)=>j!==i))}>Remove</button>
     </div>)}<button type="button" className={'mt-2 '+button} onClick={()=>update('lines',[...draft.lines,{lotId:'',quantity:''}])}>Add another material</button></div>
     <Input label="Notes (optional)" maxLength={500} value={draft.note} onChange={v=>update('note',v)}/>
    </>}
   </div>
   {mode==='lot'&&<p className="mt-2 text-xs text-stone-600">Weigh material without roll cores or packaging that will not be shipped. For mixed materials, create separate lots.</p>}
   <div className="mt-3 flex gap-2"><button type="submit" className={primary}>{mode==='lot'?'Save supplies':'Confirm and deduct stock'}</button><button type="button" className={button} onClick={cancel}>Cancel</button></div>
  </form>}
  <section className={panel}><h2 className="font-extrabold text-[#3c2a20]">Available packaging stock</h2>
   {!stock.length?<p className="mt-2 text-sm text-stone-600">No supplies recorded for this purpose yet. Add measured opening stock first.</p>:<div className="mt-3 grid gap-2 md:grid-cols-2">{stock.map(l=><article key={l.id} className="rounded-xl border border-[#e5d7c5] bg-white p-3"><div className="flex justify-between gap-2"><h3 className="font-bold">{l.name}</h3><span className="text-xs font-bold">{qty(l.remaining,l.unit)} left</span></div><p className="text-xs mt-1 text-stone-600">{PACKAGING_MATERIALS[l.material]} · {l.gramsPerUnit} g/unit · {l.dimensions||'Dimensions not recorded'}</p><p className="mt-1 text-xs">Remaining known cost: {euros(l.remainingCents)} · {l.supplier||'Supplier unknown'}</p><p className="mt-1 text-xs">{l.date} {l.reference}</p><button className={'mt-2 '+button} type="button" disabled={l.remaining!==l.quantity} onClick={()=>reverse(l)}>Correct / reverse unused lot</button></article>)}</div>}
  </section>
  <section className={panel}><h2 className="font-extrabold text-[#3c2a20]">Annual material totals · {year} · {PACKAGING_SCOPES[scope]}</h2><div className="mt-2 grid gap-2 sm:grid-cols-2">{Object.entries(report.materials).map(([m,g])=><div key={m} className="flex justify-between rounded-lg bg-[#f6efe2] p-2 text-sm"><span>{PACKAGING_MATERIALS[m]}</span><strong>{kg(g)}</strong></div>)}</div></section>
  <section className={panel}><h2 className="font-extrabold text-[#3c2a20]">Shipment history</h2>{state.usages.filter(u=>u.scope===scope).slice().reverse().map(u=><article key={u.id} className="mt-2 rounded-xl border p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><strong>{u.shipmentRef} · {u.date}</strong><button type="button" className={button} onClick={()=>reverse(u)}>Correct / reverse</button></div>{u.itemId&&<p className="text-xs">{items.find(i=>i.id===u.itemId)?.name||'Previously linked item'}{dhlPreset(items.find(i=>i.id===u.itemId)?.plannedShippingService)?' · Planned: '+items.find(i=>i.id===u.itemId).plannedShippingService:''}</p>}{u.lines.map(l=><p key={l.lotId} className="text-xs">{events.find(e=>e.id===l.lotId)?.name}: {l.grams} g · {euros(l.costCents)}</p>)}</article>)}{!state.usages.some(u=>u.scope===scope)&&<p className="mt-2 text-sm text-stone-600">No shipments recorded yet.</p>}<details className="mt-3 text-xs"><summary className="cursor-pointer">Correction history ({events.filter(e=>e.kind==='void').length})</summary>{events.filter(e=>e.kind==='void').map(e=><p key={e.id} className="mt-2">{e.date}: {e.reason} (original retained)</p>)}</details></section>
 </section>;
}
