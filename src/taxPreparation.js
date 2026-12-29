import {buildProfitReport,profitPeriods} from "./profitReport.js";
import {financeClassification} from "./financeFoundation.js";
import {costCents,validFinanceDate,purchaseProof,expenseProof,hasEvidenceReference,exactPurchaseReconciliation} from "./financeEvidence.js";
import {payoutStatus} from "./payoutReconciliation.js";
import {isSoldStatus} from "./resellitLogic.js";
import {NATIVE_EBAY_KIND} from "./nativeEbayImport.js";

const s=v=>String(v??"").trim();
const dateScope=(d,y)=>!validFinanceDate(d)?"Unresolved date":d.startsWith(y)?"Selected year":"Related outside year";
const relevant=(d,y)=>dateScope(d,y)!=="Related outside year";
const money=v=>Number.isSafeInteger(v)?(v/100).toFixed(2):"";
const cost=v=>money(costCents(v));
const idOf=r=>s(r?.orderId)&&s(r?.transactionId)?s(r.orderId)+":"+s(r.transactionId):"";
const textList=a=>(a||[]).join("; ");

const basename=v=>s(v).split(/[/\\]/).pop()||"";
const table=(name,description,columns,rows)=>({name,description,columns,rows});
const note="Preparation records only; not a tax return, EÜR, VAT computation, legal classification, or certified profit. Unknown amounts are blank, not zero. Do not add across tables: sales, purchase records, allocations, and payment movements overlap. Original documents must be supplied separately.";

