import test from "node:test";
import assert from "node:assert/strict";
import {reportFinance,buildFinanceFoundation,financeClassification,validateFinanceExpense,expenseOverlap,moneyCents} from "../src/financeFoundation.js";
const nativeKind="german-ebay-pair-v1";
const row={orderId:"o",transactionId:"t",saleDate:"2026-12-01",title:"Example",currency:"EUR",quantity:1,itemCents:10000,buyerShippingCents:500,grossCents:10500,baseFeeCents:300,adFeeCents:200,otherFeeCents:0,labelCostCents:619,problems:[]};
const payout={type:"payout",sourceDate:"2026-12-02",currency:"EUR",netCents:-8000,grossCents:-8000};
const fee={type:"fee",sourceDate:"2026-12-01",currency:"EUR",netCents:-200,orderId:"o"};
const batch={nativeKind,id:"batch",rows:[row],transactionRows:[payout,fee]};
const posted={nativePosted:true,postingStatus:"posted",nativeOrder:row};
const item={id:"i",name:"Example",status:"Complete",saleDate:"2026-12-01",purchaseDate:"2025-01-02",purchasePrice:"20",finalSalePrice:"100",shippingChargedToBuyer:"5",actualShippingCost:"6.19",packagingCost:"",ebayFeeMode:"Manual",manualEbayFee:"3",promotedListingFee:"2",otherPlatformFees:"0",classification:"Private Sale / Personal Collection",sellerClassification:"private"};
const expense={id:"e",description:"Boxes",date:"2026-12-01",currency:"EUR",amount:"12,50",category:"Packaging",businessClassification:"private",receiptAvailable:"No"};
test("report gross, recorded fees, before-stock proceeds and payout are distinct",()=>{
 const r=reportFinance([batch],[posted],"2026");
 assert.deepEqual([r.orderCount,r.postedCount,r.grossCents,r.proceedsBeforeStockCents,r.payoutCents,r.bankReconciled],[1,1,10500,9381,8000,false]);
});
test("unposted orders remain in report totals without inventing inventory cost",()=>{
 const s=buildFinanceFoundation({batches:[batch],items:[],period:"2026"});
 assert.equal(s.report.unpostedCount,1);assert.equal(s.report.grossCents,10500);assert.equal(s.knownItemMarginCents,0);assert.equal(s.taxReady,false);
});
test("report dates filter payments and sales separately",()=>{
 const later={...batch,transactionRows:[{...payout,sourceDate:"2027-01-02"},{...payout,type:"refund",sourceDate:"2027-01-03",netCents:-100}]};
 assert.equal(reportFinance([later],[],"2026").payoutCount,0);
 const r=reportFinance([later],[],"2027"); assert.equal(r.orderCount,0);assert.equal(r.payoutCents,8000);assert.equal(r.refundDebitCents,100);
});
test("duplicate reports never sum the same order or overlapping payout twice",()=>{
 const r=reportFinance([batch,{...batch,id:"second"}],[],"2026");assert.equal(r.grossCents,10500);assert.equal(r.payoutCents,8000);assert.equal(r.overlap,true);
});
test("conflicting duplicate order amounts are excluded and flagged",()=>{
 const r=reportFinance([batch,{...batch,id:"second",rows:[{...row,itemCents:11000,grossCents:11500}]}],[],"2026");assert.equal(r.orderCount,0);assert.equal(r.excludedOrders,1);
});
test("unknown label cost remains unknown, negative proceeds not clamped",()=>{
 const r=reportFinance([{...batch,rows:[{...row,labelCostCents:null,adFeeCents:12000}]}],[],"2026");assert.equal(r.missingLabels,1);assert.equal(r.proceedsBeforeStockCents,-1800);
});
test("margin separates acquisition period from cost of sold items and flags blank packaging",()=>{
 const s=buildFinanceFoundation({items:[item],period:"2026"});assert.equal(s.knownStockCostCents,2000);assert.equal(s.recordedAcquisitionSpendCents,0);assert.equal(s.knownItemMarginCents,7381);assert.equal(s.missingPackaging,1);assert.equal(s.missingProof,1);assert.equal(s.cashVerified,false);
 const t=buildFinanceFoundation({items:[{...item,purchasePrice:"",packagingCost:"0"}],period:"2026"});assert.equal(t.missingStockCost,1);assert.equal(t.missingPackaging,0);
});
test("classification conflicts and pre-registration are review, not business revenue",()=>{
 assert.equal(financeClassification(item),"private");assert.equal(financeClassification({...item,sellerClassification:"business"}),"review");assert.equal(financeClassification({...item,sellerClassification:"pre_registration",classification:"Business Stock / Resale Inventory"}),"review");assert.equal(financeClassification({...item,sellerClassification:"business",classification:"Business Stock / Resale Inventory"}),"business");
});
test("expense validation handles decimal comma, invalid dates, currencies and proof",()=>{
 assert.equal(moneyCents("12,50"),1250);assert.equal(moneyCents(""),null);assert.deepEqual(validateFinanceExpense(expense,{today:"2026-12-28"}),[]);
 for(const patch of [{amount:"-1"},{amount:"0"},{amount:"abc"},{date:"2026-02-31"},{date:"2027-01-01"},{currency:"USD"},{receiptAvailable:"Yes"}])assert.ok(validateFinanceExpense({...expense,...patch},{today:"2026-12-28"}).length);
});
test("duplicate expenses and imported charges rejected, existing overlap excluded",()=>{
 assert.ok(validateFinanceExpense({...expense,id:"new"},{expenses:[expense],today:"2026-12-28"}).some(e=>e.includes("matching expense")));
 const dup={...expense,amount:"2",ebayTransactionId:"o",category:"Platform/service costs"};
 assert.ok(expenseOverlap(dup,{batches:[batch]}));assert.ok(validateFinanceExpense(dup,{batches:[batch],today:"2026-12-28"}).length);
 const s=buildFinanceFoundation({expenses:[dup],batches:[batch],period:"2026"});assert.equal(s.expenseFlags,1);assert.equal(s.expensesRecordedCents,0);
});
test("expense classifications remain separate and summary never mutates original data",()=>{
 const source={items:[item],expenses:[expense,{...expense,id:"b",businessClassification:"business",amount:"20"},{...expense,id:"m",businessClassification:"mixed",amount:"10"}],batches:[batch],records:[posted],period:"2026"};
 const before=structuredClone(source),s=buildFinanceFoundation(source);
 assert.deepEqual(source,before);assert.equal(s.expenseGroups.find(x=>x.classification==="private").totalCents,1250);assert.equal(s.expenseGroups.find(x=>x.classification==="business").totalCents,2000);assert.equal(s.expenseGroups.find(x=>x.classification==="mixed").totalCents,1000);
});
