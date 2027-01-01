import { expenseProof } from "./financeEvidence.js";
import { payoutStatus } from "./payoutReconciliation.js";
import { isSoldStatus, platformFees } from "./resellitLogic.js";
import { parseIntakeMoney, localDate, validIntakeDate } from "./stockIntake.js";
import { NATIVE_EBAY_KIND, effectiveNativeLabel } from "./nativeEbayImport.js";

const trim=v=>String(v??"").trim();
const fold=v=>trim(v).toLowerCase();
const validCents=v=>Number.isSafeInteger(v);
export function moneyCents(v) {
  const p=parseIntakeMoney(v);
  return trim(v)&&p.ok?Math.round(Number(p.value)*100):null;
}
const sum=(list,fn)=>list.reduce((a,x)=>a+(fn(x)??0),0);
const periodContains=(date,period)=>/^\d{4}(?:-\d{2})?$/.test(period)&&/^\d{4}-\d{2}-\d{2}$/.test(trim(date))&&trim(date).startsWith(period);
const orderKey=r=>trim(r?.orderId)&&trim(r?.transactionId)?r.orderId+":"+r.transactionId:"";
const rowSignature=r=>JSON.stringify([r.saleDate,r.currency,r.quantity,r.itemCents,r.buyerShippingCents,r.grossCents,r.baseFeeCents,r.adFeeCents,r.otherFeeCents,r.labelCostCents]);

// Imported order totals use each unique source order, not the manually linked item.
export function reportFinance(batches=[],records=[],period,payoutReviews=[]) {
  const native=batches.filter(b=>b.nativeKind===NATIVE_EBAY_KIND);
  const byKey=new Map(), sourceRefs=new Map(), conflicts=new Set();
  let unkeyed=0;
  for(const batch of native) for(const row of batch.rows||[]) {
    const k=orderKey(row);
    if(!k){if(periodContains(row.saleDate,period))unkeyed++;continue;}
    sourceRefs.set(k,[...new Set([...(sourceRefs.get(k)||[]),batch.id])]);
    if(byKey.has(k)&&rowSignature(byKey.get(k))!==rowSignature(row)) conflicts.add(k);
    else if(!byKey.has(k)) byKey.set(k,row);
  }
  const posted=new Set(records.filter(r=>r.nativePosted&&r.postingStatus==="posted").map(r=>orderKey(r.nativeOrder||r)));
  const selected=[...byKey.entries()].filter(([,r])=>periodContains(r.saleDate,period));
  const usable=selected.filter(([k,r])=>!conflicts.has(k)&&r.currency==="EUR"&&validCents(r.itemCents)&&validCents(r.buyerShippingCents)&&validCents(r.grossCents)&&r.grossCents===r.itemCents+r.buyerShippingCents);
  const orders=usable.map(([key,r])=>({key,sourceBatchIds:sourceRefs.get(key),title:r.title,date:r.saleDate,posted:posted.has(key),grossCents:r.grossCents,itemCents:r.itemCents,buyerShippingCents:r.buyerShippingCents,feeCents:sum([r.baseFeeCents,r.adFeeCents,r.otherFeeCents],v=>validCents(v)?v:0),feeIncomplete:![r.baseFeeCents,r.adFeeCents,r.otherFeeCents].every(validCents),labelCostCents:effectiveNativeLabel(r,records),needsReview:(r.problems||[]).length>0}));
  // For overlapping reports, identical transaction row multiplicity is not additive.
  // Payout rows can have no unique ID; overlap must remain visibly provisional.
  const transactionGroups=new Map();
  let overlap=false;
  for (const batch of native) {
    const perBatch=new Map();
    for(const row of batch.transactionRows||[]) {
      if(!periodContains(row.sourceDate,period)||!["payout","purchase","refund","dispute"].includes(row.type))continue;
      const signature=JSON.stringify([row.type,row.sourceDate,row.currency,row.orderId,row.transactionId,row.listingId,row.netCents,row.grossCents]);
      const old=perBatch.get(signature);
      perBatch.set(signature,{row,count:(old?.count||0)+1});
    }
    for(const [k,v] of perBatch) {
      if(transactionGroups.has(k))overlap=true;
      if(!transactionGroups.has(k)||v.count>transactionGroups.get(k).count)transactionGroups.set(k,v);
    }
  }
  const transactions=[...transactionGroups.values()].flatMap(({row,count})=>Array.from({length:count},()=>row));
  const byType=type=>transactions.filter(r=>r.type===type);
  const transTotal=type=>0-sum(byType(type).filter(r=>r.currency==="EUR"&&validCents(r.netCents)),r=>r.netCents);
  const {rows: payoutReviewRows, ...payoutMatchSummary}=payoutStatus(batches,payoutReviews,period);
  const grossCents=sum(orders,r=>r.grossCents), feeCents=sum(orders,r=>r.feeCents), labelCostCents=sum(orders,r=>r.labelCostCents);
  return {period,batchCount:native.length,sources:native.map(b=>({id:b.id,sourceFileName:b.sourceFileName||"",importedAt:b.importedAt||""})),orderCount:orders.length,orders,postedCount:orders.filter(r=>r.posted).length,unpostedCount:orders.filter(r=>!r.posted).length,
    grossCents,itemCents:sum(orders,r=>r.itemCents),buyerShippingCents:sum(orders,r=>r.buyerShippingCents),feeCents,labelCostCents,proceedsBeforeStockCents:grossCents-feeCents-labelCostCents,
    missingFees:orders.filter(r=>r.feeIncomplete).length,missingLabels:orders.filter(r=>r.labelCostCents===null).length,excludedOrders:selected.length-usable.length+unkeyed,
    payoutCents:transTotal("payout"),payoutCount:byType("payout").length,purchaseDebitCents:transTotal("purchase"),purchaseDebitCount:byType("purchase").length,refundDebitCents:transTotal("refund"),refundCount:byType("refund").length,disputeDebitCents:transTotal("dispute"),disputeCount:byType("dispute").length,
    movementRows:transactions.map((r,i)=>({key:String(i),type:r.type,date:r.sourceDate,amountCents:r.currency==="EUR"&&validCents(r.netCents)?0-r.netCents:null})),
    payoutMatchSummary,unknownTransactions:transactions.filter(r=>r.currency!=="EUR"||!validCents(r.netCents)).length,overlap,bankReconciled:false};
}

