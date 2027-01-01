import {parseEbayCsv} from './ebayImport.js';
import {nativeMatchSuggestions} from './nativeEbayImport.js';
import {readWorkflow,reportListingPriceCents} from './stockWorkflow.js';
export const LISTING_REPORT_KIND='ebay-listings-v1';
const clean=v=>String(v??'').trim();
const norm=v=>clean(v).normalize('NFKC').toLowerCase().replace(/\s+/g,' ');
const hashOk=v=>/^[a-f0-9]{64}$/i.test(v);
const money=v=>{const s=clean(v);if(!/^\d+(?:\.\d{1,2})?$/.test(s))return null;const n=Math.round(Number(s)*100);return Number.isSafeInteger(n)?n:null;};
const count=v=>{const s=clean(v);return /^\d+$/.test(s)&&Number.isSafeInteger(Number(s))?Number(s):null;};
const validTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v)&&!Number.isNaN(Date.parse(v));
const isListing=b=>b?.nativeKind===LISTING_REPORT_KIND;
const itemEligible=i=>i&&['Draft','Listed'].includes(i.status)&&!['sold','completed','returned'].includes(readWorkflow(i).values.order)&&!clean(i.ebayOrderId)&&!clean(i.ebayTransactionId)&&!clean(i.saleDate)&&!['out','personal','returned'].includes(readWorkflow(i).values.stock);
export function parseListingReport(text,kind){
 if(!['active','inactive'].includes(kind))throw Error('Choose an active or inactive listings CSV.');
 const active=kind==='active',required=['Item number','Title','Custom label (SKU)','Available quantity','Format','Start date','End date','Listing site',...(active?['Currency','Current price','Variation details','Sold quantity','Watchers','Bids']:['Sold status','Relist status','Current price (future)','Relationship','Relationship details','Watchers'])];
 const {columns,rows}=parseEbayCsv(text,';');if(required.some(k=>!columns.includes(k))||active===columns.includes('Sold status'))throw Error('The selected file is not the expected eBay '+kind+' report.');
 const ids=new Set();return rows.map((r,index)=>{
  const listingId=clean(r['Item number']),title=clean(r.Title);if(!/^\d{9,15}$/.test(listingId)||!title||ids.has(listingId))throw Error('Invalid or duplicate listing identity in row '+(index+2)+'.');ids.add(listingId);
  const quantity=count(r['Available quantity']),priceCents=money(r[active?'Current price':'Current price (future)']),watchers=count(r.Watchers),bids=count(r.Bids),soldQuantity=active?count(r['Sold quantity']):null,format=clean(r.Format),site=clean(r['Listing site']),currency=active?clean(r.Currency):'',problems=[];
  if(quantity!==1)problems.push('Quantity must be exactly one; review stock allocation.');if(site!=='DE')problems.push('Unsupported listing site.');if(!['FIXED_PRICE','FixedPrice'].includes(format))problems.push('Not a fixed-price listing.');
  if(active&&(currency!=='EUR'||priceCents===null||priceCents<=0))problems.push('Missing or unsupported current EUR price.');
  if(active&&(clean(r['Variation details'])||soldQuantity!==0))problems.push('Variation or prior sold quantity requires manual review.');
  if(!active&&(clean(r.Relationship)||clean(r['Relationship details'])||clean(r['Sold status'])!=='Unsold'||clean(r['Relist status'])!=='Not relisted'))problems.push('Not an ended, unsold and unrelisted listing.');
  return {id:kind+':'+listingId,sourceRow:index+2,kind,listingId,title,sku:clean(r['Custom label (SKU)']),quantity,priceCents,watchers,bids,soldQuantity,format,site,currency,startRaw:clean(r['Start date']),endRaw:clean(r['End date']),soldStatus:clean(r['Sold status']),relistStatus:clean(r['Relist status']),problems};
 });
}
function candidates(row,items){
 const exact=items.filter(i=>clean(i.ebayItemId)===row.listingId||clean(i.ebayListingSnapshot?.listingId)===row.listingId).map(i=>({itemId:i.id,reason:'Listing ID',score:110}));
 const sku=row.sku?items.filter(i=>[i.sku,i.customLabel].some(v=>clean(v)===row.sku)).map(i=>({itemId:i.id,reason:'SKU',score:105})):[];
 const titles=items.filter(i=>[i.ebayTitle,i.listingTitle,i.name].some(v=>norm(v)===norm(row.title))).map(i=>({itemId:i.id,reason:'Exact title',score:100}));
 const similar=nativeMatchSuggestions({title:row.title,listingId:row.listingId,sku:row.sku},items).map(c=>({...c,score:Math.min(c.score,95),reason:'Title/model similarity'}));
 const map=new Map();for(const c of [...exact,...sku,...titles,...similar])if(!map.has(c.itemId))map.set(c.itemId,c);return [...map.values()].sort((a,b)=>b.score-a.score).slice(0,6);
}
export function createListingBatch({active,inactive=null,observedAt,items=[],existingBatches=[],now=new Date().toISOString()}){
 if(!active||!Array.isArray(active.rows)||!active.source||!hashOk(active.source.sha256)||!validTime(observedAt)||Date.parse(observedAt)>Date.parse(now))throw Error('An active CSV and valid report observation date/time are required.');
 if(inactive&&(!Array.isArray(inactive.rows)||!hashOk(inactive.source?.sha256)))throw Error('Invalid inactive report source.');
 const sources=[{...active.source,kind:'active'},...(inactive?[{...inactive.source,kind:'inactive'}]:[])];const hashes=sources.map(s=>s.sha256.toLowerCase());
 if(new Set(hashes).size!==hashes.length||existingBatches.filter(isListing).some(b=>b.sources?.some(s=>hashes.includes(s.sha256.toLowerCase()))))throw Error('This source report was already imported. Open its saved review instead.');
 if(existingBatches.filter(isListing).some(b=>Date.parse(b.observedAt)>Date.parse(observedAt)))throw Error('A newer listing snapshot is already stored. Historical reports must not replace it.');
 const id='listings:'+hashes.join(':');const all=[...active.rows,...(inactive?.rows||[])];const activeIds=new Set(active.rows.map(r=>r.listingId));
 const rows=all.map(r=>{const suggestions=candidates(r,items),best=suggestions[0],second=suggestions[1];const suggestedItemId=best&&best.score>=55&&(!second||best.score-second.score>=7)?best.itemId:'';const problems=[...r.problems];if(r.kind==='inactive'&&activeIds.has(r.listingId))problems.push('Same listing ID appears active and inactive.');return {...r,problems,candidates:suggestions,suggestedItemId,review:null};});
 return {id,nativeKind:LISTING_REPORT_KIND,sourceFileName:sources.map(x=>x.name).join(' + '),importedAt:now,observedAt,sources,columns:['listingId','title','kind','priceCents','quantity','watchers','startRaw','endRaw'],rows};
}
export const listingPriceCents=reportListingPriceCents;
export function listingPatch(batch,row,item,items){
 if(!row||!validTime(batch.observedAt)||!Array.isArray(row.problems)||!/^\d{9,15}$/.test(row.listingId)||!clean(row.title)||!Number.isInteger(row.sourceRow)||row.sourceRow<2||row.quantity!==1||row.site!=="DE"||!["FIXED_PRICE","FixedPrice"].includes(row.format)||!["active","inactive"].includes(row.kind)||row.kind==="active"&&(row.currency!=="EUR"||!Number.isSafeInteger(row.priceCents)||row.priceCents<=0||row.soldQuantity!==0)||row.kind==="inactive"&&(row.soldStatus!=="Unsold"||row.relistStatus!=="Not relisted"))throw Error("Invalid or unsupported listing source row.");
 if(row.review||row.problems.length||!itemEligible(item))throw Error('Listing or selected inventory record is blocked; review its existing stock/sale state.');
 if(items.some(i=>i.id!==item.id&&(clean(i.ebayItemId)===row.listingId||clean(i.ebayListingSnapshot?.listingId)===row.listingId)))throw Error('Listing ID is already linked to another inventory item.');
 if(clean(item.ebayItemId)&&item.ebayItemId!==row.listingId&&!(item.ebayListingSnapshot?.kind==='inactive'&&row.kind==='active'&&item.ebayListingSnapshot.listingId===item.ebayItemId))throw Error('Different existing listing ID. Resolve it before applying this match.');
 if(item.ebayListingSnapshot?.observedAt&&Date.parse(item.ebayListingSnapshot.observedAt)>Date.parse(batch.observedAt))throw Error('A newer item snapshot is already present.');
 if(row.kind==='inactive'&&batch.rows.some(r=>r.kind==='active'&&(r.review?.itemId===item.id||r.suggestedItemId===item.id)))throw Error('An active listing candidate for this item must be resolved first.');
 const source=batch.sources.find(s=>s.kind===row.kind);if(!source||!hashOk(source.sha256)||!clean(source.name))throw Error('Source report missing.');
 return {ebayItemId:row.listingId,status:row.kind==='active'?'Listed':item.status,stockWorkflow:{...(item.stockWorkflow||{}),listing:row.kind==='active'?'listed':'ended'},ebayListingSnapshot:{batchId:batch.id,kind:row.kind,listingId:row.listingId,title:row.title,observedAt:batch.observedAt,sourceName:source.name,sha256:source.sha256,sourceRow:row.sourceRow,priceCents:row.kind==='active'?row.priceCents:null,historicalPriceCents:row.kind==='inactive'?row.priceCents:null,quantity:row.quantity,watchers:row.watchers,startRaw:row.startRaw,endRaw:row.endRaw}};
}
export const beforeListingPatch=(item,patch)=>Object.fromEntries(Object.keys(patch).map(k=>[k,item[k]??null]));
export function approveListingRows({items,batches,batchId,selections,now=new Date().toISOString()}){
 const batch=batches.find(b=>b.id===batchId&&isListing(b));if(!batch||!selections.length)throw Error('No reviewed selections.');
 if(batches.filter(isListing).some(b=>Date.parse(b.observedAt)>Date.parse(batch.observedAt)))throw Error('A newer listing report exists; review that instead.');
 const chosen=new Map(),itemIds=new Set(),listingIds=new Set();for(const s of selections){const row=batch.rows.find(r=>r.id===s.rowId),item=items.find(i=>i.id===s.itemId);if(!row||chosen.has(s.rowId)||itemIds.has(s.itemId)||listingIds.has(row.listingId)||batch.rows.some(r=>r.review?.itemId===s.itemId))throw Error('Duplicate or already applied selection.');const patch=listingPatch(batch,row,item,items),before=beforeListingPatch(item,patch);if(JSON.stringify(before)!==JSON.stringify(s.expectedBefore))throw Error('Inventory changed after review. Review again.');chosen.set(s.rowId,{itemId:item.id,before,after:patch,approvedAt:now});itemIds.add(item.id);listingIds.add(row.listingId);}
 const byItem=new Map([...chosen.values()].map(v=>[v.itemId,v.after]));return {items:items.map(i=>byItem.has(i.id)?{...i,...byItem.get(i.id)}:i),batches:batches.map(b=>b.id===batchId?{...b,rows:b.rows.map(r=>chosen.has(r.id)?{...r,review:chosen.get(r.id)}:r)}:b)};
}
export function listingOverview(batch,items){const active=batch.rows.filter(r=>r.kind==='active'),inactive=batch.rows.filter(r=>r.kind==='inactive');const referenced=new Set(batch.rows.flatMap(r=>[r.review?.itemId,r.suggestedItemId]).filter(Boolean));return {active:active.length,inactive:inactive.length,askingCents:active.filter(r=>!r.problems.length).reduce((n,r)=>n+r.priceCents*r.quantity,0),watchers:active.reduce((n,r)=>n+(r.watchers??0),0),withWatchers:active.filter(r=>r.watchers>0).length,applied:batch.rows.filter(r=>r.review).length,missing:items.filter(i=>itemEligible(i)&&readWorkflow(i).values.listing==='listed'&&!referenced.has(i.id)),blocked:batch.rows.filter(r=>r.problems.length).length};}


