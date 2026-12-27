import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newStockIntake, parseIntakeMoney, validateStockIntake, intakeDuplicateToken, intakeDuplicateCandidates, prepareStockIntake, validIntakeDate } from "../src/stockIntake.js";
import { normalizeItem } from "../src/resellitSchema.js";
import { stockWorkspace, stockQueue } from "../src/workspaceQueues.js";
const now=new Date(2026,11,27,12);
const base=()=>({...newStockIntake(),name:"Radio"});
test("new stock never invents historical acquisition, receipt or cost",()=>{
 const f=newStockIntake({name:"Radio",purchaseDate:"2020-01-01",purchasePrice:"10",sourceType:"Flea market",hasReceipt:"Yes"});
 for(const key of ["purchaseDate","purchasePrice","sourceType","sourceName","paymentMethod","proofDate","proofFileName","proofType"]) assert.equal(f[key],"");
 assert.equal(f.hasReceipt,"No");
 assert.equal(f.stockWorkflow.stock,"unknown");
});
test("amounts distinguish unknown from explicit zero and accept German decimals",()=>{
 for(const [input,value] of [["",""],["0","0.00"],["12,50","12.50"],["12.5","12.50"],["001.02","1.02"]]) assert.deepEqual(parseIntakeMoney(input),{ok:true,value});
 for(const input of ["-1","12,5,0","abc","1e3","1.234","Infinity","99999999999999999999"]) assert.equal(parseIntakeMoney(input).ok,false);
});
test("dates must be real and not future; unknown is permitted",()=>{
 for(const value of ["","2026-12-27","2024-02-29"]) assert.equal(validIntakeDate(value,"2026-12-27"),true);
 for(const value of ["2026-02-29","2027-01-01","2026-13-01","2026-2-1"]) assert.equal(validIntakeDate(value,"2026-12-27"),false);
});
test("validation blocks empty identity, invalid cost, and unsupported proof",()=>{
 assert.ok(validateStockIntake(newStockIntake()).some(e=>e.includes("name")));
 assert.ok(validateStockIntake({...base(),purchasePrice:"-1"}).some(e=>e.includes("cost")));
 assert.ok(validateStockIntake({...base(),proofStoredExternally:"Yes",proofType:"Invoice"}).some(e=>e.includes("where")));
 assert.deepEqual(validateStockIntake({...base(),proofStoredExternally:"Yes",proofType:"Invoice",proofFileName:"R-01.pdf"}),[]);
});
test("duplicate signals require deliberate separate-unit confirmation and reset on changed identity",()=>{
 const records=[{id:"old",name:" Radio ",brand:"Sony",model:"WM",researchSerial:"A12"}];
 const f={...base(),brand:"Sony",model:"WM"};
 assert.equal(intakeDuplicateCandidates(f,records).length,1);
 assert.ok(validateStockIntake(f,records).some(e=>e.includes("matching")));
 const token=intakeDuplicateToken(f,records);
 assert.deepEqual(validateStockIntake(f,records,token),[]);
 assert.ok(validateStockIntake({...f,researchSerial:"A13"},records,token).some(e=>e.includes("matching")));
 assert.equal(intakeDuplicateCandidates({...f,name:"Other",brand:"",model:"",researchSerial:"a12"},records).length,1);
});
test("save creates one record with explicit independent state, correct cost and storage",()=>{
 const f={...base(),purchasePrice:"12,50",stockLocation:"Box 3",stockWorkflow:{stock:"available"}};
 const r=prepareStockIntake(f,{id:"new",now});
 assert.deepEqual(r.errors,[]);
 assert.equal(r.item.purchasePrice,"12.50");
 assert.equal(r.item.stockLocation,"Box 3");
 assert.equal(r.item.purchaseDate,"");
 assert.equal(r.item.stockWorkflow.stock,"available");
 assert.equal(r.item.stockWorkflow.listing,"unlisted");
 const n=normalizeItem(r.item);
 assert.equal(n.stockLocation,"Box 3");
 assert.equal(n.purchaseDate,"");
 const model=stockWorkspace([n]);
 assert.equal(model.stockCost,12.5);
 assert.equal(stockQueue(model.rows,"unlisted").length,1);
 assert.equal(prepareStockIntake(f,{id:"new",now,openListing:true}).item.stockWorkflow.listing,"draft");
 const personal=prepareStockIntake({...f,stockWorkflow:{stock:"personal"}},{id:"collection",now,openListing:true}).item;
 assert.equal(personal.status,"personal_collection");
 assert.equal(stockWorkspace([personal]).stockCost,0);
});
test("intake entry points share reviewed save path, no new persistence in UI",()=>{
 const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../src/components/item-editor/StockIntake.jsx",import.meta.url),"utf8");
 assert.match(app,/<StockIntake form=\{form\} setForm=\{setForm\} items=\{items\} onSave=\{saveStockIntake\}/);
 assert.match(app,/prepareStockIntake\(form,\{items,confirmedToken,id:crypto\.randomUUID\(\),openListing\}\)/);
 assert.match(app,/if \(!persist\(\[createdItem,\.\.\.items\]\)\) return false/);
 assert.match(app,/openPersistedItemEditor\(createdItem,"listing"\)/);
 assert.doesNotMatch(ui,/localStorage|fetch\(/);
});