export function financeClassification(item) {
  const c=item.classification,s=item.sellerClassification;
  if(c==="Private Sale / Personal Collection"&&s==="private")return "private";
  if(c==="Business Stock / Resale Inventory"&&s==="business")return "business";
  return "review"; // includes legacy, pre-registration, conflicting and excluded records
}
function getItemFinance(item) {
  const missing=[];
  const read=(key,label)=>{const v=moneyCents(item[key]);if(v===null)missing.push(label);return v;};
  const itemCents=read("finalSalePrice","Sale price"),buyerShippingCents=read("shippingChargedToBuyer","Buyer shipping"),
    stockCents=read("purchasePrice","Acquisition cost"),shippingCents=moneyCents(item.actualShippingCost)??moneyCents(item.shippingCost),
    packagingCents=read("packagingCost","Packaging");
  if(shippingCents===null)missing.push("Shipping cost");
  const mode=item.ebayFeeMode;
  let feeCents=null;
  if(mode==="Manual"||mode==="Legacy") {
    const base=moneyCents(mode==="Manual"?item.manualEbayFee:item.ebayFees);
    const ad=moneyCents(item.promotedListingFee),other=moneyCents(item.otherPlatformFees);
    if(base===null||ad===null||other===null)missing.push("Fee detail");
    feeCents=(base??0)+(ad??0)+(other??0);
  } else {
    feeCents=Math.round(platformFees(item)*100);
    missing.push("Fees not report-confirmed");
  }
  const refundCents=(moneyCents(item.refundAmount)??0)+(moneyCents(item.returnPostageCost)??0);
  const grossCents=(itemCents??0)+(buyerShippingCents??0);
  return {id:item.id,name:item.name,date:item.saleDate,classification:financeClassification(item),grossCents,stockCents,shippingCents,packagingCents,feeCents,refundCents,
    marginCents:grossCents-(stockCents??0)-(shippingCents??0)-(packagingCents??0)-(feeCents??0)-refundCents,missing,
    missingProof:!(item.proofFileName||item.proofFolderLocation||item.proofImageDataUrl||item.proofImageName)};
}

// Exact linked imported charges cannot be deducted again as general expenses.
export function expenseOverlap(expense,{batches=[],items=[],purchaseTransactions=[]}={}) {
  const amount=moneyCents(expense.amount),ref=trim(expense.ebayTransactionId);
  if(ref&&batches.some(b=>b.nativeKind===NATIVE_EBAY_KIND&&(b.transactionRows||[]).some(r=>
    ["fee","shipping","purchase","refund","dispute"].includes(r.type)&&[r.transactionId,r.orderId].some(v=>trim(v)===ref)&&validCents(r.netCents)&&Math.abs(r.netCents)===amount)))return "Matches an imported eBay debit; do not enter it again.";
  const item=items.find(i=>i.id===expense.linkedItemId);
  if(item&&expense.category==="Packaging"&&amount!==null&&moneyCents(item.packagingCost)===amount)return "Matches packaging already recorded on this item.";
  if(item&&expense.category==="Platform/service costs"&&amount!==null&&Math.round(platformFees(item)*100)===amount)return "Matches platform fees already recorded on this item.";
  if(item&&expense.category==="Shipping supplies"&&amount!==null&&(moneyCents(item.actualShippingCost)??moneyCents(item.shippingCost))===amount)return "Matches shipping already recorded on this item; review the charge.";
  const purchase=purchaseTransactions.find(p=>p.id===expense.purchaseTransactionId||(trim(expense.documentNumber)&&fold(p.invoiceNumber)===fold(expense.documentNumber)&&fold(p.supplierName)===fold(expense.vendorName)));
  if(purchase&&amount!==null&&[purchase.totalAmount,purchase.total,purchase.grossTotal,purchase.purchaseTotal].some(v=>moneyCents(v)===amount))return "Matches a linked purchase total; review before adding another cost.";
  return "";
}

