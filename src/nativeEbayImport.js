import { parseEbayCsv, normalizeEbayImportRecord } from "./ebayImport.js";
export const NATIVE_EBAY_KIND="german-ebay-pair-v1";
const clean=v=>String(v??"").trim();
const absent=v=>!clean(v)||["--","-"].includes(clean(v));
const euros=c=>c==null?"":(c/100).toFixed(2);
const orderIdOk=v=>/^\d{2}-\d{5}-\d{5}$/.test(clean(v));
const monthMap={jan:1,feb:2,mar:3,maer:3,apr:4,may:5,mai:5,jun:6,jul:7,aug:8,sep:9,oct:10,okt:10,nov:11,dec:12,dez:12};
const fold=v=>clean(v).normalize("NFKD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/ß/g,"ss");
export function ebayCalendarDate(value){
  if(absent(value))return "";
  const s=clean(value);let y,m,d;const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(iso){[,y,m,d]=iso;}else{
    const x=s.match(/^(\d{1,2})[-.\s]+([\p{L}]+)\.?[-\s]+(\d{2}|\d{4})$/u);
    if(!x)throw Error("Unsupported eBay calendar date: "+s);
    d=x[1];m=monthMap[fold(x[2]).slice(0,3)];y=x[3].length===2?"20"+x[3]:x[3];
  }
  const yy=Number(y),mm=Number(m),dd=Number(d);
  const dt=new Date(Date.UTC(yy,mm-1,dd));
  if(!m||yy<2000||yy>2100||dt.getUTCFullYear()!==yy||dt.getUTCMonth()!==mm-1||dt.getUTCDate()!==dd)throw Error("Invalid eBay calendar date: "+s);
  return String(yy)+"-"+String(mm).padStart(2,"0")+"-"+String(dd).padStart(2,"0");
}
export function germanMoneyCents(value,{required=false}={}){
  if(absent(value)){if(required)throw Error("Required euro amount is missing");return null;}
  const s=clean(value).replace(/[\u00A0\u202F\s]/g,"").replace(/(?:EUR|€)$/i,"");
  if(!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(s))throw Error("Invalid German euro amount: "+clean(value));
  const [whole,fraction=""]=s.replace(/\./g,"").split(",");
  const n=Number(whole)*100+(s.startsWith("-")?-1:1)*Number(fraction.padEnd(2,"0"));
  if(!Number.isSafeInteger(n))throw Error("Euro amount outside supported range");
  return n;
}
function findHeader(text,required){
  const lines=String(text).replace(/^\uFEFF/,"").split(/\r?\n/);
  const header=lines.slice(0,50).findIndex(line=>required.every(k=>line.includes(k)));
  if(header<0)throw Error("Unrecognized German eBay report header. Choose the correct Seller Hub CSV.");
  const csv=parseEbayCsv(lines.slice(header).join("\n"),";");
  if(required.some(k=>!csv.columns.includes(k)))throw Error("Required German report columns are missing.");
  return csv.rows;
}
const orderRequire=["Verkaufsprotokollnummer","Bestellnummer","Artikelnummer","Angebotstitel","Anzahl","Verkauft für","Verpackung und Versand","Gesamtbetrag","Verkauft am","Zahlungsdatum","Verschickt am - Datum","Transaktionsnummer"];
const paymentRequire=["Datum der Transaktionserstellung","Typ","Bestellnummer","Betrag abzügl. Kosten","Artikelnr.","Transaktionsnummer","Angebotstitel","Stückzahl","Zwischensumme Artikel","Verpackung und Versand","Transaktionsbetrag (inkl. Kosten)","Transaktionswährung","Beschreibung"];
export function parseGermanOrders(text){
  const rows=findHeader(text,orderRequire);const result=[];const seen=new Set();let reportedCount=null;
  for(const r of rows){
    if(!orderIdOk(r.Bestellnummer)){if(absent(r.Artikelnummer)&&absent(r["Verkauft am"])){if(/Verkaufsprotokoll.*heruntergeladen/i.test(clean(r.Bestellnummer))){reportedCount=Number(r.Verkaufsprotokollnummer);continue;}if(/^Verkäufername *:/i.test(clean(r.Verkaufsprotokollnummer)))continue;}throw Error("Malformed order row; no records imported.");}
    const id=clean(r.Bestellnummer),transactionId=clean(r.Transaktionsnummer),listingId=clean(r.Artikelnummer);const key=id+"|"+transactionId;
    if(absent(transactionId)||absent(listingId)||seen.has(key))throw Error("Missing/duplicate order identity: "+id);seen.add(key);
    const itemCents=germanMoneyCents(r["Verkauft für"],{required:true}),buyerShippingCents=germanMoneyCents(r["Verpackung und Versand"],{required:true}),grossCents=germanMoneyCents(r.Gesamtbetrag,{required:true});
    const quantity=Number(r.Anzahl),saleDate=ebayCalendarDate(r["Verkauft am"]);
    if(!saleDate||!Number.isInteger(quantity)||quantity<1||itemCents<0||buyerShippingCents<0||grossCents!==itemCents+buyerShippingCents)throw Error("Order amount or quantity requires review: "+id);
    result.push({orderId:id,transactionId,listingId,sourceRef:clean(r.Verkaufsprotokollnummer),title:clean(r.Angebotstitel),sku:absent(r.Bestandseinheit)?"":clean(r.Bestandseinheit),quantity,saleDate,paidDate:ebayCalendarDate(r.Zahlungsdatum),shippedDate:ebayCalendarDate(r["Verschickt am - Datum"]),itemCents,buyerShippingCents,grossCents,currency:"EUR"});
  }
  if(!result.length)throw Error("No order rows found.");
  if(reportedCount!==null&&reportedCount!==result.length)throw Error("eBay footer count differs from valid order rows.");
  return result;
}
const transactionTypes={"Bestellung":"order","Versandetikett":"shipping","Andere Gebühr":"fee","Auszahlung":"payout","Kauf":"purchase","Rückerstattung":"refund","Fall":"dispute","Zahlungsstreitfall":"dispute"};
export function parseGermanPayments(text){
  return findHeader(text,paymentRequire).filter(r=>!absent(r.Typ)).map(r=>{
    const type=transactionTypes[clean(r.Typ)]||"unknown",sourceDate=ebayCalendarDate(r["Datum der Transaktionserstellung"]),currency=clean(r.Transaktionswährung);
    if(!sourceDate||(currency!=="EUR"&&!(type==="purchase"&&absent(currency))))throw Error("Unsupported transaction currency/date; import stopped.");
    const netCents=germanMoneyCents(r["Betrag abzügl. Kosten"],{required:type!=="purchase"}),grossCents=germanMoneyCents(r["Transaktionsbetrag (inkl. Kosten)"],{required:type!=="purchase"});
    const orderId=orderIdOk(r.Bestellnummer)?clean(r.Bestellnummer):"";
    return {type,sourceType:clean(r.Typ),sourceDate,currency,orderId:type==="purchase"?"":orderId,transactionId:type==="order"?clean(r.Transaktionsnummer):"",listingId:type==="order"?clean(r["Artikelnr."]):"",itemCents:type==="order"?germanMoneyCents(r["Zwischensumme Artikel"],{required:true}):null,buyerShippingCents:type==="order"?germanMoneyCents(r["Verpackung und Versand"],{required:true}):null,netCents,grossCents,isAdvertising:type==="fee"&&/basis.anzeigen|promoted listings/i.test(clean(r.Beschreibung)),quantity:type==="order"?Number(r.Stückzahl):null};
  });
}
const tokens=v=>fold(v).replace(/[^a-z0-9]+/g," ").split(/\s+/).filter(t=>t.length>1&&!["der","die","das","und","mit","fur","vintage","retro","ovp","neu","stuck","test","getestet"].includes(t));
function titleScore(a,b){
  const aa=tokens(a),bb=tokens(b);if(!aa.length||!bb.length)return 0;
  if(aa.join(" ")===bb.join(" "))return 100;
  const av=new Set(aa),bv=new Set(bb);const intersection=[...av].filter(x=>bv.has(x));const exactModels=intersection.filter(x=>/\d/.test(x)).length;
  const aShare=intersection.length/av.size,bShare=intersection.length/bv.size;
  if(intersection.length<2)return 0;
  return Math.min(95,Math.round(45*Math.max(aShare,bShare)+30*Math.min(aShare,bShare)+Math.min(18,exactModels*9)));
}
export function nativeMatchSuggestions(order,items){
  return items.map(item=>{
    const exactId=clean(item.ebayItemId)&&clean(item.ebayItemId)===order.listingId;
    const exactTx=clean(item.ebayTransactionId)&&clean(item.ebayTransactionId)===order.transactionId;
    const title=Math.max(...[item.name,item.listingTitle,item.ebayTitle].map(v=>titleScore(order.title,v)));
    const sku=order.sku&&[item.sku,item.customLabel].some(v=>clean(v)===order.sku);
    const score=exactTx||exactId||sku?110:title;
    return {itemId:item.id,score,reason:exactTx?"Transaction ID":exactId?"Listing ID":sku?"SKU":score===100?"Exact normalized title":"Title/model similarity"};
  }).filter(x=>x.score>=45).sort((a,b)=>b.score-a.score).slice(0,5);
}
export function reconcileGermanReports(orders,payments,items){
  if(!payments.length)throw Error("No payment transaction rows found.");
  const grouped=new Map();for(const t of payments)if(t.orderId){const a=grouped.get(t.orderId)||[];a.push(t);grouped.set(t.orderId,a);}
  const rows=orders.map(o=>{
    const tx=grouped.get(o.orderId)||[];const sales=tx.filter(x=>x.type==="order");
    const problems=[];
    if(o.quantity!==1)problems.push("Multi-quantity order requires stock allocation");
    if(!o.paidDate)problems.push("Payment not confirmed");
    if(sales.length!==1)problems.push("Exactly one payment sale row required");
    const s=sales[0];
    if(s&&[s.transactionId!==o.transactionId,s.listingId!==o.listingId,s.quantity!==o.quantity,s.itemCents!==o.itemCents,s.buyerShippingCents!==o.buyerShippingCents,s.grossCents!==o.grossCents,s.netCents>s.grossCents,s.netCents<0].some(Boolean))problems.push("Order and transaction report disagree");
    if(tx.some(x=>["refund","dispute","unknown"].includes(x.type)))problems.push("Refund, dispute or unsupported transaction requires manual review");
    const ads=tx.filter(x=>x.type==="fee"&&x.isAdvertising),fees=tx.filter(x=>x.type==="fee"&&!x.isAdvertising),labels=tx.filter(x=>x.type==="shipping");
    const sum=a=>a.reduce((n,x)=>n+x.netCents,0);
    const adFeeCents=-sum(ads),otherFeeCents=-sum(fees),baseFeeCents=s?s.grossCents-s.netCents:null,labelCostCents=labels.length?-sum(labels):null;
    if([adFeeCents,otherFeeCents,baseFeeCents,labelCostCents].some(x=>x!=null&&x<0))problems.push("Fee credit requires review");
    const candidates=nativeMatchSuggestions(o,items),best=candidates[0],second=candidates[1];
    const suggestedItemId=best&&best.score>=55&&(!second||best.score-second.score>=7)?best.itemId:"";
    return {...o,adFeeCents,otherFeeCents,baseFeeCents,labelCostCents,problems,candidates,suggestedItemId};
  });
  const sumField=k=>rows.reduce((n,r)=>n+(r[k]??0),0);
  const reportOrderKeys=new Set(orders.map(x=>x.orderId+"|"+x.transactionId));
  const extraPayments=payments.filter(x=>x.type==="order"&&!reportOrderKeys.has(x.orderId+"|"+x.transactionId));
  const orderIds=new Set(orders.map(x=>x.orderId));
  const orphanCosts=payments.filter(x=>["fee","shipping","refund","dispute","unknown"].includes(x.type)&&(!x.orderId||!orderIds.has(x.orderId)));
  const summary={orders:rows.length,units:sumField("quantity"),itemCents:sumField("itemCents"),buyerShippingCents:sumField("buyerShippingCents"),grossCents:sumField("grossCents"),adFeeCents:sumField("adFeeCents"),otherFeeCents:sumField("otherFeeCents"),baseFeeCents:sumField("baseFeeCents"),labelCostCents:sumField("labelCostCents"),missingLabelCosts:rows.filter(x=>x.labelCostCents==null).length,blocked:rows.filter(x=>x.problems.length).length,unmatched:rows.filter(x=>!x.suggestedItemId).length,extraPaymentSales:extraPayments.length,orphanCostRows:orphanCosts.length,payoutCents:-payments.filter(x=>x.type==="payout").reduce((n,x)=>n+x.netCents,0),purchaseDebitCents:-payments.filter(x=>x.type==="purchase").reduce((n,x)=>n+(x.netCents??0),0),purchaseDebitUnknown:payments.filter(x=>x.type==="purchase"&&x.netCents==null).length};
  summary.netBeforeStockCents=summary.grossCents-summary.adFeeCents-summary.otherFeeCents-summary.baseFeeCents-summary.labelCostCents;
  return {rows,summary};
}
export function makeNativeBatch({orders,payments,sources,items,existingRecords=[],existingBatches=[],now=new Date().toISOString()}){
  if(!Array.isArray(sources)||sources.length!==2||sources.some(s=>!s.name||!/^[a-f\d]{64}$/i.test(s.sha256)))throw Error("Original source hashes required.");
  const id="ebay-native:"+sources.map(x=>x.sha256).join(":");
  if(existingBatches.some(x=>x.id===id))throw Error("These reports are already saved; open the existing reconciliation.");
  const review=reconcileGermanReports(orders,payments,items);
  if(review.summary.extraPaymentSales)throw Error("Payment report includes sales not found in the order report. Select matching date ranges.");
  const known=new Set(existingRecords.flatMap(x=>[x.orderId&&"o:"+x.orderId,x.transactionId&&"t:"+x.transactionId]).filter(Boolean));
  if(review.rows.some(x=>known.has("o:"+x.orderId)||known.has("t:"+x.transactionId)))throw Error("One or more orders already exist in imported reports. Use the existing reconciliation to avoid double counting.");
  const batch={id,nativeKind:NATIVE_EBAY_KIND,month:review.rows[0].saleDate.slice(0,7),sourceFileName:sources.map(x=>x.name).join(" + "),sources,importedAt:now,columns:["orderId","transactionId","title","saleDate","itemCents","buyerShippingCents","grossCents"],rows:review.rows.map(({candidates,suggestedItemId,...row})=>row),transactionRows:payments,summary:review.summary};
  const records=review.rows.map(row=>normalizeEbayImportRecord({id:"native-order:"+row.orderId+":"+row.transactionId,batchId:id,sourceRowIndex:0,sourceFileName:batch.sourceFileName,importedAt:now,transactionType:"order",orderId:row.orderId,transactionId:row.transactionId,itemIdCandidate:row.listingId,itemTitle:row.title,sku:row.sku,saleDate:row.saleDate,saleAmount:euros(row.itemCents),buyerShipping:euros(row.buyerShippingCents),platformFee:euros(row.baseFeeCents),promotedFee:euros(row.adFeeCents),otherFee:euros(row.otherFeeCents),shippingLabelCost:euros(row.labelCostCents),currency:"EUR",candidateMatches:row.candidates,matchStatus:row.suggestedItemId?"suggested":"unmatched",mappingStatus:row.problems.length?"needs_review":"mapped",nativeKind:NATIVE_EBAY_KIND,nativeOrder:row,nativePosted:false}));
  return {batch,records};
}
export function nativeOrderPatch(record,item){
  const r=record.nativeOrder;
  if(!r||record.nativeKind!==NATIVE_EBAY_KIND||record.nativePosted||r.problems.length)throw Error("Order is blocked or already posted.");
  if(!item||item.ebayTransactionId&&item.ebayTransactionId!==r.transactionId)throw Error("Item is linked to a different sale.");
  if(!["Draft","Listed","Sold","Complete"].includes(item.status)||["cancelled","returned"].includes(item.stockWorkflow?.order)||["returned"].includes(item.stockWorkflow?.fulfilment)||["refunded","partial_refund"].includes(item.stockWorkflow?.payment))throw Error("Item status requires manual review.");
  const patch={status:["Draft","Listed"].includes(item.status)?"Sold":item.status,saleDate:r.saleDate,finalSalePrice:euros(r.itemCents),salePrice:euros(r.itemCents),shippingChargedToBuyer:euros(r.buyerShippingCents),ebayFeeMode:"Manual",manualEbayFee:euros(r.baseFeeCents),ebayFees:euros(r.baseFeeCents),promotedListingFee:euros(r.adFeeCents),otherPlatformFees:euros(r.otherFeeCents),ebayOrderId:r.orderId,ebayTransactionId:r.transactionId,ebayItemId:r.listingId,ebayPaidDate:r.paidDate,stockWorkflow:{...(item.stockWorkflow||{}),order:item.stockWorkflow?.order==="completed"?"completed":"sold",payment:["payout_received","payout_pending"].includes(item.stockWorkflow?.payment)?item.stockWorkflow.payment:r.paidDate?"paid":"unknown"}};
  if(r.shippedDate){patch.shippedDate=r.shippedDate;patch.stockWorkflow.fulfilment=item.stockWorkflow?.fulfilment==="delivered"?"delivered":"shipped";}
  if(r.labelCostCents!=null){patch.actualShippingCost=euros(r.labelCostCents);patch.shippingCost=euros(r.labelCostCents);}
  return patch;
}
export function approveNativeOrders({records,items,selections,now=new Date().toISOString()}){
  const approved=new Map();const occupied=new Set(records.filter(r=>r.nativePosted).map(r=>r.postedItemId));const ids=new Set();
  for(const s of selections){if(ids.has(s.recordId)||occupied.has(s.itemId))throw Error("A record or item is selected more than once or was previously posted.");ids.add(s.recordId);occupied.add(s.itemId);
    const record=records.find(r=>r.id===s.recordId),item=items.find(r=>r.id===s.itemId);
    if(!record||!item)throw Error("Selected record or item no longer exists.");
    const patch=nativeOrderPatch(record,item);
    const before=Object.fromEntries(Object.keys(patch).map(k=>[k,item[k]??null]));
    if(JSON.stringify(before)!==JSON.stringify(s.expectedBefore))throw Error("Item changed since review; reopen and review again.");
    approved.set(record.id,{itemId:item.id,patch,before});
  }
  if(!approved.size)throw Error("Select at least one reviewed order.");
  const byItem=new Map([...approved.values()].map(x=>[x.itemId,x]));
  return {items:items.map(x=>byItem.has(x.id)?{...x,...byItem.get(x.id).patch}:x),records:records.map(r=>{const a=approved.get(r.id);return a?{...r,nativePosted:true,matchStatus:"confirmed",resolutionStatus:"resolved",matchedItemId:a.itemId,postedItemId:a.itemId,postedAt:now,postingStatus:"posted",nativeAudit:{before:a.before,applied:a.patch,appliedAt:now}}:r;})};
}




// Refresh only a previously missing shipping charge, from a later complete payment export.
export function previewLateLabels({payments,source,records,items,batches}) {
 if(!source?.name||!/^[a-f0-9]{64}$/i.test(source.sha256))throw Error("Payment source fingerprint required.");
 const results=[];
 for(const r of records){
  const o=r.nativeOrder;
  if(r.nativeKind!==NATIVE_EBAY_KIND||!r.nativePosted||r.postingStatus!=="posted"||!o||o.labelCostCents!=null||r.nativeAudit?.lateLabel)continue;
  const item=items.find(i=>i.id===r.postedItemId), batch=batches.find(b=>b.id===r.batchId);
  const old=batch?.rows?.filter(x=>x.orderId===o.orderId&&x.transactionId===o.transactionId);
  if(records.filter(x=>x.nativePosted&&x.nativeOrder?.orderId===o.orderId&&x.nativeOrder?.transactionId===o.transactionId).length!==1||!item||items.filter(i=>i.ebayOrderId===o.orderId&&i.ebayTransactionId===o.transactionId).length!==1||item.ebayOrderId!==o.orderId||item.ebayTransactionId!==o.transactionId||old?.length!==1||old[0].labelCostCents!=null||o.problems?.length)continue;
  if(batches.some(b=>b.transactionRows?.some(x=>x.orderId===o.orderId&&x.type==="shipping")))continue;
  const tx=payments.filter(x=>x.orderId===o.orderId);
  const labels=tx.filter(x=>x.type==="shipping");
  if(labels.length!==1||labels[0].sourceDate<o.saleDate||labels[0].currency!=="EUR"||!Number.isSafeInteger(labels[0].netCents)||labels[0].netCents>=0||labels[0].grossCents!==labels[0].netCents)continue;
  const fresh=reconcileGermanReports([o],tx,[]).rows[0];
  if(fresh.problems.length||["itemCents","buyerShippingCents","grossCents","adFeeCents","otherFeeCents","baseFeeCents"].some(k=>fresh[k]!==o[k]))continue;
  const labelCents=fresh.labelCostCents,amount=euros(labelCents);
  const agrees=v=>absent(v)||(/^\d+(?:\.\d{1,2})?$/.test(clean(v))&&Math.round(Number(v)*100)===labelCents);
  if(!agrees(item.actualShippingCost)||!agrees(item.shippingCost))continue;
  results.push({recordId:r.id,itemId:item.id,orderId:o.orderId,title:o.title,labelCents,source:{name:source.name,sha256:source.sha256},label:labels[0],before:{actualShippingCost:item.actualShippingCost??null,shippingCost:item.shippingCost??null},amount});
 }
 return results;
}
export function approveLateLabels({payments,source,records,items,batches,selections,now=new Date().toISOString()}) {
 const plans=previewLateLabels({payments,source,records,items,batches}), chosen=new Map();
 for(const selection of selections){const p=plans.find(x=>x.recordId===selection.recordId);if(!p||JSON.stringify(p)!==JSON.stringify(selection)||chosen.has(p.recordId))throw Error("Late-label evidence changed or was already applied; re-review.");chosen.set(p.recordId,p);}
 if(!chosen.size)throw Error("Select at least one reviewed shipping label.");
 const byItem=new Map([...chosen.values()].map(p=>[p.itemId,p]));
 return {items:items.map(i=>byItem.has(i.id)?{...i,actualShippingCost:byItem.get(i.id).amount,shippingCost:byItem.get(i.id).amount}:i),
 records:records.map(r=>{const p=chosen.get(r.id);return p?{...r,nativeOrder:{...r.nativeOrder,labelCostCents:p.labelCents},shippingLabelCost:p.amount,nativeAudit:{...r.nativeAudit,lateLabel:{...p,oldReportLabel:null,appliedAt:now}}}:r;})};
}
export function effectiveNativeLabel(row,records) {
 if(row.labelCostCents!=null)return Number.isSafeInteger(row.labelCostCents)?row.labelCostCents:null;
 const corrected=records.filter(r=>r.nativePosted&&r.postingStatus==="posted"&&r.nativeOrder?.orderId===row.orderId&&r.nativeOrder?.transactionId===row.transactionId&&r.nativeAudit?.lateLabel?.oldReportLabel===null&&r.nativeAudit?.lateLabel?.orderId===row.orderId&&Number.isSafeInteger(r.nativeOrder?.labelCostCents)&&r.nativeAudit?.lateLabel?.labelCents===r.nativeOrder?.labelCostCents);
 return corrected.length===1?corrected[0].nativeOrder.labelCostCents:null;
}
