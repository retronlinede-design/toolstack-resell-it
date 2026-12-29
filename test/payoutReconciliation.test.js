
import test from "node:test";
import assert from "node:assert/strict";
import { payoutRows,payoutStatus,recordPayoutMatch,reopenPayoutMatch,assertPayoutReviews } from "../src/payoutReconciliation.js";
import { reportFinance } from "../src/financeFoundation.js";
import { createBackup,prepareBackupRestore,validateStoredCollections } from "../src/backupFoundation.js";
import { loadInitialAppData,STORAGE_KEY } from "../src/resellitStorage.js";
const amounts=[10000,10000,10000,10000,10000,5000,30000];
const dates=["2026-12-14","2026-12-05","2026-11-28","2026-11-07","2026-10-17","2026-09-19","2026-09-03"];
const batch={id:"source-a",nativeKind:"german-ebay-pair-v1",columns:[],rows:[],transactionRows:amounts.map((n,i)=>({type:"payout",sourceDate:dates[i],currency:"EUR",netCents:-n,grossCents:-n}))};
const batches=[batch];
const form={bankDate:"2026-12-15",amount:"100,00",accountAlias:"Example",bankReference:"statement-15-line-2",evidenceReference:"Example statement p2",confirmed:true};
const key=payoutRows(batches)[0].key;
const match=(overrides={})=>recordPayoutMatch({batches,reviews:[],payoutKey:key,form,id:"m1",recordedAt:"2026-12-28T19:00:00Z",today:"2026-12-28",...overrides});
test("Seven report payouts remain 850 EUR until verified separately",()=>{
 const s=payoutStatus(batches,[]);assert.equal(s.reportedCents,85000);assert.equal(s.reportedCount,7);assert.equal(s.matchedCents,0);assert.equal(s.pendingCount,7);
 const history=match();const r=payoutStatus(batches,history);assert.equal(r.matchedCents,10000);assert.equal(r.matchedCount,1);assert.equal(r.pendingCount,6);assert.equal(r.reportedCents,85000);assert.equal(payoutStatus(batches,history,"2026-12").reportedCents,20000);
 const before=reportFinance(batches,[],"2026"),after=reportFinance(batches,[],"2026",history);
 for(const k of ["grossCents","payoutCents","proceedsBeforeStockCents","payoutCount","orderCount"])assert.equal(before[k],after[k]);
 assert.equal(after.bankReconciled,false);
});
test("Unknown, inexact or unevidenced bank credits cannot be matched",()=>{
 for(const patch of [{amount:"99,99"},{amount:""},{bankDate:"2026-12-13"},{bankDate:"2026-12-32"},{bankDate:"2099-01-01"},{accountAlias:""},{bankReference:""},{evidenceReference:""},{confirmed:false}])assert.throws(()=>match({form:{...form,...patch}}));
});
test("Cannot reuse a bank credit or silently overwrite an existing match",()=>{
 const reviews=match(),second=payoutRows(batches)[1].key;
 assert.throws(()=>match({reviews,id:"m2"}),/unavailable/);
 assert.throws(()=>match({reviews,id:"m2",payoutKey:second}),/duplicate/);
});
test("Reopen preserves earlier review and permits correcting it",()=>{
 const reviews=match(),reopened=reopenPayoutMatch({reviews,payoutKey:key,reason:"Wrong statement line",id:"r1"});
 assert.equal(reopened.length,2);assert.equal(payoutStatus(batches,reopened).matchedCount,0);
 const updated=match({reviews:reopened,id:"m2",form:{...form,bankReference:"statement-15-line-3"}});
 assert.equal(updated.length,3);assert.equal(payoutStatus(batches,updated).matchedCount,1);assert.throws(()=>reopenPayoutMatch({reviews:updated,payoutKey:key,reason:"",id:"r2"}));
});
test("Overlapping, repeated or altered sources fail closed rather than double matching",()=>{
 const reviews=match(),duplicate=[batch,{...batch,id:"source-b"}];
 assert.equal(payoutStatus(duplicate,reviews).reportedCents,85000);assert.equal(payoutStatus(duplicate,reviews).matchedCount,0);assert.equal(payoutStatus(duplicate,reviews).reviewCount,7);
 assert.throws(()=>match({batches:duplicate}),/unavailable/);
 const repeated=[{...batch,transactionRows:[...batch.transactionRows,batch.transactionRows[0]]}];assert.equal(payoutStatus(repeated,reviews).matchedCount,0);
 assert.equal(payoutStatus([],reviews).orphanCount,1);
});
test("Version 5 backup and storage preserve review history; older backup cannot silently remove it",()=>{
 const reviews=match(),backup=createBackup({items:[],ebayImportBatches:batches,payoutReviews:reviews});
 assert.equal(backup.version,5);assert.deepEqual(prepareBackupRestore(backup).payoutReviews,reviews);
 const old={...backup,version:3};delete old.payoutReviews;
 assert.deepEqual(prepareBackupRestore(old).payoutReviews,[]);assert.throws(()=>prepareBackupRestore(old,batches,reviews),/omits payout review history/);
 const broken={...backup};delete broken.payoutReviews;assert.throws(()=>validateStoredCollections(broken),/payoutReviews/);
 assert.throws(()=>assertPayoutReviews([{...reviews[0],amountCents:9999}]),/Invalid/);
 const storage={getItem:k=>k===STORAGE_KEY?JSON.stringify(backup):null};const loaded=loadInitialAppData(storage); assert.equal(loaded.warning,"");assert.deepEqual(loaded.data.payoutReviews,reviews);
});