export function validateFinanceExpense(expense,{expenses=[],evidenceRecords=[],batches=[],items=[],purchaseTransactions=[],today=localDate()}={}) {
  const errors=[];
  if(!trim(expense.description))errors.push("Enter an expense description.");
  if(!trim(expense.date)||!validIntakeDate(expense.date,today))errors.push("Enter a valid payment date no later than today.");
  if(expense.documentDate&&!validIntakeDate(expense.documentDate,today))errors.push("Enter a valid document date no later than today.");
  if(moneyCents(expense.amount)===null||moneyCents(expense.amount)<=0)errors.push("Enter a positive amount, e.g. 12,50.");
  if(trim(expense.currency).toUpperCase()!=="EUR")errors.push("Only EUR is supported until currency conversion is implemented.");
  if(expense.receiptAvailable==="Yes"&&!expenseProof(expense,evidenceRecords))errors.push("Add a document number or linked evidence reference, or mark receipt unavailable.");
  if(expense.linkedItemId&&!items.some(i=>i.id===expense.linkedItemId))errors.push("Linked stock record is missing.");
  if(expense.purchaseTransactionId&&!purchaseTransactions.some(p=>p.id===expense.purchaseTransactionId))errors.push("Linked purchase record is missing.");
  if(expenses.some(e=>e.id!==expense.id&&e.date===expense.date&&moneyCents(e.amount)===moneyCents(expense.amount)&&fold(e.description)===fold(expense.description)&&fold(e.vendorName)===fold(expense.vendorName)))errors.push("A matching expense already exists. Edit it or distinguish the separate expense.");
  const overlap=expenseOverlap(expense,{batches,items,purchaseTransactions});
  if(overlap)errors.push(overlap);
  return errors;
}

export function buildFinanceFoundation({items=[],expenses=[],batches=[],records=[],purchaseTransactions=[],period,payoutReviews=[]}) {
  const rows=items.filter(i=>isSoldStatus(i)&&periodContains(i.saleDate,period)).map(getItemFinance);
  const report=reportFinance(batches,records,period,payoutReviews);
  const groups=["private","business","review"].map(classification=>{
    const rs=rows.filter(r=>r.classification===classification);
    return {classification,count:rs.length,grossCents:sum(rs,r=>r.grossCents),stockCents:sum(rs,r=>r.stockCents),marginCents:sum(rs,r=>r.marginCents),incomplete:rs.filter(r=>r.missing.length||r.missingProof).length};
  });
  const selectedExpenses=expenses.filter(e=>periodContains(e.date,period));
  const seenExpense=new Set();
  const expenseRows=selectedExpenses.map(e=>{
    const signature=JSON.stringify([e.date,moneyCents(e.amount),fold(e.description),fold(e.vendorName)]);
    const overlap=expenseOverlap(e,{batches,items,purchaseTransactions})||(seenExpense.has(signature)?"Possible duplicate expense record; held for review.":"");
    seenExpense.add(signature);
    const v=moneyCents(e.amount);
    const valid=v!==null&&v>0&&trim(e.currency).toUpperCase()==="EUR";
    return {id:e.id,description:e.description,classification:["private","business","mixed","review"].includes(e.businessClassification)?e.businessClassification:"review",amountCents:valid?v:null,overlap,valid};
  });
  const expenseGroups=["private","business","mixed","review"].map(classification=>({classification,count:expenseRows.filter(e=>e.classification===classification).length,totalCents:sum(expenseRows.filter(e=>e.classification===classification&&e.valid&&!e.overlap),e=>e.amountCents)}));
  return {period,report,rows,groups,expenseGroups,expenseRows,postedItemGrossCents:sum(rows,r=>r.grossCents),knownStockCostCents:sum(rows,r=>r.stockCents),knownItemMarginCents:sum(rows,r=>r.marginCents),missingStockCost:rows.filter(r=>r.stockCents===null).length,missingPackaging:rows.filter(r=>r.packagingCents===null).length,missingProof:rows.filter(r=>r.missingProof).length,unresolvedClassification:rows.filter(r=>r.classification==="review").length,missingCostDetails:rows.filter(r=>r.missing.length).length,expensesRecordedCents:sum(expenseRows.filter(r=>r.valid&&!r.overlap),r=>r.amountCents),expenseFlags:expenseRows.filter(r=>!r.valid||r.overlap).length,recordedAcquisitionSpendCents:sum(items.filter(i=>periodContains(i.purchaseDate,period)),i=>moneyCents(i.purchasePrice)),undatedSales:items.filter(i=>isSoldStatus(i)&&!trim(i.saleDate)).length,
    // These are partial management figures; no tax return or available-bank-balance claim.
    taxReady:false,cashVerified:false};
}
