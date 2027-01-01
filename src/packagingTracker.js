export const PACKAGING_MATERIALS = Object.freeze({ paper: 'Paper / cardboard', plastic: 'Plastic', metal: 'Metal', glass: 'Glass', composite: 'Composite / other' });
export const PACKAGING_SCOPES = Object.freeze({ private: 'Personal / private', business: 'Business' });
const fail = message => { throw new Error(message); };
const integer = (value, label, min = 1) => {
  if (!Number.isSafeInteger(value) || value < min || value > 1000000000) fail(label + ' must be a whole number in range.');
  return value;
};
const string = (value, label, max = 200) => {
  if (typeof value !== 'string' || value.trim() !== value || !value || value.length > max) fail(label + ' is required.');
  return value;
};
const day = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10) !== value) fail('Enter a valid date.');
  return value;
};
const scope = value => { if (!Object.hasOwn(PACKAGING_SCOPES, value)) fail('Choose a valid purpose.'); };
const material = value => { if (!Object.hasOwn(PACKAGING_MATERIALS, value)) fail('Choose a material.'); };
const text = (value, max = 200) => typeof value === 'string' && value.length <= max;
export function centsFromInput(value) {
  if (value === '') return null;
  if (!/^\d{1,7}(?:[.,]\d{1,2})?$/.test(String(value))) fail('Enter a non-negative euro cost (up to two decimal places) or leave it unknown.');
  return integer(Math.round(Number(String(value).replace(',','.')) * 100), 'Cost', 0);
}
function usedLine(lot, quantity) {
  integer(quantity, 'Quantity');
  if (quantity > lot.remaining) fail('Not enough remaining stock for ' + lot.name + '.');
  const grams = quantity * lot.gramsPerUnit;
  integer(grams, 'Material weight');
  const costCents = lot.remainingCents === null ? null : Number((BigInt(lot.remainingCents)*BigInt(quantity) + BigInt(Math.floor(lot.remaining/2))) / BigInt(lot.remaining));
  return { lotId: lot.id, quantity, grams, costCents };
}
// Replay immutable events; validate persisted values as well as requested changes.
export function packagingState(events) {
  if (!Array.isArray(events)) fail('Invalid packaging records.');
  const lots = new Map(), usages = new Map(), ids = new Set(), activeRefs = new Set(), voids = new Set();
  for (const e of events) {
    if (!e || typeof e !== 'object' || Array.isArray(e)) fail('Invalid packaging record.');
    string(e.id, 'Record ID'); day(e.date);
    if (ids.has(e.id)) fail('Duplicate packaging record.');
    ids.add(e.id);
    if (e.kind === 'lot') {
      string(e.name, 'Supply name'); scope(e.scope); material(e.material);
      if (!['piece','gram'].includes(e.unit)) fail('Unknown unit.');
      integer(e.quantity,'Stock quantity'); integer(e.gramsPerUnit,'Grams per unit');
      if (e.unit==='gram' && e.gramsPerUnit!==1) fail('Gram supplies must use one gram per unit.');
      integer(e.quantity * e.gramsPerUnit,'Total weight');
      if (e.costCents !== null) integer(e.costCents,'Purchase cost',0);
      if (!text(e.supplier) || !text(e.reference) || !text(e.dimensions,100)) fail('Invalid supplier or reference details.');
      lots.set(e.id,{...e,remaining:e.quantity,remainingCents:e.costCents,voided:false});
    } else if (e.kind === 'usage') {
      scope(e.scope); string(e.shipmentRef,'Shipment reference');
      if (!text(e.itemId) || !text(e.note,500)) fail('Invalid shipment details.');
      const key=e.shipmentRef.toLowerCase();
      if (activeRefs.has(key)) fail('This shipment reference has already been recorded.');
      if (!Array.isArray(e.lines) || e.lines.length===0 || new Set(e.lines.map(l=>l?.lotId)).size!==e.lines.length) fail('Select each supply once.');
      for (const line of e.lines) {
        const lot=lots.get(line?.lotId);
        if (!lot || lot.voided || e.scope!==lot.scope || e.date<lot.date) fail('Supply not available for this shipment date and purpose.');
        const expected=usedLine(lot,line.quantity);
        if (line.grams!==expected.grams || line.costCents!==expected.costCents) fail('Invalid recorded packaging allocation.');
        lot.remaining-=line.quantity;
        if(lot.remainingCents!==null) lot.remainingCents-=line.costCents;
      }
      usages.set(e.id,e); activeRefs.add(key);
    } else if (e.kind === 'void') {
      string(e.reason,'Correction reason',500);
      if (voids.has(e.targetId)) fail('Record already reversed.');
      const usage=usages.get(e.targetId), lot=lots.get(e.targetId);
      if (usage) {
        if (e.date<usage.date) fail('Correction precedes shipment.');
        for(const line of usage.lines) {
          const l=lots.get(line.lotId); l.remaining+=line.quantity;
          if(l.remainingCents!==null) l.remainingCents+=line.costCents;
        }
        activeRefs.delete(usage.shipmentRef.toLowerCase());
      } else if (lot) {
        if (e.date<lot.date || lot.remaining!==lot.quantity) fail('Reverse shipments before reversing a supply.');
        lot.voided=true;
      } else fail('Unknown correction target.');
      voids.add(e.targetId);
    } else fail('Unknown packaging event.');
  }
  return {lots:[...lots.values()].filter(l=>!l.voided),usages:[...usages.values()].filter(u=>!voids.has(u.id)),voids};
}
export function assertPackagingEvents(events) { packagingState(events); return events; }
export function appendPackagingEvent(events, draft) {
  const state=packagingState(events);
  let e;
  if (draft.kind==='lot') {
    e={id:draft.id,kind:'lot',date:draft.date,name:String(draft.name??'').trim(),scope:draft.scope,material:draft.material, unit:draft.unit,quantity:Number(draft.quantity),gramsPerUnit:draft.unit==='gram'?1:Number(draft.gramsPerUnit),costCents:centsFromInput(draft.cost),supplier:String(draft.supplier??'').trim(),reference:String(draft.reference??'').trim(),dimensions:String(draft.dimensions??'').trim()};
  } else if(draft.kind==='usage') {
    e={id:draft.id,kind:'usage',date:draft.date,scope:draft.scope,shipmentRef:String(draft.shipmentRef??'').trim(),itemId:String(draft.itemId??'').trim(),note:String(draft.note??'').trim(),lines:(draft.lines??[]).map(line=>{
      const l=state.lots.find(x=>x.id===line.lotId);
      if(!l)fail('Supply is no longer available.');
      return usedLine(l,Number(line.quantity));
    })};
  } else if(draft.kind==='void') {
    e={id:draft.id,kind:'void',date:draft.date,targetId:draft.targetId,reason:String(draft.reason??'').trim()};
  } else fail('Unknown packaging action.');
  return assertPackagingEvents([...events,e]);
}
export function packagingSummary(events,year,purpose) {
  scope(purpose);
  const state=packagingState(events);
  const allLots=new Map(events.filter(e=>e.kind==='lot').map(e=>[e.id,e]));
  const shipments=state.usages.filter(e=>e.scope===purpose&&e.date.slice(0,4)===String(year));
  const materials=Object.fromEntries(Object.keys(PACKAGING_MATERIALS).map(m=>[m,0]));
  let costCents=0,unknownCostLines=0;
  for(const s of shipments) for(const l of s.lines) {
    materials[allLots.get(l.lotId).material]+=l.grams;
    if(l.costCents===null)unknownCostLines++; else costCents+=l.costCents;
  }
  return {materials,shipments:shipments.length,costCents,unknownCostLines,grams:Object.values(materials).reduce((a,b)=>a+b,0)};
}
