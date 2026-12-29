import test from "node:test";
import assert from "node:assert/strict";
import {buildTaxPreparation,taxPreparationYears,taxPreparationHtml,taxPreparationCsv} from "../src/taxPreparation.js";
import {readFileSync} from "node:fs";
const nativeKind="german-ebay-pair-v1";
const row={orderId:"o1",transactionId:"t1",listingId:"l1",saleDate:"2026-03-04",paidDate:"2026-03-05",title:"Test item",currency:"EUR",quantity:1,itemCents:10000,buyerShippingCents:500,grossCents:10500,baseFeeCents:300,adFeeCents:200,otherFeeCents:0,labelCostCents:619,problems:[],buyerName:"DoNotExportBuyer"};
const item={id:"i1",name:"Test item",status:"Complete",saleDate:row.saleDate,purchaseDate:"2025-01-02",purchasePrice:"20",finalSalePrice:"100",shippingChargedToBuyer:"5",actualShippingCost:"6.19",packagingCost:"0",ebayFeeMode:"Manual",manualEbayFee:"3",promotedListingFee:"2",otherPlatformFees:"0",ebayOrderId:"o1",ebayTransactionId:"t1",ebayItemId:"l1",classification:"Private Sale / Personal Collection",sellerClassification:"private",proofFileName:"C:\\secret\\receipt.pdf",proofImageDataUrl:"do-not-export-image",notes:"do-not-export-notes"};
const rec={nativeKind,nativePosted:true,postingStatus:"posted",postedItemId:"i1",nativeOrder:row};
const batch={nativeKind,id:"batch",sourceFileName:"orders.csv",rows:[row],transactionRows:[{type:"payout",sourceDate:"2026-04-02",currency:"EUR",netCents:-8000,grossCents:-8000},{type:"purchase",sourceDate:"2026-04-03",currency:"",netCents:null,grossCents:null}]};
const input={items:[item],records:[rec],batches:[batch],year:"2026",generatedAt:"2026-12-29T04:00:00Z"};
const build=(v={})=>buildTaxPreparation({...input,...v});
const find=(p,n)=>p.tables.find(t=>t.name.startsWith(n));
const metric=(p,n)=>find(p,"01").rows.find(r=>r[0]===n)[1];
test("tax pack uses exact profit report totals, separates payouts and includes all schedules without mutation",()=>{
 const before=structuredClone(input),p=build();
 assert.equal(p.taxReady,false);assert.equal(p.tables.length,17);
 assert.equal(metric(p,"Gross sales (reported, EUR)"),"105.00");
 assert.equal(metric(p,"Known-cost margin (EUR; not final profit)"),"73.81");
 assert.equal(metric(p,"Reported payouts (EUR; not income)"),"80.00");
 assert.equal(find(p,"03").rows.length,1);assert.equal(find(p,"06").rows.length,2);
 assert.equal(find(p,"07").rows[0][4],"pending");
 assert.ok(p.tables.every(t=>t.rows.every(r=>r.length===t.columns.length)));assert.deepEqual(input,before);
});
test("unknown amounts stay blank and held orders have no margin",()=>{
 const p=build({records:[]});assert.equal(find(p,"03").rows[0][14],"");
 assert.equal(metric(p,"Known-cost margin (EUR; not final profit)"),"");
 assert.equal(find(p,"06").rows[1][10],"");assert.ok(find(p,"17").rows.some(x=>x[0]==="Payment movement"));
});
test("year scope preserves historical linked purchases and unresolved dates separately",()=>{
 const old={...item,id:"old",name:"Unrelated",saleDate:"2025-01-04",purchaseDate:"2024-01-01"};
 const unknown={...item,id:"undated",saleDate:"",purchaseDate:"2025-04-01"};
 const p=build({items:[item,old,unknown],purchaseTransactions:[{id:"p",purchaseDate:"2025-01-02",currency:"EUR",grossTotal:"20",invoiceNumber:"INV"}],purchaseAllocations:[{id:"a",purchaseTransactionId:"p",itemId:"i1",allocatedPurchaseCost:"20"}]});
 assert.equal(find(p,"10").rows.find(r=>r[1]==="i1")[0],"Related outside year");assert.ok(!find(p,"10").rows.some(r=>r[1]==="old"));
 assert.equal(find(p,"04").rows.find(r=>r[1]==="undated")[0],"Unresolved date");
 assert.equal(find(p,"09").rows[0][0],"Related outside year");assert.equal(find(p,"09").rows[0].at(-1),"Balanced");
});
test("conflicting duplicate source orders do not count twice; raw source rows remain for review",()=>{
 const p=build({batches:[batch,{...batch,id:"2",rows:[{...row,itemCents:10100,grossCents:10600}]}]});
 assert.equal(find(p,"03").rows.length,0);assert.equal(find(p,"05").rows.length,2);assert.ok(find(p,"17").rows.some(r=>r[0]==="Source order"));
});
test("proof metadata, draft self receipts and independent expenses are kept separate",()=>{
 const e={id:"e1",description:"Market admission",date:"2026-03-04",currency:"EUR",amount:"4,50",category:"Flea-market fees",businessClassification:"private",documentNumber:"R1"};
 const p=build({expenses:[e],evidenceRecords:[{id:"proof",expenseId:"e1",documentNumber:"R1",fileName:"C:\\private\\doc.pdf",externalUrl:"https://private.example",notes:"do-not-export-notes",evidenceStatus:"Available"}],eigenbelege:[{id:"draft",itemId:"i1",purchaseDate:"2025-01-02",status:"Draft",generatedHtml:"private html"}]});
 assert.equal(find(p,"08").rows[0][15],"Included in provisional subtotal");assert.equal(metric(p,"Provisional subtotal (EUR; not tax profit)"),"69.31");
 assert.equal(find(p,"13").rows[0][6],"doc.pdf");assert.equal(find(p,"14").rows[0][4],"Draft");assert.ok(find(p,"17").rows.some(r=>r[0]==="Self-receipt"));
 const serialized=JSON.stringify(p);for(const value of ["DoNotExportBuyer","do-not-export-image","do-not-export-notes","private.example","private html","C:\\\\private"])assert.ok(!serialized.includes(value),value);
});
test("reports escape HTML and spreadsheet formulas; unknown CSV values are empty",()=>{
 const p=build({batches:[{...batch,rows:[{...row,title:"<script>alert(1)</script>"}]}]});
 const html=taxPreparationHtml(p);assert.ok(html.includes("&lt;script&gt;"));assert.ok(!html.includes("<script>"));
 const csv=taxPreparationCsv({columns:["A","B","C"],rows:[["=SUM(1,2)",null,"-12.00"],["  +evil","a;b",'"quote"']]});
 assert.ok(csv.includes('"\'=SUM(1,2)";"";"-12.00"'));assert.ok(csv.includes('"\'  +evil"'));assert.ok(csv.includes('"a;b"'));assert.ok(csv.includes('"""quote"""'));
});
test("empty year does not fabricate profit and years include purchase documents",()=>{
 const p=build({year:"2024"});assert.equal(metric(p,"Gross sales (reported, EUR)"),"");assert.equal(p.taxReady,false);
 assert.ok(taxPreparationYears({...input,purchaseTransactions:[{purchaseDate:"2024-03-01"}]},new Date("2026-12-29T12:00:00")).includes("2024"));
 assert.throws(()=>build({year:"2026-03"}),/four-digit/);
});
test("connected UI exports only local downloads and is present in Finance and Toolbox",()=>{
 const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8"),nav=readFileSync(new URL("../src/components/finance/FinanceWorkspace.jsx",import.meta.url),"utf8"),ui=readFileSync(new URL("../src/components/finance/TaxPreparation.jsx",import.meta.url),"utf8"),toolbox=readFileSync(new URL("../src/components/tools/Toolbox.jsx",import.meta.url),"utf8");
 assert.match(app,/activeFinancePanel === "tax_preparation"/);assert.match(nav,/"tax_preparation","Tax Preparation Export","taxExport"/);assert.match(toolbox,/name="Tax Preparation Export"/);assert.doesNotMatch(ui,/localStorage|persistAll|fetch\(/);assert.match(ui,/Download structured pack/);
});
