import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stockWorkspace, stockQueue, isUnsoldStockRow } from "../src/workspaceQueues.js";
const read=f=>readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
test("Listing Manager opens directly from Dashboard and Stock and returns to Stock Control",()=>{
 const app=read("App.jsx"), dashboard=read("components/inventory/DashboardWorkspace.jsx"), workspace=read("components/inventory/WorkflowWorkspace.jsx");
 assert.match(app,/function openListingManager\(\)[\s\S]*?setStockListingManager\(true\)[\s\S]*?setStockIntakeFocus\(\{queue:"listed",id:null\}\)/);
 assert.match(app,/onListingManager=\{openListingManager\}/);
 assert.match(dashboard,/<BannerAction[^>]*onClick=\{onListingManager\}>Listing Manager/);
 assert.match(workspace,/onClick=\{listingManager\?onCloseListingManager:onListingManager\}/);
 assert.match(workspace,/aria-label="Listing Manager queues"/);
 assert.match(workspace,/listingManager\?isUnsoldStockRow\(row\)/);
 assert.match(app,/onOpenListing=\{\(item, queueIds\) => editItem\(item, "listing", queueIds\)\}/);
});
test("Listing Manager reuses unsold stock queues; sold and collection never become listing candidates",()=>{
 const items=[{id:"a",status:"Listed"},{id:"b",status:"Draft"},{id:"c",status:"Draft",stockWorkflow:{listing:"unlisted"}},{id:"d",status:"Listed",stockWorkflow:{listing:"ended"}},{id:"e",status:"Sold"},{id:"f",status:"personal_collection"},{id:"g",status:"Draft",stockWorkflow:{order:"sold"}}];
 const s=stockWorkspace(items);
 assert.deepEqual(stockQueue(s.rows,"unsold").map(r=>r.id),["a","b","c","d"]);
 for(const [key,id] of [["listed","a"],["draft","b"],["unlisted","c"],["ended","d"]])assert.deepEqual(stockQueue(s.rows,key).filter(isUnsoldStockRow).map(r=>r.id),[id]);
});
