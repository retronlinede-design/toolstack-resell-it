import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
const nav=readFileSync(new URL("../src/components/finance/FinanceWorkspace.jsx",import.meta.url),"utf8");
test("Finance workspace uses existing read-only dashboard source and all established panel routes",()=>{
 assert.match(app,/<FinanceWorkspace model=\{dashboard\} activePanel=\{activeFinancePanel\}/);
 for(const key of ["thisMonth","yearEnd","reconciliation","expenses","taxRecords"])assert.ok(nav.includes('"'+key+'"'));
 assert.match(nav,/model\.monthly:model\.annual/);
 assert.match(app,/onPurchase=\{\(\)=>\{setPurchaseManagerInitialTransactionId\(""\);setPurchaseManagerOpen\(true\);\}\}/);
 assert.doesNotMatch(nav,/localStorage|fetch\(|persist\(/);
});
test("no disabled fake buttons; shows period-specific reported values and distinct gaps",()=>{
 assert.doesNotMatch(nav,/disabled/);for(const field of ["grossCents","proceedsBeforeStockCents","payoutCents","knownItemMarginCents","missingProof","missingPackaging","unknownTransactions","unpostedCount"])assert.ok(nav.includes(field));
 assert.match(nav,/bank matching pending/i);assert.match(nav,/No expense records does not establish zero spending/);assert.match(nav,/counts may overlap/);
});
