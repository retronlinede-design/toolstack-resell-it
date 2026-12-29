import test from "node:test";
import assert from "node:assert/strict";
import {buildProfitReport,profitPeriods} from "../src/profitReport.js";
import {readFileSync} from "node:fs";
const nativeKind="german-ebay-pair-v1";
const row={orderId:"o1",transactionId:"t1",listingId:"l1",saleDate:"2026-03-04",title:"Test item",currency:"EUR",quantity:1,itemCents:10000,buyerShippingCents:500,grossCents:10500,baseFeeCents:300,adFeeCents:200,otherFeeCents:0,labelCostCents:619,problems:[]};
const item={id:"i1",name:"Test item",status:"Complete",saleDate:row.saleDate,purchaseDate:"2025-01-02",purchasePrice:"20",finalSalePrice:"100",shippingChargedToBuyer:"5",actualShippingCost:"6.19",packagingCost:"0",ebayFeeMode:"Manual",manualEbayFee:"3",promotedListingFee:"2",otherPlatformFees:"0",ebayOrderId:"o1",ebayTransactionId:"t1",ebayItemId:"l1",classification:"Private Sale / Personal Collection",sellerClassification:"private",proofFileName:"receipt.pdf"};
const rec={nativeKind,nativePosted:true,postingStatus:"posted",postedItemId:"i1",nativeOrder:row};
const batch={nativeKind,id:"batch",rows:[row],transactionRows:[{type:"payout",sourceDate:"2026-04-02",currency:"EUR",netCents:-8000,grossCents:-8000}]};
const input={items:[item],records:[rec],batches:[batch],period:"2026"};
const report=(over={})=>buildProfitReport({...input,...over});
test("matched-order profit is cent exact and cash payout is separate",()=>{
  const before=structuredClone(input),r=report();
  assert.deepEqual([r.linkedCount,r.linkedGrossCents,r.linkedFeesCents,r.linkedLabelsCents,r.linkedProceedsCents,r.knownStockCents,r.knownPackagingCents,r.knownMarginCents],[1,10500,500,619,9381,2000,0,7381]);
  assert.equal(r.report.payoutCents,8000);assert.equal(r.finalProfit,null);assert.equal(r.taxReady,false);assert.deepEqual(input,before);
});
test("blank costs are displayed as unknown, not zero",()=>{
  const r=report({items:[{...item,purchasePrice:"",packagingCost:"",proofFileName:""}]});
  assert.equal(r.knownMarginCents,9381);assert.equal(r.orders[0].stockCents,null);assert.equal(r.orders[0].packagingCents,null);
  assert.deepEqual([r.gapCounts.missingStock,r.gapCounts.missingPackaging,r.gapCounts.missingProof],[1,1,1]);assert.equal(r.hasGaps,true);
});
test("unposted gross remains reported, never a profit or acquisition entry",()=>{
  const r=report({records:[]});assert.equal(r.report.grossCents,10500);assert.equal(r.linkedCount,0);assert.equal(r.knownMarginCents,null);assert.equal(r.excludedCount,1);assert.equal(r.legacy.length,1);
});
test("stale item values, quantity or ambiguous posting are held",()=>{
  for(const overrides of [{items:[{...item,finalSalePrice:"120"}]},{items:[{...item,saleDate:"2026-03-05"}]},{records:[rec,{...rec}]},{batches:[{...batch,rows:[{...row,quantity:2}]}]},{items:[{...item,manualEbayFee:""}]}]){
    assert.equal(report(overrides).linkedCount,0);
  }
});
test("duplicate exports do not double count and conflicting source rows are excluded",()=>{
  assert.equal(report({batches:[batch,{...batch,id:"2"}]}).knownMarginCents,7381);
  const conflict=report({batches:[batch,{...batch,id:"2",rows:[{...row,itemCents:10100,grossCents:10600}]}]});
  assert.equal(conflict.knownMarginCents,null);assert.equal(conflict.gapCounts.excludedOrders,1);
});
test("refunds linked in another month are held, payout dates independent",()=>{
  const r=report({period:"2026-03",batches:[{...batch,transactionRows:[...batch.transactionRows,{type:"refund",sourceDate:"2026-04-01",orderId:"o1",currency:"EUR",netCents:-500}]}]});
  assert.equal(r.orders[0].eligible,false);assert.match(r.orders[0].problems.join(" "),/Refund/);assert.equal(r.report.payoutCents,0);
  assert.equal(report({period:"2026-04"}).knownMarginCents,null);
});
const exp={id:"e1",description:"Market admission",date:"2026-03-04",currency:"EUR",amount:"4,50",category:"Flea-market fees",businessClassification:"private",documentNumber:"R1"};
test("independent reviewed expenses reduce the provisional subtotal once, not linked or mixed costs",()=>{
  const r=report({expenses:[exp,{...exp,id:"e2",description:"Packing",category:"Packaging",amount:"2"},{...exp,id:"e3",description:"Misc",businessClassification:"mixed"},{...exp,id:"e4",description:"Linked",linkedItemId:"i1"},{...exp,id:"e5",description:"No proof",documentNumber:""}]});
  assert.equal(r.eligibleExpenseCents,450);assert.equal(r.afterExpensesCents,6931);assert.equal(r.gapCounts.heldExpenses,4);assert.equal(r.groups[0].afterExpensesCents,6931);
});
test("duplicates and cross-classification expenses are not silently deducted",()=>{
  const r=report({expenses:[exp,{...exp,id:"e2"},{...exp,id:"e3",description:"Business office",businessClassification:"business",category:"Office supplies"}]});assert.equal(r.eligibleExpenseCents,0);assert.equal(r.gapCounts.heldExpenses,3);
});
test("allocation proof must be linked to matching recorded cost",()=>{
  const i={...item,proofFileName:""},p={id:"p",invoiceNumber:"R1",receiptStatus:"Receipt available"};
  const a={itemId:"i1",purchaseTransactionId:"p",allocatedPurchaseCost:"20.00"};
  const r=report({items:[i],purchaseTransactions:[p],purchaseAllocations:[a]});assert.equal(r.gapCounts.missingProof,0);
  const s=report({items:[i],purchaseTransactions:[p],purchaseAllocations:[{...a,allocatedPurchaseCost:"23"}]});assert.equal(s.gapCounts.missingProof,1);assert.equal(s.gapCounts.allocation,1);
});
test("year choices and boundaries follow recorded dates, no fabricated balance for empty period",()=>{
  assert.deepEqual(profitPeriods(input,new Date("2026-12-29T12:00:00")),["2026","2025"]);
  const r=report({period:"2025"});assert.equal(r.knownMarginCents,null);assert.equal(r.recordedAcquisitionCents,2000);
});
test("profit report is routed in Finance and Toolbox and not a write path",()=>{
  const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8"),nav=readFileSync(new URL("../src/components/finance/FinanceWorkspace.jsx",import.meta.url),"utf8"),ui=readFileSync(new URL("../src/components/finance/ProfitReport.jsx",import.meta.url),"utf8"),toolbox=readFileSync(new URL("../src/components/tools/Toolbox.jsx",import.meta.url),"utf8");
  assert.match(app,/activeFinancePanel === "profit_report"/);assert.match(nav,/"profit_report","Profit Report","profit"/);assert.match(toolbox,/name="Profit Report"/);assert.doesNotMatch(ui,/localStorage|persistAll|fetch\(/);assert.match(ui,/Known-cost margin/);assert.match(ui,/Needs review/);
});
