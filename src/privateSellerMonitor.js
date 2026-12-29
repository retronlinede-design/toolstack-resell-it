import {reportFinance,financeClassification} from "./financeFoundation.js";
import {validFinanceDate} from "./financeEvidence.js";
import {isSoldStatus} from "./resellitLogic.js";
import {NATIVE_EBAY_KIND} from "./nativeEbayImport.js";
import {profitPeriods} from "./profitReport.js";
export const SELLER_MONITOR_RULES={
 jurisdiction:"Germany",reviewed:"2026-12-29",transactions:30,considerationCents:200000,
 sources:[
 {title:"PStTG section 4 - excluded providers",url:"https://www.gesetze-im-internet.de/psttg/__4.html"},
 {title:"PStTG section 5 - consideration",url:"https://www.gesetze-im-internet.de/psttg/__5.html"},
 {title:"eBay DAC7 reporting obligations",url:"https://www.ebay.de/help/selling/selling/dac7-sales-reporting-obligations?id=5394"},
 {title:"IHK - private versus commercial activity",url:"https://www.ihk.de/darmstadt/produktmarken/gruendung/basisinformationen/abgrenzung-2538330"}
 ],
 notice:"Platform reporting is not a tax exemption or permission to trade privately. Regular profit-oriented purchasing for resale can be commercial even below these reporting thresholds."
};
const trim=v=>String(v??"").trim();
const key=r=>trim(r?.orderId)&&trim(r?.transactionId)?trim(r.orderId)+":"+trim(r.transactionId):"";
const validCents=v=>Number.isSafeInteger(v)&&v>=0;
const inYear=(v,y)=>validFinanceDate(v)&&v.startsWith(y);
const sum=(rows,k)=>rows.reduce((n,r)=>n+(r[k]??0),0);
export const sellerMonitorYears=profitPeriods;
export function reportingIndicator(count,cents){
 if(count==null&&cents==null)return "no-data";
 if(count>=30||cents>=200000)return "threshold-indicated";
 if(count>=24||cents>=160000)return "approaching";
 return "not-indicated";
}
export function officialComparison(m,{count="",amount=""}={}){
 const n=trim(count),v=trim(amount).replace(",",".");
 const countNumber=/^\d+$/.test(n)?Number(n):null;
 const amountNumber=/^\d+(?:\.\d{1,2})?$/.test(v)?Math.round(Number(v)*100):null;
 if(!validCents(countNumber)||!validCents(amountNumber))return null;
 return {count:countNumber,considerationCents:amountNumber,
 countDifference:m.orderCount==null?null:countNumber-m.orderCount,
 lineDifference:m.lineCount==null?null:countNumber-m.lineCount,
 considerationDifference:m.estimatedConsiderationCents==null?null:amountNumber-m.estimatedConsiderationCents,
 indicator:reportingIndicator(countNumber,amountNumber),verification:"User-entered comparison only; not independently verified"};
}
export function buildPrivateSellerMonitor({items=[],batches=[],records=[],year,generatedAt=new Date().toISOString()}){
 year=String(year);
 if(!/^\d{4}$/.test(year))throw Error("Select a four-digit year");
 const native=batches.filter(b=>b.nativeKind===NATIVE_EBAY_KIND);
 const allRows=native.flatMap(b=>b.rows||[]);
 const report=reportFinance(batches,records,year);
 const selected=allRows.filter(r=>inYear(r.saleDate,year));
 const movements=native.flatMap(b=>b.transactionRows||[]);
 const rows=report.orders.filter(o=>inYear(o.date,year)).map(o=>{
 const candidates=allRows.filter(r=>key(r)===o.key),source=candidates[0];
 const linked=records.filter(r=>r.nativeKind===NATIVE_EBAY_KIND&&r.nativePosted===true&&r.postingStatus==="posted"&&key(r.nativeOrder||r)===o.key);
 const matches=linked.length===1?items.filter(i=>i.id===linked[0].postedItemId):[],item=matches.length===1?matches[0]:null;
 const flags=[];
 if(!source||candidates.some(r=>r.paidDate!==source.paidDate||r.shippedDate!==source.shippedDate||r.listingId!==source.listingId||r.quantity!==source.quantity))flags.push("Source identity or completion status differs");
 if(!validFinanceDate(source?.paidDate))flags.push("Payment not confirmed");
 if(!validFinanceDate(source?.shippedDate))flags.push("Dispatch not confirmed");
 if(o.needsReview)flags.push("Source row requires review");
 if(!validCents(o.grossCents)||o.feeIncomplete||!validCents(o.feeCents)||o.feeCents>o.grossCents||candidates.some(r=>![r.baseFeeCents,r.adFeeCents,r.otherFeeCents].every(validCents)))flags.push("Fee or amount incomplete");
 if(source&&movements.some(r=>["refund","dispute","unknown"].includes(r.type)&&trim(r.orderId)&&r.orderId===source.orderId))flags.push("Refund, dispute or unsupported movement");
 if(item&&(["cancelled","returned"].includes(item.stockWorkflow?.order)||item.stockWorkflow?.fulfilment==="returned"||["refunded","partial_refund"].includes(item.stockWorkflow?.payment)))flags.push("Stock record shows a return or cancellation");
 return {key:o.key,orderId:trim(source?.orderId),date:o.date,title:o.title,quantity:source?.quantity??null,itemId:item?.id||null,classification:item?financeClassification(item):"review",posted:!!item,
 grossCents:o.grossCents,feeCents:o.feeIncomplete?null:o.feeCents,estimatedConsiderationCents:flags.length?null:o.grossCents-o.feeCents,flags,sourceBatchIds:o.sourceBatchIds};
 });
 const usable=rows.filter(r=>r.estimatedConsiderationCents!==null);
 const count=usable.length?new Set(usable.map(r=>r.orderId)).size:null,lineCount=usable.length||null;
 const estimate=usable.length?sum(usable,"estimatedConsiderationCents"):null,gaps=[];
 if(!selected.length)gaps.push("No native eBay order data for the selected year. This is not proof of no sales.");
 gaps.push("Coverage of all accounts, sales and the whole calendar year is unverified. Imported reports do not identify the seller account.");
 if(report.excludedOrders)gaps.push(report.excludedOrders+" source order rows excluded by finance reconciliation.");
 if(rows.length!==usable.length)gaps.push((rows.length-usable.length)+" unique source rows held out of the estimate pending review.");
 const invalidDateRows=allRows.filter(r=>!validFinanceDate(r.saleDate)).length;
 if(invalidDateRows)gaps.push(invalidDateRows+" source rows have unresolved dates.");
 if(movements.some(r=>["refund","dispute","unknown"].includes(r.type)&&inYear(r.sourceDate,year)))gaps.push("Refund, dispute or unsupported transaction rows exist. Reconcile these against the official report; totals may differ.");
 const linkedIds=new Set(rows.map(r=>r.itemId).filter(Boolean));
 const soldOutside=items.filter(i=>isSoldStatus(i)&&(inYear(i.saleDate,year)||!validFinanceDate(i.saleDate))&&!linkedIds.has(i.id)).map(i=>({id:i.id,title:trim(i.name),date:i.saleDate||"",classification:financeClassification(i)}));
 if(soldOutside.length)gaps.push(soldOutside.length+" sold stock records lack a selected-year posted report link (including unresolved dates). Do not add these to report totals.");
 const stockReview=items.filter(i=>!isSoldStatus(i)&&["Draft","Listed","Stock","In Stock","Available"].includes(i.status)&&financeClassification(i)!=="private").map(i=>({id:i.id,title:trim(i.name),status:i.status,classification:financeClassification(i)}));
 const groups=["private","business","review"].map(classification=>({classification,count:rows.filter(r=>r.classification===classification).length}));
 return {schemaVersion:1,year,generatedAt,rules:SELLER_MONITOR_RULES,officialVerified:false,coverageVerified:false,
 orderCount:count,lineCount,sourceLineCount:rows.length||null,estimatedConsiderationCents:estimate,
 grossCents:usable.length?sum(usable,"grossCents"):null,feesCents:usable.length?sum(usable,"feeCents"):null,shippingLabelsCents:report.orderCount?report.labelCostCents:null,
 indicator:reportingIndicator(lineCount,estimate),groups,rows,soldOutside,stockReview,gaps,
 sources:report.sources.filter(s=>native.some(b=>b.id===s.id&&(b.rows||[]).some(r=>inYear(r.saleDate,year)))).map(s=>({id:s.id,importedAt:s.importedAt,files:trim(s.sourceFileName).split(" + ").map(f=>f.split(/[/\\]/).pop()).join(" + ")}))};
}