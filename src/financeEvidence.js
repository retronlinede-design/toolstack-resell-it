// Shared write-time validation; old backups are never rewritten to satisfy these rules.
const trim=v=>String(v??"").trim();
const fold=v=>trim(v).normalize("NFKC").toLowerCase().replace(/\s+/g," ");
export function costCents(value) {
  const raw=trim(value).replace(",",".");
  if(!/^\d+(?:\.\d{1,2})?$/.test(raw))return null;
  const cents=Math.round(Number(raw)*100);
  return Number.isSafeInteger(cents)?cents:null;
}
export function localFinanceDate(now=new Date()){
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
}
export function validFinanceDate(date,today=localFinanceDate()){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(trim(date))||date>today)return false;
  const d=new Date(date+"T00:00:00Z");
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date;
}
export function hasEvidenceReference(e){
  if(!e||["Missing","Archived","Needs review"].includes(e.evidenceStatus))return false;
  return !!(trim(e.documentNumber)||trim(e.fileName)||trim(e.externalPath)||safeExternalUrl(e.externalUrl)||(e.storageType==="indexeddb"&&trim(e.indexedDbBlobKey)));
}
function safeExternalUrl(value){
  if(!trim(value))return false;
  try {return ["https:","http:"].includes(new URL(value).protocol);}catch{return false;}
}
export function linkedFinancialEvidence(owner,records=[],ownerKey){
  return records.filter(e=>{const other=ownerKey==="expenseId"?"purchaseTransactionId":"expenseId";return !e[other]&&((!!owner.id&&e[ownerKey]===owner.id)||((owner.evidenceIds||[]).includes(e.id)&&(!e[ownerKey]||e[ownerKey]===owner.id)));});
}
export function expenseProof(expense,records=[]){
  const linked=linkedFinancialEvidence(expense,records,"expenseId");
  return !!(trim(expense.documentNumber)||linked.some(hasEvidenceReference));
}
export function purchaseProof(transaction,records=[]){
  if(["No receipt","Missing proof","Eigenbeleg needed"].includes(transaction.receiptStatus))return linkedFinancialEvidence(transaction,records,"purchaseTransactionId").some(hasEvidenceReference);
  return !!(trim(transaction.invoiceNumber)||linkedFinancialEvidence(transaction,records,"purchaseTransactionId").some(hasEvidenceReference));
}
export function validateFinancialEvidence(values,today=localFinanceDate()){
  const errors=[];
  if(!hasEvidenceReference(values))errors.push("Enter a document number, file name, external path, or valid reference URL. A blank record is not proof.");
  if(trim(values.externalUrl)&&!safeExternalUrl(values.externalUrl))errors.push("Use a valid HTTP or HTTPS document reference.");
  if(trim(values.documentDate)&&!validFinanceDate(values.documentDate,today))errors.push("Enter a valid document date no later than today.");
  if(trim(values.amount)&&costCents(values.amount)===null)errors.push("Document amount must be a non-negative EUR amount, e.g. 12,50.");
  if(trim(values.currency).toUpperCase()!=="EUR")errors.push("Only EUR is supported.");
  return errors;
}
export function purchaseInputIssues(v,today=localFinanceDate()){
  const errors=[];
  if(!trim(v.purchaseDate))errors.push("Purchase Date is required.");
  else if(!validFinanceDate(v.purchaseDate,today))errors.push("Enter a valid purchase date no later than today.");
  if(trim(v.invoiceDate)&&!validFinanceDate(v.invoiceDate,today))errors.push("Enter a valid invoice date no later than today.");
  if(trim(v.currency).toUpperCase()!=="EUR")errors.push("Only EUR is supported.");
  if(costCents(v.grossTotal)===null)errors.push("Enter a non-negative gross total, including explicit 0 for a free acquisition.");
  for(const [key,label] of [["subtotal","Subtotal"],["taxAmount","Tax amount"],["shippingAmount","Shipping amount"],["discountAmount","Discount amount"]])
    if(trim(v[key])&&costCents(v[key])===null)errors.push(label+" must be a non-negative EUR amount.");
  return errors;
}
export function allocationInputIssues(v){
  const errors=[];
  if(costCents(v.allocatedPurchaseCost)===null)errors.push("Enter a non-negative allocated cost, e.g. 12,50 or explicit 0.");
  if(trim(v.invoiceLineAmount)&&costCents(v.invoiceLineAmount)===null)errors.push("Invoice line amount must be non-negative.");
  if(!/^\d+$/.test(trim(v.quantity))||!Number.isSafeInteger(Number(v.quantity))||Number(v.quantity)<1)errors.push("Quantity must be a positive whole number.");
  return errors;
}
export function purchaseWriteIssues(v,transactions=[],evidenceRecords=[],expenses=[]){
  const errors=purchaseInputIssues(v);
  if(["Receipt available","External proof recorded"].includes(v.receiptStatus)&&!purchaseProof(v,evidenceRecords))errors.push("Record the invoice number or linked document reference, or mark proof missing.");
  if(trim(v.invoiceNumber)&&transactions.some(p=>p.id!==v.id&&fold(p.invoiceNumber)===fold(v.invoiceNumber)&&fold(p.supplierName)===fold(v.supplierName)))errors.push("That supplier invoice is already recorded. Open the existing purchase.");
  if(trim(v.invoiceNumber)&&expenses.some(e=>fold(e.documentNumber)===fold(v.invoiceNumber)&&fold(e.vendorName)===fold(v.supplierName)&&costCents(e.amount)===costCents(v.grossTotal)))errors.push("This invoice and total already appear in expenses. Review the existing record before recording a purchase.");
  return errors;
}
export function normalizeCostText(v){return trim(v).replace(",",".");}
export function exactPurchaseReconciliation(transaction,allocations=[]){
  const matched=allocations.filter(a=>a.purchaseTransactionId===transaction.id);
  const gross=costCents(transaction.grossTotal),costs=matched.map(a=>costCents(a.allocatedPurchaseCost));
  const sum=costs.every(c=>c!==null)?costs.reduce((a,b)=>a+b,0):null;
  const valid=gross!==null&&sum!==null&&Number.isSafeInteger(sum)&&(!transaction.currency||transaction.currency.toUpperCase()==="EUR");
  return {grossTotal:gross===null?null:gross/100,allocatedTotal:sum===null?null:sum/100,difference:valid?(gross-sum)/100:null,allocationCount:matched.length,isBalanced:valid&&gross===sum};
}
