import {reportFinance,financeClassification,expenseOverlap} from "./financeFoundation.js";
import {costCents,expenseProof,purchaseProof,hasEvidenceReference,validFinanceDate} from "./financeEvidence.js";
import {isSoldStatus} from "./resellitLogic.js";
import {NATIVE_EBAY_KIND} from "./nativeEbayImport.js";

const trim=v=>String(v??"").trim();
const fold=v=>trim(v).normalize("NFKC").toLowerCase().replace(/\s+/g," ");
const periodHas=(d,p)=>/^\d{4}(?:-\d{2})?$/.test(p)&&validFinanceDate(d)&&d.startsWith(p);
const keyOf=r=>trim(r?.orderId)&&trim(r?.transactionId)?trim(r.orderId)+":"+trim(r.transactionId):"";
const sum=(list,field)=>list.reduce((s,r)=>s+(r[field]??0),0);
const dataCents=v=>Number.isSafeInteger(v)&&v>=0;
const distinctExpenseCats=new Set(["Fuel / travel","Flea-market fees","Storage","Office supplies"]);
function itemReference(item,allocations,purchases,evidence){
  const direct=[item.proofFileName,item.proofFolderLocation,item.proofImageDataUrl,item.proofImageName].some(v=>trim(v));
  if(direct||evidence.some(e=>e.itemId===item.id&&hasEvidenceReference(e)))return true;
  const linked=allocations.filter(a=>a.itemId===item.id);
  if(linked.length!==1)return false;
  const p=purchases.find(p=>p.id===linked[0].purchaseTransactionId);
  return !!p&&costCents(item.purchasePrice)!==null&&costCents(linked[0].allocatedPurchaseCost)===costCents(item.purchasePrice)&&purchaseProof(p,evidence);
}
function sortedRows(rows){return rows.sort((a,b)=>b.date.localeCompare(a.date)||a.key.localeCompare(b.key));}
export function profitPeriods({items=[],expenses=[],batches=[]},today=new Date()){
  const year=String(today.getFullYear());
  const dates=[...items.flatMap(i=>[i.saleDate,i.purchaseDate]),...expenses.map(e=>e.date),...batches.flatMap(b=>[...(b.rows||[]).map(r=>r.saleDate),...(b.transactionRows||[]).map(r=>r.sourceDate)])];
  return [...new Set([year,...dates.filter(d=>validFinanceDate(d)).map(d=>d.slice(0,4))])].sort().reverse();
}
export function buildProfitReport({items=[],expenses=[],batches=[],records=[],purchaseTransactions=[],purchaseAllocations=[],evidenceRecords=[],payoutReviews=[],period}){
  const report=reportFinance(batches,records,period,payoutReviews);
  const native=batches.filter(b=>b.nativeKind===NATIVE_EBAY_KIND);
  const posted=records.filter(r=>r.nativeKind===NATIVE_EBAY_KIND&&r.nativePosted===true&&r.postingStatus==="posted");
  const sourceRows=native.flatMap(b=>(b.rows||[]));
  const returns=native.flatMap(b=>(b.transactionRows||[]).filter(r=>["refund","dispute"].includes(r.type)));
  const orders=sortedRows(report.orders.map(o=>{
    const candidates=posted.filter(r=>keyOf(r.nativeOrder||r)===o.key);
    const rec=candidates.length===1?candidates[0]:null;
    const matches=rec?items.filter(i=>i.id===rec.postedItemId):[];
    const item=matches.length===1?matches[0]:null;
    const sourceMatches=sourceRows.filter(r=>keyOf(r)===o.key);
    const source=sourceMatches[0];
    const problems=[],missing=[];
    const row={...o,itemId:item?.id||null,orderId:source?.orderId||"",transactionId:source?.transactionId||"",listingId:source?.listingId||"",classification:item?financeClassification(item):"review",stockCents:null,packagingCents:null,marginCents:null,eligible:false,missing,problems};
    if(!candidates.length)problems.push("Unmatched / not posted");
    if(candidates.length>1)problems.push("Multiple posted records for order");
    if(rec&&!item)problems.push("Linked stock record missing or ambiguous");
    if(item&&posted.filter(r=>r.postedItemId===item.id).length!==1)problems.push("Stock item linked to multiple orders");
    if(!source||source.quantity!==1||sourceMatches.some(r=>r.listingId!==source.listingId||r.quantity!==source.quantity))problems.push("Quantity or source identity requires review");
    if(o.needsReview||o.feeIncomplete||!dataCents(o.feeCents)||!dataCents(o.labelCostCents)||!dataCents(o.grossCents)||!periodHas(o.date,period))problems.push("Incomplete or invalid source amounts");
    if(item&&source){
      const recordedFee=[item.manualEbayFee,item.promotedListingFee,item.otherPlatformFees].map(costCents);
      if(!isSoldStatus(item)||item.saleDate!==o.date||item.ebayOrderId!==source.orderId||item.ebayTransactionId!==source.transactionId||(source.listingId&&item.ebayItemId!==source.listingId)||costCents(item.finalSalePrice)!==o.itemCents||costCents(item.shippingChargedToBuyer)!==o.buyerShippingCents||item.ebayFeeMode!=="Manual"||recordedFee.some(v=>v===null)||recordedFee.reduce((a,b)=>a+(b??0),0)!==o.feeCents||costCents(item.actualShippingCost)!==o.labelCostCents)problems.push("Posted item differs from order / fees / shipping; review");
      const relatedReturn=returns.some(r=>(trim(r.orderId)&&r.orderId===source.orderId)||(trim(r.transactionId)&&r.transactionId===source.transactionId)||(trim(r.listingId)&&r.listingId===source.listingId));
      if(relatedReturn||[item.refundAmount,item.returnPostageCost].some(v=>trim(v)&&(costCents(v)===null||costCents(v)>0)))problems.push("Refund / return / dispute requires separate reconciliation");
      row.stockCents=costCents(item.purchasePrice);
      row.packagingCents=costCents(item.packagingCost);
      if(row.stockCents===null)missing.push("Acquisition cost unknown");
      if(row.packagingCents===null)missing.push("Packaging cost unknown");
      if(!itemReference(item,purchaseAllocations,purchaseTransactions,evidenceRecords))missing.push("Purchase reference missing");
      if(row.classification==="review")missing.push("Classification review");
      const alloc=purchaseAllocations.filter(a=>a.itemId===item.id);
      if(alloc.length>1||alloc.some(a=>costCents(a.allocatedPurchaseCost)!==row.stockCents))missing.push("Purchase allocation conflicts with item cost");
    }
    if(!problems.length&&item){
      row.eligible=true;
      row.marginCents=o.grossCents-o.feeCents-o.labelCostCents-(row.stockCents??0)-(row.packagingCents??0);
    }
    return row;
  }));
  const linked=orders.filter(o=>o.eligible),excluded=orders.filter(o=>!o.eligible);
  const selectedExpenses=expenses.filter(e=>periodHas(e.date,period));
  const signature=e=>JSON.stringify([e.date,costCents(e.amount),fold(e.description),fold(e.vendorName)]);
  const expensive=selectedExpenses.map(e=>{
    const amount=costCents(e.amount),classification=["private","business","mixed","review"].includes(e.businessClassification)?e.businessClassification:"review";
    const flags=[];
    if(amount===null||amount<=0||trim(e.currency).toUpperCase()!=="EUR")flags.push("Invalid amount / currency");
    if(selectedExpenses.filter(other=>signature(other)===signature(e)).length>1)flags.push("Possible duplicate expense");
    const overlap=expenseOverlap(e,{batches,items,purchaseTransactions});
    if(overlap)flags.push(overlap);
    if(e.linkedItemId||e.purchaseTransactionId||e.ebayTransactionId||!distinctExpenseCats.has(e.category))flags.push("Potential overlap with item, purchase or platform costs");
    if(!["private","business"].includes(classification))flags.push("Mixed / review classification");
    if(!expenseProof(e,evidenceRecords))flags.push("Missing document reference");
    if(!linked.some(o=>o.classification===classification))flags.push("No matched sales in this classification and period");
    return {id:e.id,description:e.description,date:e.date,category:e.category,classification,amountCents:amount,eligible:!flags.length,flags};
  });
  const eligibleExpenses=expensive.filter(e=>e.eligible),heldExpenses=expensive.filter(e=>!e.eligible);
  const groups=["private","business","review"].map(classification=>{
    const rows=linked.filter(r=>r.classification===classification);
    const costs=eligibleExpenses.filter(e=>e.classification===classification);
    const margin=rows.length?sum(rows,"marginCents"):null;
    return {classification,count:rows.length,grossCents:sum(rows,"grossCents"),marginCents:margin,expenseCents:sum(costs,"amountCents"),afterExpensesCents:margin===null?null:margin-sum(costs,"amountCents"),incomplete:rows.filter(r=>r.missing.length).length};
  });
  const orderItemIds=new Set(orders.map(o=>o.itemId).filter(Boolean));
  const legacy=items.filter(i=>isSoldStatus(i)&&periodHas(i.saleDate,period)&&!orderItemIds.has(i.id)).map(i=>({id:i.id,name:i.name,date:i.saleDate,amountCents:costCents(i.finalSalePrice)}));
  const undated=items.filter(i=>isSoldStatus(i)&&!validFinanceDate(i.saleDate)).length;
  const margin=linked.length?sum(linked,"marginCents"):null,expenseCents=sum(eligibleExpenses,"amountCents");
  const gapCounts={excludedOrders:excluded.length+report.excludedOrders,missingStock:linked.filter(r=>r.stockCents===null).length,missingPackaging:linked.filter(r=>r.packagingCents===null).length,missingProof:linked.filter(r=>r.missing.includes("Purchase reference missing")).length,classification:linked.filter(r=>r.classification==="review").length,allocation:linked.filter(r=>r.missing.includes("Purchase allocation conflicts with item cost")).length,heldExpenses:heldExpenses.length,undatedExpenses:expenses.filter(e=>!validFinanceDate(e.date)).length,legacy:legacy.length,undated};
  const stockPurchases=items.filter(i=>periodHas(i.purchaseDate,period));
  return {period,report,orders,linkedCount:linked.length,excludedCount:excluded.length,linkedGrossCents:sum(linked,"grossCents"),linkedFeesCents:sum(linked,"feeCents"),linkedLabelsCents:sum(linked,"labelCostCents"),linkedProceedsCents:sum(linked,"grossCents")-sum(linked,"feeCents")-sum(linked,"labelCostCents"),knownStockCents:sum(linked,"stockCents"),knownPackagingCents:sum(linked,"packagingCents"),knownMarginCents:margin,expenses:expensive,eligibleExpenseCents:expenseCents,afterExpensesCents:margin===null?null:margin-expenseCents,groups,legacy,gapCounts,
    recordedAcquisitionCents:stockPurchases.length?stockPurchases.reduce((s,i)=>s+(costCents(i.purchasePrice)??0),0):null,acquisitionUnknownCount:stockPurchases.filter(i=>costCents(i.purchasePrice)===null).length,
    hasGaps:Object.values(gapCounts).some(Boolean)||!report.orderCount||report.unknownTransactions>0||report.refundCount>0||report.disputeCount>0||report.overlap,finalProfit:null,taxReady:false};
}
