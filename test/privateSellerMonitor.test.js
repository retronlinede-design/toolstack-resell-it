import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {buildPrivateSellerMonitor,reportingIndicator,officialComparison} from "../src/privateSellerMonitor.js";
const kind="german-ebay-pair-v1";
const row={orderId:"o1",transactionId:"t1",listingId:"l1",saleDate:"2026-03-04",paidDate:"2026-03-05",shippedDate:"2026-03-06",title:"Test item",currency:"EUR",quantity:1,itemCents:10000,buyerShippingCents:500,grossCents:10500,baseFeeCents:300,adFeeCents:200,otherFeeCents:0,labelCostCents:619,problems:[],buyerName:"DoNotExportBuyer"};
const item={id:"i1",name:"Test item",status:"Complete",saleDate:row.saleDate,purchaseDate:"2025-01-02",classification:"Private Sale / Personal Collection",sellerClassification:"private",proofFileName:"C:\\secret\\receipt.pdf",notes:"DoNotExportNotes"};
const rec={nativeKind:kind,nativePosted:true,postingStatus:"posted",postedItemId:"i1",nativeOrder:row};
const batch={nativeKind:kind,id:"batch",sourceFileName:"C:\\secret\\orders.csv",rows:[row],transactionRows:[]};
const input={items:[item],records:[rec],batches:[batch],year:"2026"};
const build=(v={})=>buildPrivateSellerMonitor({...input,...v});
test("annual activity is read-only and deducts recorded platform fees, not stock, label or purchase costs",()=>{
 const before=structuredClone(input),m=build();
 assert.equal(m.orderCount,1);assert.equal(m.lineCount,1);assert.equal(m.grossCents,10500);assert.equal(m.feesCents,500);assert.equal(m.estimatedConsiderationCents,10000);assert.equal(m.shippingLabelsCents,619);
 assert.equal(m.groups[0].count,1);assert.equal(m.coverageVerified,false);assert.equal(m.officialVerified,false);assert.deepEqual(input,before);
 const json=JSON.stringify(m);for(const v of ["DoNotExportBuyer","DoNotExportNotes","secret"])assert.ok(!json.includes(v));
});
test("threshold boundaries use either 30 transactions or EUR 2000, with internal early warning",()=>{
 assert.equal(reportingIndicator(null,null),"no-data");assert.equal(reportingIndicator(23,159999),"not-indicated");
 assert.equal(reportingIndicator(24,0),"approaching");assert.equal(reportingIndicator(0,160000),"approaching");
 assert.equal(reportingIndicator(30,0),"threshold-indicated");assert.equal(reportingIndicator(1,200000),"threshold-indicated");
});
test("duplicate exports do not double count; unique order IDs differ from order lines",()=>{
 const r2={...row,transactionId:"t2",listingId:"l2"};const m=build({batches:[{...batch,rows:[row,r2]},{...batch,id:"2"}]});
 assert.equal(m.orderCount,1);assert.equal(m.lineCount,2);assert.equal(m.estimatedConsiderationCents,20000);
 assert.equal(m.groups[2].count,1);
});
test("conflicting duplicate, missing payment, unknown fees and return are held out",()=>{
 const conflict=build({batches:[batch,{...batch,id:"2",rows:[{...row,grossCents:10600,itemCents:10100}]}]});
 assert.equal(conflict.lineCount,null);assert.ok(conflict.gaps.some(g=>g.includes("excluded")));
 for(const r of [{...row,paidDate:""},{...row,baseFeeCents:null},{...row,problems:["review"]}]){
 const m=build({batches:[{...batch,rows:[r]}]});assert.equal(m.estimatedConsiderationCents,null);assert.equal(m.rows.length,1);assert.ok(m.rows[0].flags.length);
 }
 const returned=build({batches:[{...batch,transactionRows:[{type:"refund",sourceDate:"2027-01-02",orderId:"o1",currency:"EUR",grossCents:-10000,netCents:-10000}]}]});
 assert.equal(returned.estimatedConsiderationCents,null);assert.ok(returned.rows[0].flags.some(f=>f.includes("Refund")));
});
test("no records means unknown, not verified zero; stock outside report stays separate",()=>{
 const m=build({year:"2025"});assert.equal(m.orderCount,null);assert.equal(m.estimatedConsiderationCents,null);assert.equal(m.indicator,"no-data");
 const missing=build({records:[],items:[item,{...item,id:"draft",status:"Draft",classification:"Business Stock / Resale Inventory",sellerClassification:"business"}]});
 assert.equal(missing.groups[2].count,1);assert.equal(missing.stockReview.length,1);assert.equal(missing.soldOutside.length,1);
 assert.equal(missing.orderCount,1);assert.equal(missing.estimatedConsiderationCents,10000);
});
test("official comparison is explicit, validated, and does not change underlying records",()=>{
 const m=build();assert.equal(officialComparison(m,{}),null);assert.equal(officialComparison(m,{count:"1.5",amount:"100"}),null);
 assert.equal(officialComparison(m,{count:"1",amount:"-1"}),null);
 const c=officialComparison(m,{count:"30",amount:"100,01"});assert.equal(c.countDifference,29);assert.equal(c.considerationDifference,1);assert.equal(c.indicator,"threshold-indicated");
 assert.equal(m.officialVerified,false);
});
test("read-only panel connects both Finance and Toolbox and exposes export and guidance",()=>{
 const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8"),nav=readFileSync(new URL("../src/components/finance/FinanceWorkspace.jsx",import.meta.url),"utf8"),ui=readFileSync(new URL("../src/components/finance/PrivateSellerMonitor.jsx",import.meta.url),"utf8"),toolbox=readFileSync(new URL("../src/components/tools/Toolbox.jsx",import.meta.url),"utf8");
 assert.match(app,/activeFinancePanel === "private_seller_monitor"/);assert.match(nav,/"private_seller_monitor","Private Seller Monitor","privateSeller"/);assert.match(toolbox,/name="Private Seller Monitor"/);assert.match(ui,/Download annual review/);assert.doesNotMatch(ui,/localStorage|persistAll|fetch\(/);
});