import test from "node:test";
import assert from "node:assert/strict";
import {buildDashboard} from "../src/dashboardModel.js";
import {stockWorkspace,stockQueue,salesWorkspace,salesQueue} from "../src/workspaceQueues.js";
const now=new Date(2026,11,28,12);
const items=[
{id:"listed",name:"Camera",status:"Listed",purchasePrice:"10,50",chosenListingPrice:"99,90",purchaseDate:"2022-01-01"},
{id:"unpriced",name:"Watch",status:"Listed",purchasePrice:"",purchaseDate:"2026-10-01"},
{id:"draft",name:"Radio",status:"Draft",purchasePrice:"0",purchaseDate:"2026-12-01"},
{id:"unlisted",name:"Phone",status:"Draft",stockWorkflow:{listing:"unlisted",stock:"available"},purchasePrice:"5"},
{id:"sold",name:"Sold item",status:"Complete",saleDate:"2026-12-05",purchasePrice:"20",finalSalePrice:"30",shippingChargedToBuyer:"5",stockWorkflow:{order:"completed",listing:"listed",fulfilment:"shipped"}},
{id:"collection",name:"Collection",status:"personal_collection",purchasePrice:"100"},
{id:"contradiction",name:"No longer held",status:"Listed",purchasePrice:"8",stockWorkflow:{stock:"out",order:"sold"}},
{id:"returned",name:"Returned",status:"Returned",purchasePrice:"4"},
{id:"old",name:"Legacy complete",status:"Complete"}];
const row={orderId:"order",transactionId:"txn",title:"Sold item",saleDate:"2026-12-05",paidDate:"2026-12-05",shippedDate:"2026-12-06",currency:"EUR",quantity:1,itemCents:3000,buyerShippingCents:500,grossCents:3500,baseFeeCents:0,adFeeCents:0,otherFeeCents:0,labelCostCents:619,problems:[]};
const nativeKind="german-ebay-pair-v1";
const records=[{id:"native-order:order:txn",nativeKind,nativeOrder:row,nativePosted:true,postingStatus:"posted",postedItemId:"sold"}];
const batches=[{nativeKind,id:"batch",rows:[row],transactionRows:[{type:"payout",sourceDate:"2026-11-25",currency:"EUR",netCents:-10000}]}];
test("inventory counts and stock cost exclude completed, personal, returned and out records",()=>{
 const s=buildDashboard({items,now}).stock;
 assert.deepEqual([s.inventory,s.unsold,s.listed,s.drafts,s.unlisted,s.collection],[9,4,2,1,1,1]);
 assert.equal(s.knownStockCostCents,1550);assert.equal(s.unknownStockCost,1);assert.equal(s.unverifiedStock,3);
});
test("asking value is priced unsold listed records only; decimal comma preserved",()=>{
 const s=buildDashboard({items,now}).stock;
 assert.equal(s.priced,1);assert.equal(s.askingValueCents,9990);assert.equal(s.missingPrices,1);
});
test("dashboard queue counts match exact stock queue results",()=>{
 const s=stockWorkspace(items),d=buildDashboard({items,now}).stock;
 for(const [key,field] of [["unsold","unsold"],["listed","listed"],["draft","drafts"],["unlisted","unlisted"],["missing_price","missingPrices"],["verify_stock","unverifiedStock"]])assert.equal(stockQueue(s.rows,key).length,d[field]);
 assert.equal(stockQueue(s.rows,"missing_price")[0].id,"unpriced");
 assert.ok(!stockQueue(s.rows,"verify_stock").find(r=>r.id==="sold"));
});
test("income uses period-bound report records and separates payout dates",()=>{
 const d=buildDashboard({items,records,batches,now});
 assert.equal(d.month,"2026-12");assert.equal(d.year,"2026");
 assert.equal(d.monthly.report.grossCents,3500);assert.equal(d.monthly.report.proceedsBeforeStockCents,2881);
 assert.equal(d.monthly.report.payoutCount,0);assert.equal(d.annual.report.payoutCents,10000);
 assert.equal(d.annual.report.orderCount,1);assert.equal(d.annual.cashVerified,false);
});
test("empty reports never turn item sale amounts into platform totals",()=>{
 const d=buildDashboard({items,now});assert.equal(d.monthly.report.orderCount,0);assert.equal(d.monthly.rows.length,1);assert.notEqual(d.monthly.postedItemGrossCents,0);
});
test("sales queues and recent order rows preserve source and unmatched states",()=>{
 const r2={...records[0],id:"unmatched",nativePosted:false,postedItemId:"",nativeOrder:{...row,orderId:"second",transactionId:"second",title:"Second",saleDate:"2026-12-10"}};
 const d=buildDashboard({items,records:[...records,r2],batches,now});
 const sales=salesWorkspace(items,[...records,r2]);
 assert.equal(d.sales.unmatched,salesQueue(sales.rows,"unmatched").length);assert.equal(d.recentSales[0].id,"unmatched");assert.equal(d.recentSales[0].posted,false);
 assert.equal(d.recentSales[1].grossCents,3500);
});
test("recent acquisition rows preserve unknown acquisition costs; model is read-only",()=>{
 const before=structuredClone({items,records,batches});
 const d=buildDashboard({items,records,batches,now});
 assert.deepEqual({items,records,batches},before);assert.equal(d.recentPurchases[0].id,"draft");assert.equal(d.recentPurchases[0].costCents,0);assert.equal(d.recentPurchases[1].costCents,null);
});
