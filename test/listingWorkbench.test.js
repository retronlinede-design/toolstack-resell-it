import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {listingWorkbenchRow,nextListingCandidate} from "../src/listingWorkbench.js";
import {stockWorkspace} from "../src/workspaceQueues.js";
import {statusTone} from "../src/statusPresentation.js";
test("workbench distinguishes chosen / minimum prices from historical marketplace observations",()=>{
 const i={id:"a",name:"Watch",status:"Listed",ebayItemId:"123",chosenListingPrice:"35",minimumAcceptPrice:"25",ebayListingSnapshot:{kind:"active",listingId:"123",priceCents:6000,observedAt:"2026-12-28"}};
 const before=JSON.stringify(i),r=listingWorkbenchRow(stockWorkspace([i]).rows[0]);
 assert.equal(r.chosen,35);assert.equal(r.minimum,25);assert.equal(r.reported,60);assert.equal(r.observedAt,"2026-12-28");assert.equal(r.readiness,"Missing required fields");
 assert.equal(JSON.stringify(i),before);
 const other=listingWorkbenchRow(stockWorkspace([{id:"b",name:"Incomplete",status:"Draft",expectedSalePrice:"20",minimumAcceptPrice:"abc"}]).rows[0]);assert.equal(other.chosen,null);assert.equal(other.expected,20);assert.equal(other.minimum,null);assert.equal(other.reported,null);
});
test("next item follows the existing visible queue, skips sold/collection/missing IDs, never wraps",()=>{
 const items=[{id:"a",status:"Draft"},{id:"b",status:"Sold"},{id:"c",status:"personal_collection"},{id:"d",status:"Listed"},{id:"e",status:"Draft"}],ids=["a","b","missing","c","d"];
 assert.equal(nextListingCandidate(items,ids,"a").id,"d");
 assert.equal(nextListingCandidate(items,ids,"d"),null);
 assert.equal(nextListingCandidate(items,ids,"e"),null);
});
test("shared badge colours preserve the distinct lifecycle meanings",()=>{
 assert.equal(statusTone("Listed"),statusTone("Active listing"));assert.equal(statusTone("Draft"),"gold");assert.equal(statusTone("Sold"),"orange");assert.equal(statusTone("Complete"),"green");assert.equal(statusTone("Returned"),"rust");assert.equal(statusTone("unknown"),"neutral");
});
test("next item opens only after successful validated save, sticky toolbar and explicit actions",()=>{
 const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8"),css=readFileSync(new URL("../src/retroUi.css",import.meta.url),"utf8");
 assert.match(app,/nextListingCandidate\(next, listingEditQueue, editingId\)[\s\S]*?if \(!persist\(next\)\) return;[\s\S]*?if \(nextItem\) openPersistedItemEditor\(nextItem, "listing", listingEditQueue\)/);
 assert.match(app,/draftEigenbelegIsDirty\) \{ setItemSaveErrors/);
 assert.match(app,/role="toolbar" aria-label="Item editor actions"/);
 assert.match(app,/disabled=\{!nextListingItem\}/);
 assert.match(css,/\.retro-editor-actions\{position:sticky;top:0/);
});
