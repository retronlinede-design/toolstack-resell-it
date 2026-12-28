import { readWorkflow, workflowReviewReasons, reportListingPriceCents } from "./stockWorkflow.js";
import { NATIVE_EBAY_KIND } from "./nativeEbayImport.js";
import { acquisitionLabel } from "./intakeDetails.js";

export const recordedNumber = value => {const raw=String(value??"").trim().replace(",",".");return /^\d+(?:\.\d{1,2})?$/.test(raw)&&Number.isSafeInteger(Math.round(Number(raw)*100))?Number(raw):null;};
const firstNumber = (...values) => values.map(recordedNumber).find(v=>v!==null) ?? null;
const date = value => typeof value === "string" ? value : "";
const title = value => String(value || "Untitled item");
const status = item => item?.status || "Unknown";
const cents = v => Number.isInteger(v) ? v : null;
const total = (rows, key) => rows.reduce((sum,row)=>sum+(cents(row[key])??0),0);
const personal = item => status(item)==="personal_collection";
const saleState = s => ["Sold","Complete","Returned"].includes(s);
export const isUnsoldStockRow = r => !r.personal && !saleState(r.status) && !["sold","completed","returned"].includes(r.values.order) && !["out","personal","returned"].includes(r.values.stock);
export function stockWorkspace(items=[]) {
  const rows=items.map(item=>{
    const {values,sources}=readWorkflow(item);
    const reasons=workflowReviewReasons(item);
    const priority=reasons.find(x=>x==="Asking price missing") || reasons.find(x=>x==="Classification needs review") || reasons[0] || "";
    return {id:item.id,item,name:title(item.name),status:status(item),date:acquisitionLabel(item),price:values.listing==="listed"&&reportListingPriceCents(item)!==null?reportListingPriceCents(item)/100:firstNumber(item.chosenListingPrice,item.expectedSalePrice),priceSource:values.listing==="listed"&&reportListingPriceCents(item)!==null?"eBay report":"Recorded plan",cost:recordedNumber(item.purchasePrice),values,sources,reasons,priority,personal:personal(item)};
  });
  const keys=["all","unsold","unlisted","draft","listed","ended","missing_price","verify_stock","review","collection"];
  return {rows,counts:Object.fromEntries(keys.map(key=>[key,stockQueue(rows,key).length])),stockCost:stockQueue(rows,"unsold").reduce((acc,r)=>acc+(r.cost??0),0)};
}
export function stockQueue(rows,key) {
  switch(key){
    case "all":return rows;
    case "collection":return rows.filter(r=>r.personal);
    case "review":return rows.filter(r=>!r.personal&&r.reasons.length);
    case "unsold":return rows.filter(isUnsoldStockRow);
    case "listed":case "draft":case "unlisted":case "ended":return rows.filter(r=>isUnsoldStockRow(r)&&r.values.listing===key);
    case "missing_price":return rows.filter(r=>isUnsoldStockRow(r)&&r.values.listing==="listed"&&!(r.price>0));
    case "verify_stock":return rows.filter(r=>isUnsoldStockRow(r)&&r.values.stock==="unknown");
    default:return [];
  }
}
export function salesWorkspace(items=[],records=[]) {
  const byId=new Map(items.map(item=>[item.id,item]));
  const postedIds=new Set();
  const native=records.filter(r=>r.nativeKind===NATIVE_EBAY_KIND&&r.nativeOrder).map(r=>{
    const order=r.nativeOrder; const item=r.nativePosted?byId.get(r.postedItemId||r.matchedItemId):null;
    if(item)postedIds.add(item.id);
    const state=item?readWorkflow(item):null;
    const problems=Array.isArray(order.problems)?order.problems:[];
    return {id:r.id,kind:"report",name:title(order.title||r.itemTitle),date:date(order.saleDate),price:cents(order.itemCents),gross:cents(order.grossCents),postage:cents(order.buyerShippingCents),fees:[order.adFeeCents,order.otherFeeCents,order.baseFeeCents].every(Number.isInteger)?order.adFeeCents+order.otherFeeCents+order.baseFeeCents:null,label:cents(order.labelCostCents),posted:!!r.nativePosted,blocked:problems.length>0,problems,item,legacyStatus:item?status(item):"",payment:order.paidDate?"paid":state?.values.payment||"unknown",fulfilment:order.shippedDate?"shipped":state?.values.fulfilment||"unknown",orderState:state?.values.order||"unknown",reportId:order.orderId,shippedDate:date(order.shippedDate),paidDate:date(order.paidDate),state};
  });
  const legacy=items.filter(i=>!personal(i)&&saleState(status(i))&&!postedIds.has(i.id)).map(item=>{
    const state=readWorkflow(item);const price=firstNumber(item.finalSalePrice,item.salePrice);
    return {id:"legacy:"+item.id,kind:"legacy",name:title(item.name),date:date(item.saleDate),price:price===null?null:Math.round(price*100),gross:null,postage:null,fees:null,label:null,posted:false,blocked:false,problems:[],item,legacyStatus:status(item),payment:state.values.payment,fulfilment:state.values.fulfilment,orderState:state.values.order,reportId:"",state};
  });
  const rows=[...native,...legacy];const priced=native.filter(r=>!r.blocked&&[r.price,r.gross,r.postage,r.fees,r.label].every(Number.isInteger));
  const gross=total(priced,"gross"),fees=total(priced,"fees"),labels=total(priced,"label");
  const counts=Object.fromEntries(["orders","posted","sold","complete","dispatch","shipped","unmatched","legacy","returns"].map(key=>[key,salesQueue(rows,key).length]));
  return {rows,native,legacy,counts,summary:{item:total(priced,"price"),postage:total(priced,"postage"),gross,fees,labels,net:gross-fees-labels,incomplete:native.length-priced.length}};
}
export function salesQueue(rows,key) {
  switch(key){
    case "orders":return rows.filter(r=>r.kind==="report");
    case "posted":return rows.filter(r=>r.kind==="report"&&r.posted&&r.item);
    case "sold":return rows.filter(r=>r.item&&r.legacyStatus==="Sold");
    case "complete":return rows.filter(r=>r.item&&r.legacyStatus==="Complete");
    case "dispatch":return rows.filter(r=>["awaiting_dispatch","packed"].includes(r.fulfilment));
    case "shipped":return rows.filter(r=>r.fulfilment==="shipped");
    case "unmatched":return rows.filter(r=>r.kind==="report"&&(!r.posted||!r.item||r.blocked));
    case "legacy":return rows.filter(r=>r.kind==="legacy");
    case "returns":return rows.filter(r=>r.legacyStatus==="Returned"||r.orderState==="returned"||r.fulfilment==="returned"||["refunded","partial_refund"].includes(r.payment));
    default:return [];
  }
}
export function filterWorkspaceRows(rows,search="",sort="recent") {
 const q=String(search).trim().toLowerCase();
 return rows.filter(r=>[r.name,r.status,r.legacyStatus,r.date,r.reportId,r.item?.name,r.item?.stockLocation,r.item?.brand,r.item?.model,r.item?.researchSerial,r.priority,r.payment,r.fulfilment].some(v=>typeof v==="string"&&v.toLowerCase().includes(q))).sort((a,b)=>sort==="alpha"?a.name.localeCompare(b.name):sort==="price"?(b.price??-Infinity)-(a.price??-Infinity)||a.name.localeCompare(b.name):b.date.localeCompare(a.date)||a.name.localeCompare(b.name));
}
