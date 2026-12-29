import { stockWorkspace, recordedNumber, isUnsoldStockRow } from "./workspaceQueues.js";
import { reportListingPriceCents } from "./stockWorkflow.js";
import { listingWarnings } from "./ebayListingTemplate.js";
import { draftCandidate, draftEligible } from "./ebayDraftExport.js";
import { DEFAULT_CLASSIFICATION } from "./resellitSchema.js";
import { taxPreparationCsv } from "./taxPreparation.js";

const trim=v=>String(v??"").trim();
const cents=v=>{const n=recordedNumber(v);return n===null?null:Math.round(n*100);};
const positiveCents=v=>{const n=cents(v);return n!==null&&n>0?n:null;};
const validParcel=v=>/^\d+(?:[.,]\d{1,3})?$/.test(trim(v))&&Number(trim(v).replace(",","."))>0;
const canonical=v=>trim(v).normalize("NFKC").replace(/\s+/g," ").toLowerCase();
const groups={reconcile:"Reconcile",verify:"Verify stock",details:"Complete details",listing:"Prepare listing",acquisition:"Verify acquisition"};
const successfulOrder=r=>r?.nativePosted && (r.postedItemId||r.matchedItemId);
const physicalConfirmed=r=>r.values.stock==="available";
const listingId=i=>trim(i.ebayItemId);
const sum=(rows,key)=>rows.reduce((n,r)=>n+(r[key]??0),0);