// A relisted old ID is not a second physical item. Keep the active report intact;
 // approve the replacement only when a later inactive export independently proves it ended.
export function previewRelist({items,batches,batchId,rowId,itemId,inactive,observedAt,now=new Date().toISOString()}){
 const batch=batches.find(b=>b.id===batchId&&isListing(b)),row=batch?.rows.find(r=>r.id===rowId),item=items.find(i=>i.id===itemId);
 if(!batch||!row||row.kind!=="active"||row.review||!itemEligible(item)||batches.some(b=>isListing(b)&&Date.parse(b.observedAt)>Date.parse(batch.observedAt)))throw Error("Choose an unreviewed row in the latest active listing snapshot.");
 if(batch.rows.some(r=>r.review?.itemId===item.id))throw Error("Item was already reviewed in this snapshot.");
 if(!item.ebayItemId||item.ebayItemId===row.listingId||item.ebayListingSnapshot?.listingId!==item.ebayItemId||item.ebayListingSnapshot?.kind!=="active")throw Error("A different existing active listing reference is required.");
 if(!inactive?.source?.name||!hashOk(inactive.source.sha256)||!validTime(observedAt)||Date.parse(observedAt)<Date.parse(batch.observedAt)||Date.parse(observedAt)>Date.parse(now))throw Error("Confirm the later inactive report generation time.");
 const ended=inactive.rows.filter(r=>r.listingId===item.ebayItemId&&r.kind==="inactive");
 if(ended.length!==1||ended[0].soldStatus!=="Unsold"||ended[0].relistStatus!=="Relisted"||ended[0].quantity!==1||!ended[0].endRaw||ended[0].site!=="DE"||!["FIXED_PRICE","FixedPrice"].includes(ended[0].format)||ended[0].problems.some(x=>x!=="Not an ended, unsold and unrelisted listing."))throw Error("Inactive report does not verify the old listing was unsold and relisted.");
 if(batch.rows.some(x=>x.kind==="active"&&x.listingId===item.ebayItemId))throw Error("Previous listing is still active in the saved snapshot.");
 if(![item.ebayTitle,item.listingTitle,item.name].some(v=>norm(v)===norm(row.title))||items.some(x=>x.id!==item.id&&[x.ebayTitle,x.listingTitle,x.name].some(v=>norm(v)===norm(row.title))))throw Error("New listing requires a unique exact title match.");
 const verified={...item,ebayItemId:""};
 const patch=listingPatch(batch,row,verified,items);
 return {batchId,rowId,itemId,before:beforeListingPatch(item,patch),patch,old:{id:ended[0].listingId,title:ended[0].title,endRaw:ended[0].endRaw,sourceRow:ended[0].sourceRow,soldStatus:ended[0].soldStatus,relistStatus:ended[0].relistStatus,source:inactive.source,observedAt}};
}
export function approveRelist({items,batches,inactive,observedAt,selection,now=new Date().toISOString()}){
 const plan=previewRelist({items,batches,batchId:selection.batchId,rowId:selection.rowId,itemId:selection.itemId,inactive,observedAt,now});
 if(JSON.stringify(plan)!==JSON.stringify(selection))throw Error("Relist evidence or inventory changed. Review again.");
 return {items:items.map(i=>i.id===plan.itemId?{...i,...plan.patch}:i),batches:batches.map(b=>b.id===plan.batchId?{...b,rows:b.rows.map(r=>r.id===plan.rowId?{...r,review:{itemId:plan.itemId,before:plan.before,after:plan.patch,relistEvidence:plan.old,approvedAt:now}}:r)}:b)};
}