export function taxPreparationYears(data,today=new Date()){
  const extras=[...(data.purchaseTransactions||[]),...(data.purchaseRecords||[]),...(data.eigenbelege||[])].map(r=>r.purchaseDate).concat((data.evidenceRecords||[]).map(r=>r.documentDate),(data.payoutReviews||[]).map(r=>r.bankDate));
  return [...new Set([...profitPeriods(data,today),...extras.filter(validFinanceDateSafe).map(d=>d.slice(0,4))])].sort().reverse();
}
const validFinanceDateSafe=d=>validFinanceDate(d);
export function buildTaxPreparation({items=[],expenses=[],batches=[],records=[],purchaseTransactions=[],purchaseAllocations=[],purchaseRecords=[],evidenceRecords=[],eigenbelege=[],payoutReviews=[],year,generatedAt=new Date().toISOString()}){
  if(!/^\d{4}$/.test(s(year)))throw Error("Select a four-digit reporting year.");
  year=String(year);
  const p=buildProfitReport({items,expenses,batches,records,purchaseTransactions,purchaseAllocations,evidenceRecords,payoutReviews,period:year});
  const r=p.report;
  const sourceBatches=batches.filter(b=>b.nativeKind===NATIVE_EBAY_KIND);
  const salesItems=items.filter(i=>isSoldStatus(i)&&relevant(i.saleDate,year));
  const selectedItems=items.filter(i=>salesItems.includes(i)||relevant(i.purchaseDate,year)||p.orders.some(o=>o.itemId===i.id));
  const itemIds=new Set(selectedItems.map(i=>i.id));
  const exp=expenses.filter(e=>relevant(e.date,year)),expIds=new Set(exp.map(e=>e.id));
  const allocations=purchaseAllocations.filter(a=>itemIds.has(a.itemId));
  const purchaseIds=new Set([...allocations.map(a=>a.purchaseTransactionId),...purchaseTransactions.filter(t=>relevant(t.purchaseDate,year)).map(t=>t.id)]);
  const purchases=purchaseTransactions.filter(t=>purchaseIds.has(t.id));
  const alloc=purchaseAllocations.filter(a=>purchaseIds.has(a.purchaseTransactionId)||itemIds.has(a.itemId));
  const legacy=purchaseRecords.filter(t=>itemIds.has(t.itemId)||relevant(t.purchaseDate,year));
  const legacyIds=new Set(legacy.map(l=>l.id));
  const slips=eigenbelege.filter(e=>itemIds.has(e.itemId)||legacyIds.has(e.purchaseRecordId)||relevant(e.purchaseDate,year));
  const evidenceIds=new Set([...exp,...purchases,...legacy,...slips].flatMap(e=>e.evidenceIds||[]));
  for(const e of slips)if(e.pdfEvidenceId)evidenceIds.add(e.pdfEvidenceId);
  const evidence=evidenceRecords.filter(e=>itemIds.has(e.itemId)||purchaseIds.has(e.purchaseTransactionId)||expIds.has(e.expenseId)||legacyIds.has(e.purchaseRecordId)||evidenceIds.has(e.id)||relevant(e.documentDate,year));
  const gaps=[];
  const issue=(type,ref,description)=>gaps.push([type,ref,description]);
  const orders=p.orders.map(o=>{
    const item=items.find(i=>i.id===o.itemId);
    [...o.problems,...o.missing].forEach(m=>issue("Sale",o.key,m));
    return [o.date,o.orderId,o.transactionId,o.listingId,o.title,o.itemId||"",o.classification,money(o.itemCents),money(o.buyerShippingCents),money(o.grossCents),o.feeIncomplete?"":money(o.feeCents),money(o.labelCostCents),money(o.stockCents),money(o.packagingCents),money(o.marginCents),o.eligible?"Linked":"Held",item?.purchaseDate||"",basename(item?.proofFileName||item?.proofImageName),textList(o.sourceBatchIds),textList([...o.problems,...o.missing])];
  });
  const matchedIds=new Set(p.orders.map(o=>o.itemId).filter(Boolean));
  const outside=salesItems.filter(i=>!matchedIds.has(i.id)).map(i=>{issue("Stock sale",i.id,"Sale not linked to usable selected-year order; confirm date and source.");return [dateScope(i.saleDate,year),i.id,i.name,i.saleDate,financeClassification(i),cost(i.finalSalePrice),cost(i.shippingChargedToBuyer),i.ebayOrderId||"",i.ebayTransactionId||""];});
  const usableKeys=new Set(p.orders.map(o=>o.key));
  const sourceOrders=[],rawMovements=[];
  for(const b of sourceBatches){
    for(const [idx,o] of (b.rows||[]).entries())if(relevant(o.saleDate,year)){
      const key=idOf(o),status=validFinanceDate(o.saleDate)&&usableKeys.has(key)?"Reported in order ledger":"Held / unresolved";
      if(status.startsWith("Held"))issue("Source order",b.id+":"+String(idx+1),"Order excluded or unresolved; review original.");
      sourceOrders.push([b.id,idx+1,dateScope(o.saleDate,year),o.saleDate,o.paidDate,o.shippedDate,o.orderId,o.transactionId,o.listingId,o.title,o.quantity,o.currency,money(o.itemCents),money(o.buyerShippingCents),money(o.grossCents),money(o.baseFeeCents),money(o.adFeeCents),money(o.otherFeeCents),money(o.labelCostCents),status,textList(o.problems)]);
    }
    for(const [idx,m] of (b.transactionRows||[]).entries())if(relevant(m.sourceDate,year)){
      if(!validFinanceDate(m.sourceDate)||m.currency!=="EUR"||!Number.isSafeInteger(m.netCents)||["refund","dispute","unknown"].includes(m.type))issue("Payment movement",b.id+":"+String(idx+1),"Review date, amount, type or related adjustment.");
      rawMovements.push([b.id,idx+1,dateScope(m.sourceDate,year),m.sourceDate,m.type,m.orderId,m.transactionId,m.listingId,m.currency,money(m.grossCents),money(m.netCents)]);
    }
  }
  const payoutRows=payoutStatus(batches,payoutReviews).rows.filter(o=>relevant(o.date,year)||o.match?.bankDate?.startsWith(year)).map(o=>{
    if(o.status!=="matched")issue("Payout",o.date+" "+money(o.amountCents),"Bank credit not verified: "+(o.blocked||o.status));
    return [dateScope(o.date,year),o.date,money(o.amountCents),o.count,o.status,o.match?.bankDate||"",o.match?.bankReference||"",o.match?.evidenceReference||"",textList(o.sources.map(s=>s.id)),o.blocked||""];
  });
  const expenseRows=exp.map(e=>{
    const m=p.expenses.find(x=>x.id===e.id);
    const flags=m?.flags||["Date unresolved; not included in selected-year subtotal"];
    flags.forEach(f=>issue("Expense",e.id,f));
    return [dateScope(e.date,year),e.id,e.date,e.description,e.category,e.businessClassification||"review",e.currency,cost(e.amount),e.paymentMethod,e.vendorName,e.documentNumber,expenseProof(e,evidenceRecords)?"Reference recorded":"Missing reference",e.linkedItemId,e.purchaseTransactionId,e.ebayTransactionId,m?.eligible?"Included in provisional subtotal":"Held",textList(flags)];
  });
  const purchaseRows=purchases.map(t=>{
    const a=exactPurchaseReconciliation(t,alloc),proof=purchaseProof(t,evidenceRecords);
    if(!a.isBalanced)issue("Purchase",t.id,"Allocation incomplete or invalid.");
    if(!proof)issue("Purchase",t.id,"Purchase reference missing.");
    if(!validFinanceDate(t.purchaseDate))issue("Purchase",t.id,"Purchase date unresolved.");
    return [dateScope(t.purchaseDate,year),t.id,t.purchaseDate,t.invoiceDate,t.invoiceNumber,t.supplierName,t.currency,cost(t.grossTotal),cost(t.taxAmount),cost(t.shippingAmount),t.paymentMethod,t.receiptStatus,proof?"Reference recorded":"Missing reference",a.allocatedTotal===null?"":a.allocatedTotal.toFixed(2),a.difference===null?"":a.difference.toFixed(2),a.isBalanced?"Balanced":"Review"];
  });
  const stockRows=selectedItems.map(i=>[dateScope(i.purchaseDate,year),i.id,i.name,i.purchaseDate,i.saleDate,i.status,financeClassification(i),i.purchasePrice==null?"":cost(i.purchasePrice),i.hasReceipt,i.paymentMethod,basename(i.proofFileName||i.proofImageName),i.proofType]);
  const legacyRows=legacy.map(t=>[dateScope(t.purchaseDate,year),t.id,t.itemId,t.purchaseDate,t.purchaseType,t.sourceName,t.currency,cost(t.grossPurchasePrice),cost(t.allocatedPurchaseCost),t.receiptStatus,t.proofStatus]);
  const allocRows=alloc.map(a=>{if(!purchases.some(t=>t.id===a.purchaseTransactionId)||!items.some(i=>i.id===a.itemId)||costCents(a.allocatedPurchaseCost)===null)issue("Allocation",a.id,"Missing linked purchase/item or invalid allocated amount.");return [a.id,a.purchaseTransactionId,a.itemId,a.description,a.quantity,cost(a.allocatedPurchaseCost),a.allocationMethod];});
  const proofRows=evidence.map(e=>{if(!hasEvidenceReference(e))issue("Evidence",e.id,"Reference incomplete or needs review.");return [e.id,e.documentDate,e.evidenceType,e.evidenceStatus,e.title,e.documentNumber,basename(e.fileName),e.issuer,e.currency,cost(e.amount),e.itemId,e.purchaseTransactionId,e.purchaseRecordId,e.expenseId,e.ebayTransactionId,e.storageType];});
  const slipRows=slips.map(e=>{if(!/^final$/i.test(s(e.status)))issue("Self-receipt",e.id,"Draft or not final; do not treat as proof.");return [e.id,e.itemId,e.purchaseRecordId,e.purchaseDate,e.status,e.currency,cost(e.amount),e.finalizedAt,e.pdfEvidenceId,textList(e.evidenceIds)];});
  const legacyImports=records.filter(e=>e.nativeKind!==NATIVE_EBAY_KIND&&relevant(e.saleDate,year)).map(e=>{issue("Legacy import",e.id,"Non-native report row not included in verified totals.");return [e.id,e.batchId,e.saleDate,e.orderId,e.transactionId,e.itemTitle,e.currency,cost(e.saleAmount),e.postingStatus,e.matchStatus];});
  if(r.overlap)issue("Report coverage","","Overlapping movements; do not sum raw source tables.");
  if(!r.orderCount)issue("Report coverage","","No usable imported orders for year; this does not establish zero turnover.");
  if(r.payoutMatchSummary.orphanCount)issue("Payout","","Orphan bank match records require review.");
  const summary=[
    ["Usable source orders",r.orderCount],["Gross sales (reported, EUR)",r.orderCount?money(r.grossCents):""],["Buyer-paid postage (EUR)",r.orderCount?money(r.buyerShippingCents):""],["Recorded platform fees (all usable orders, EUR; may be incomplete)",r.orderCount?money(r.feeCents):""],["Recorded labels (all usable orders, EUR; may be incomplete)",r.orderCount?money(r.labelCostCents):""],["Reported proceeds before stock (EUR; may be incomplete)",r.orderCount?money(r.proceedsBeforeStockCents):""],["Linked orders",p.linkedCount],["Linked proceeds (EUR)",p.linkedCount?money(p.linkedProceedsCents):""],["Known acquisition costs of linked sold items (EUR)",p.linkedCount?money(p.knownStockCents):""],["Known packaging costs (EUR)",p.linkedCount?money(p.knownPackagingCents):""],["Known-cost margin (EUR; not final profit)",money(p.knownMarginCents)],["Eligible standalone expenses (EUR; conditional)",p.expenses.length?money(p.eligibleExpenseCents):""],["Provisional subtotal (EUR; not tax profit)",money(p.afterExpensesCents)],["Reported payouts (EUR; not income)",r.payoutCount?money(r.payoutCents):""],["Matched bank credits (EUR)",money(r.payoutMatchSummary.matchedCents)],["Payouts awaiting review",r.payoutMatchSummary.pendingCount],["Unknown movement amounts",r.unknownTransactions],
    ...Object.entries(p.gapCounts).map(([k,v])=>["Profit report gap: "+k,v]),["Preparation checklist rows (may overlap)",gaps.length]
  ];
  return {format:"resellit-tax-preparation-v1",year,generatedAt,currency:"EUR",taxReady:false,notice:note,tables:[
    table("01-summary","Amounts in EUR; empty values mean unknown or no records, not zero.",["Metric","Value"],summary),
    table("02-classification","Operational classifications only; no legal or tax conclusion.",["Classification","Linked sales","Gross EUR","Known margin EUR","Eligible expense EUR","Provisional subtotal EUR","Incomplete linked rows"],p.groups.map(g=>[g.classification,g.count,g.count?money(g.grossCents):"",money(g.marginCents),g.count?money(g.expenseCents):"",money(g.afterExpensesCents),g.incomplete])),
    table("03-sales","Unique usable report-backed order ledger. Held rows have no margin.",["Sale date","Order ID","Transaction ID","Listing ID","Title","Stock ID","Class","Item EUR","Buyer shipping EUR","Gross EUR","Fee EUR","Label EUR","Acquisition EUR","Packaging EUR","Known margin EUR","Status","Purchase date","Proof filename","Source batch IDs","Review"],orders),
    table("04-stock-sales-outside-ledger","Not included in report-backed profit; do not add without reconciliation.",["Scope","Stock ID","Title","Sale date","Class","Item EUR","Buyer shipping EUR","Order ID","Transaction ID"],outside),
    table("05-source-orders","Raw source rows by batch; overlapping exports may duplicate values. Do not sum.",["Batch ID","Row","Scope","Sale date","Paid date","Shipped date","Order ID","Transaction ID","Listing ID","Title","Quantity","Currency","Item amount","Buyer shipping","Gross","Base fee","Ad fee","Other fee","Label","Status","Source problems"],sourceOrders),
    table("06-source-payment-movements","Raw signed amounts, not additive to sales. Duplicates across batches possible.",["Batch ID","Row","Scope","Date","Type","Order ID","Transaction ID","Listing ID","Currency","Gross","Net"],rawMovements),
    table("07-payouts","Bank reconciliation, not additional revenue. A related outside-year payout may appear for a selected-year bank credit; summary counts use payout dates.",["Scope","Payout date","EUR per row","Multiplicity","Status","Bank date","Bank reference","Evidence reference","Batch IDs","Review"],payoutRows),
    table("08-expenses","Actual recorded expenses; held costs are not deducted.",["Scope","ID","Date","Description","Category","Class","Currency","Amount","Payment","Vendor","Document","Proof status","Stock ID","Purchase ID","eBay transaction","Treatment","Review"],expenseRows),
    table("09-purchases","Transaction gross/allocations, not additional sold-item costs.",["Scope","ID","Date","Invoice date","Invoice","Supplier","Currency","Gross","Tax recorded","Shipping","Payment","Receipt","Proof","Allocated EUR","Difference EUR","Allocation status"],purchaseRows),
    table("10-acquisition-items","Recorded inventory acquisition details; linked historical purchases included. Not summed with invoices.",["Scope","Stock ID","Title","Purchase date","Sale date","Status","Class","Recorded cost EUR","Receipt","Payment","Proof filename","Proof type"],stockRows),
    table("11-legacy-purchases","Historical records may overlap purchase transactions/items.",["Scope","ID","Stock ID","Date","Type","Source","Currency","Gross","Allocated","Receipt","Proof"],legacyRows),
    table("12-purchase-allocations","Allocation references; not separate cash costs.",["ID","Purchase ID","Stock ID","Description","Quantity","Allocated EUR","Method"],allocRows),
    table("13-evidence-index","References only. No original documents, receipt images, raw external path or URL fields included.",["ID","Date","Type","Status","Title","Document","Filename","Issuer","Currency","Amount","Stock ID","Purchase ID","Legacy purchase ID","Expense ID","eBay transaction","Storage"],proofRows),
    table("14-self-receipts","Drafts remain drafts. Original self-receipt documents not included.",["ID","Stock ID","Legacy purchase ID","Date","Status","Currency","Amount","Finalized","PDF evidence ID","Evidence IDs"],slipRows),
    table("15-source-register","Imported reports; locate originals separately.",["Batch ID","Format","Source files","Imported at"],batches.map(b=>[b.id,b.nativeKind||"Legacy",s(b.sourceFileName).split(" + ").map(basename).join(" + "),b.importedAt])),
    table("16-legacy-imports","Non-native imported rows excluded from source-backed totals.",["ID","Batch ID","Sale date","Order ID","Transaction ID","Title","Currency","Recorded sale","Posting","Match"],legacyImports),
    table("17-review-checklist","Resolve these with original records before submission. Counts overlap; absence does not certify completeness.",["Area","Reference","Review required"],gaps)
  ]};
}
const esc=v=>String(v??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
export function taxPreparationHtml(pack){
  return '<!doctype html><html lang="en"><meta charset="utf-8"><title>ResellIt tax preparation '+esc(pack.year)+'</title><style>body{font:14px system-ui;color:#39291f;margin:24px;line-height:1.45}h1{background:#79591b;color:white;padding:18px;border-radius:8px}h2{font-size:18px;margin-top:30px;color:#246d65}table{border-collapse:collapse;font-size:11px;width:100%;margin-bottom:20px}th,td{border:1px solid #d6cbb9;vertical-align:top;padding:4px;overflow-wrap:anywhere}th{background:#f4e9d2;text-align:left}section{overflow:auto}p.warn{background:#fff1cf;padding:12px} @media print{ @page{size:A4 landscape;margin:10mm} body{margin:0}thead{display:table-header-group}tr{break-inside:avoid}h2{break-after:avoid}section{overflow:visible}table{table-layout:fixed;font-size:8px} }</style><h1>ResellIt | Tax preparation pack '+esc(pack.year)+'</h1><p>Generated: '+esc(pack.generatedAt)+' | Confidential financial records</p><p class="warn">'+esc(pack.notice)+'</p>'+pack.tables.map(t=>'<section><h2>'+esc(t.name.replace(/-/g," "))+'</h2><p>'+esc(t.description)+'</p><table><thead><tr>'+t.columns.map(x=>'<th>'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+t.rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join("")+'</tr>').join("")+'</tbody></table>'+(!t.rows.length?'<p>No recorded rows in scope.</p>':'')+'</section>').join("")+'</html>';
}
// Quoted semicolon-separated UTF-8 CSV; guard formula/text injection, including leading whitespace.
const csvCell=v=>{let x=String(v??"");if(!/^-?\d+(?:\.\d+)?$/.test(x)&&/^[\s\u0000-\u001f]*[=+\-@]/.test(x))x="'"+x;if(x.includes("\u0000"))x=x.replace(/\u0000/g,"");return '"'+x.replace(/"/g,'""')+'"';};
export const taxPreparationCsv=t=>"\uFEFF"+[t.columns,...t.rows].map(row=>row.map(csvCell).join(";")).join("\r\n")+"\r\n";