export function buildStockInventoryReport(items=[],records=[],batches=[]){
 const model=stockWorkspace(items), ids=new Map(), soldIds=new Set(records.filter(successfulOrder).map(r=>r.postedItemId||r.matchedItemId));
 for(const i of items){const id=listingId(i);if(id)ids.set(id,(ids.get(id)||0)+1);}
 const latest=batches.filter(b=>b.nativeKind==="ebay-listings-v1"&&Array.isArray(b.rows)&&Number.isFinite(Date.parse(b.observedAt))).sort((a,b)=>Date.parse(b.observedAt)-Date.parse(a.observedAt))[0];
 const latestActive=new Set(latest?.rows.filter(r=>r.kind==="active").map(r=>r.listingId)||[]);
 const rows=model.rows.map(r=>{
   const i=r.item,unsold=isUnsoldStockRow(r),issues=[];
   const add=(code,group,label,severity=2)=>{if(!issues.some(x=>x.code===code))issues.push({code,group,label,severity});};
   const snapshot=i.ebayListingSnapshot, reportPrice=r.values.listing==="listed"?reportListingPriceCents(i):null, plannedPrice=positiveCents(i.chosenListingPrice), minimumPrice=positiveCents(i.minimumAcceptPrice), cost=cents(i.purchasePrice);
   if(unsold){
     if(soldIds.has(i.id))add("posted-order","reconcile","Posted sale linked to unsold stock",3);
     if(listingId(i)&&ids.get(listingId(i))>1)add("duplicate-listing","reconcile","Same eBay listing ID linked to multiple items",3);
     if(r.values.listing==="listed"&&["out","reserved","personal","returned"].includes(r.values.stock))add("unavailable","reconcile","Active listing but stock unavailable or reserved",3);
     if(r.reasons.includes("New workflow differs from legacy register"))add("status-conflict","reconcile","Recorded workflow conflicts with legacy status",3);
     if(r.values.stock==="unknown")add("physical","verify","Physical stock not confirmed",2);
     if(!["none","unknown"].includes(r.values.order))add("order-review","reconcile","Order state requires review",3);
     if(r.values.listing==="listed"){
       if(r.price==null||r.price<=0)add("price-missing","reconcile","Recorded active listing has no usable asking price",3);
       if(reportPrice===null)add("report-missing","reconcile","No matched active price snapshot",2);
       if(latest&&listingId(i)&&!latestActive.has(listingId(i)))add("not-in-latest","reconcile","Listing ID absent from latest imported active report; verify live",2);
       if(reportPrice!==null&&plannedPrice!==null&&reportPrice!==plannedPrice)add("price-drift","reconcile","Recorded plan differs from report price; check eBay first",2);
       if(snapshot?.kind==="active"&&snapshot.listingId===listingId(i)&&trim(snapshot.title)&&trim(i.ebayTitle||i.listingTitle)&&canonical(snapshot.title)!==canonical(i.ebayTitle||i.listingTitle))add("title-drift","reconcile","Saved title differs from imported report title",2);
     }
     if(!trim(i.brand)||!trim(i.model))add("identity","details","Brand or model not recorded (confirm applicability)",1);
     if(!trim(i.conditionGrade))add("condition","details","Condition grade not recorded",2);
     if(!Array.isArray(i.itemSpecifics)||!i.itemSpecifics.some(x=>trim(x.name)&&trim(x.value)))add("specifics","details","No structured item specifics",1);
     if(!["packageWeightKg","packageLengthCm","packageWidthCm","packageHeightCm"].every(k=>validParcel(i[k])))add("parcel","details","Packed weight or dimensions missing",1);
     if(!trim(i.ebayCategoryId)||!/^[1-9]\d{0,11}$/.test(trim(i.ebayCategoryId)))add("category","listing","Verified eBay category ID not recorded",1);
     if(!plannedPrice)add("planned-price","listing","No positive chosen listing price",2);
     if(minimumPrice!==null&&(plannedPrice===null||minimumPrice>plannedPrice))add("minimum","listing","Minimum offer exceeds or lacks asking price",2);
     if(cost===null)add("cost","acquisition","Acquisition cost unknown",2);
     if(!trim(i.purchaseDate)&&!trim(i.purchaseYear))add("acquisition-date","acquisition","Acquisition date/year unknown",1);
     if(!trim(i.classification)||i.classification===DEFAULT_CLASSIFICATION||i.classification==="Unsure / Review Later")add("classification","acquisition","Seller classification needs review",2);
     if(["pre_registration","business"].includes(i.sellerClassification))add("business","acquisition","Business stock: confirm registration and seller setup before listing",2);
     const warnings=listingWarnings(i);if(warnings.length)add("copy-review","listing","Listing Studio: "+warnings.join("; "),2);
     if(r.values.listing==="draft"||r.values.listing==="unlisted"){
       if(!draftEligible(i))add("draft-eligibility","reconcile","Draft or unlisted state conflicts with existing listing, sale or stock record",2);
       else if(!warnings.length){const draftWarnings=draftCandidate(i,i.ebayCategoryId).warnings.filter(w=>!w.includes("category ID"));if(draftWarnings.length)add("draft-export","listing","Draft export checks: "+draftWarnings.join("; "),2);}
     }
   } else if(r.values.listing==="listed"&&!r.personal&&(soldIds.has(i.id)||["sold","completed","returned"].includes(r.values.order)||["Sold","Complete","Returned"].includes(i.status)||["out","personal","returned"].includes(r.values.stock))){
     add("status-conflict","reconcile","Active listing conflicts with recorded sale or unavailable stock",3);
   }
   const ready=unsold&&physicalConfirmed(r)&&draftEligible(i)&&i.sellerClassification==="private"&&i.classification==="Private Sale / Personal Collection"&&issues.length===0&&draftCandidate(i,i.ebayCategoryId).warnings.length===0;
   issues.sort((a,b)=>b.severity-a.severity||a.label.localeCompare(b.label));
   return {id:r.id,name:r.name,item:i,status:r.status,values:r.values,unsold,personal:r.personal,priceSource:r.priceSource,askingCents:r.price>0?Math.round(r.price*100):null,reportedPriceCents:reportPrice,plannedPriceCents:plannedPrice,minimumPriceCents:minimumPrice,costCents:cost,reportDate:reportPrice!==null?snapshot.observedAt||"":null,issues,ready,priority:issues[0]?.severity||0};
 });
 const unsold=rows.filter(r=>r.unsold),active=unsold.filter(r=>r.values.listing==="listed");
 const summary={total:rows.length,unsold:unsold.length,active:active.length,drafts:unsold.filter(r=>r.values.listing==="draft").length,
  ended:unsold.filter(r=>r.values.listing==="ended").length,collection:rows.filter(r=>r.personal).length,unverified:unsold.filter(r=>r.values.stock==="unknown").length,
  confirmed:unsold.filter(physicalConfirmed).length,knownCostCents:sum(unsold,"costCents"),unknownCost:unsold.filter(r=>r.costCents===null).length,
  askingValueCents:sum(active,"askingCents"),unpricedActive:active.filter(r=>r.askingCents===null).length,priceDifferences:active.filter(r=>r.issues.some(f=>f.code==="price-drift")).length,
  action:rows.filter(r=>r.issues.length).length,ready:rows.filter(r=>r.ready).length,groups:Object.fromEntries(Object.keys(groups).map(k=>[k,rows.filter(r=>r.issues.some(f=>f.group===k)).length]))};
 return {rows,summary,latestObservedAt:latest?.observedAt||"",groups};
}
export function filterStockInventoryReport(rows,filter="action",query="",sort="priority"){
 const q=canonical(query);
 const result=rows.filter(r=>(filter==="all"||filter==="action"&&r.issues.length>0||filter==="unsold"&&r.unsold||filter==="active"&&r.unsold&&r.values.listing==="listed"||filter==="ready"&&r.ready||r.issues.some(i=>i.group===filter))&&canonical([r.name,r.item.brand,r.item.model,r.id,r.status,...r.issues.map(i=>i.label)].join(" ")).includes(q));
 return result.sort((a,b)=>sort==="name"?a.name.localeCompare(b.name):sort==="value"?(b.askingCents??-1)-(a.askingCents??-1)||a.name.localeCompare(b.name):b.priority-a.priority||b.issues.length-a.issues.length||a.name.localeCompare(b.name));
}
const amount=v=>v===null?"":(v/100).toFixed(2);
export function stockInventoryCsv(rows){
 return taxPreparationCsv({columns:["Stock ID","Product","Recorded status","Physical stock","Listing state","Order state","Purchase cost EUR","Planned asking EUR","Imported report EUR","Report observation","Minimum EUR","Action groups","Review reasons","Draft preparation ready"],rows:rows.map(r=>[r.id,r.name,r.status,r.values.stock,r.values.listing,r.values.order,amount(r.costCents),amount(r.plannedPriceCents),amount(r.reportedPriceCents),r.reportDate||"",amount(r.minimumPriceCents),[...new Set(r.issues.map(i=>groups[i.group]))].join(" | "),r.issues.map(i=>i.label).join(" | "),r.ready?"Yes":"No"])});
}
