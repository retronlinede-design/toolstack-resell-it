import test from "node:test";
import assert from "node:assert/strict";
import { costCents, expenseProof, purchaseProof, purchaseWriteIssues, exactPurchaseReconciliation, allocationInputIssues } from "../src/financeEvidence.js";
import { createPurchaseTransactionRecord, createTransactionEvidenceRecord, updatePurchaseAllocationRecord, purchaseReconciliationStatus } from "../src/purchaseManager.js";
import { createExpenseEvidenceRecord, filterExpenses, auditExpenseIssues, expenseTotal } from "../src/expenseManager.js";
import { preparePurchaseWithItems, createStockRowDraft } from "../src/purchaseBatch.js";
import { validateFinanceExpense } from "../src/financeFoundation.js";
const timestamp="2026-08-11T12:00:00Z";
const p={id:"p",purchaseDate:"2026-08-01",currency:"EUR",grossTotal:"12,50",supplierName:"Shop",invoiceNumber:"R1"};
test("cent validation distinguishes zero, blank, malformed, excess precision, and negative",()=>{
  assert.equal(costCents("0"),0);assert.equal(costCents("12,50"),1250);
  for(const v of ["","-2","12.555","1,000.00","NaN","1e2"])assert.equal(costCents(v),null);
});
test("purchase create rejects negative amounts, malformed or future dates, foreign currency",()=>{
  for(const fields of [{grossTotal:"-5"},{purchaseDate:"2026-02-30"},{purchaseDate:"2099-01-01"},{purchaseDate:""},{currency:"USD"},{taxAmount:"bad"}])
    assert.ok(createPurchaseTransactionRecord({...p,...fields},"new",timestamp).errors.length);
  assert.equal(createPurchaseTransactionRecord({...p,grossTotal:"0"},"new",timestamp).errors.length,0);
});
test("purchase invoice duplicate and expense duplication are blocked",()=>{
  assert.match(purchaseWriteIssues({...p,id:"new"},[p]).join(" "),/already recorded/);
  assert.match(purchaseWriteIssues(p,[],[],[{documentNumber:"r1",vendorName:"shop",amount:"12.50"}]).join(" "),/expenses/);
  assert.equal(purchaseWriteIssues(p,[p]).length,0);
  assert.match(validateFinanceExpense({id:"e",description:"Invoice",date:p.purchaseDate,documentNumber:"R1",vendorName:"Shop",amount:"12,50",currency:"EUR"},{purchaseTransactions:[p]}).join(" "),/purchase total/);
});
test("invalid amount or quantity and unknown data cannot become balanced",()=>{
  assert.ok(allocationInputIssues({allocatedPurchaseCost:"-5",quantity:"0"}).length===2);
  assert.ok(updatePurchaseAllocationRecord({id:"a",purchaseTransactionId:"p",itemId:"i",quantity:"1",allocatedPurchaseCost:"3"},{quantity:"1.5",allocatedPurchaseCost:"junk"},timestamp).errors.length);
  assert.equal(purchaseReconciliationStatus({...p,grossTotal:"junk"},[]).status,"Needs review");
  assert.equal(exactPurchaseReconciliation(p,[{purchaseTransactionId:"p",allocatedPurchaseCost:"bad"}]).isBalanced,false);
  assert.equal(exactPurchaseReconciliation(p,[{purchaseTransactionId:"p",allocatedPurchaseCost:"12.50"}]).isBalanced,true);
});
test("batch validation fails before creating records even with balance override",()=>{
  let id=0; const result=preparePurchaseWithItems({transactionDraft:p,stockRows:[createStockRowDraft("1",{name:"Item",allocatedPurchaseCost:"-1",quantity:"0"})],requireBalanced:false,generateId:()=>String(++id),timestamp});
  assert.equal(result.ok,false);assert.equal(id,0);assert.deepEqual(result.items,[]);
});
test("blank evidence and unsafe document references never qualify as proof",()=>{
  assert.ok(createExpenseEvidenceRecord({},"e","x",timestamp).errors.length);
  assert.ok(createTransactionEvidenceRecord({externalUrl:"javascript:alert(1)"},"p","x",timestamp).errors.length);
  assert.ok(createTransactionEvidenceRecord({documentNumber:"R1",amount:"-5"},"p","x",timestamp).errors.length);
  assert.equal(purchaseProof({id:"p"},[{id:"x",purchaseTransactionId:"p"}]),false);
  assert.equal(expenseProof({id:"e",receiptAvailable:"Yes",evidenceIds:["x"]},[{id:"x",expenseId:"other",fileName:"receipt.pdf"}]),false);
  assert.equal(expenseProof({id:"e",evidenceIds:["x"]},[{id:"x",purchaseTransactionId:"p",fileName:"receipt.pdf"}]),false);
  assert.equal(expenseProof({id:"e"},[{id:"x",expenseId:"e",fileName:"receipt.pdf"}]),true);
  assert.ok(purchaseWriteIssues({...p,invoiceNumber:"",receiptStatus:"Receipt available"}).length);
});
test("expense filters and diagnostics agree; valid costs are counted without double conversion",()=>{
  const a={id:"a",date:"2026-08-01",description:"Tape",amount:"12,50",currency:"EUR",businessClassification:"private",receiptAvailable:"Yes"};
  const b={id:"b",...a,id:"b",amount:"junk",receiptAvailable:"No"};
  const records=[{expenseId:"a",fileName:"tape.pdf"}];
  assert.deepEqual(filterExpenses([a,b],{proofStatus:"Proof recorded",evidenceRecords:records}).map(e=>e.id),["a"]);
  assert.ok(auditExpenseIssues([b],records)[0].issues.includes("missing_proof"));assert.ok(auditExpenseIssues([b],records)[0].issues.includes("invalid_amount"));
  assert.equal(expenseTotal([a,b,{amount:"12.50",currency:"USD"}]),12.5);
});
