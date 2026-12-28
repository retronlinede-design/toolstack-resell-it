import test from "node:test";
import assert from "node:assert/strict";
import {buildEbayDraftCsv,draftCandidate,draftEligible,DRAFT_INFO,DRAFT_HEADER} from "../src/ebayDraftExport.js";
const item={id:"test-001",name:"Test Radio",status:"Draft",language:"de",ebayTitle:"Test Radio; \"München\"",productDescriptionText:"Tragbares Radio.",conditionGrade:"Gut",ebay:{conditionText:"Gebraucht. Funktioniert."},chosenListingPrice:"25,50",shippingNotes:"DHL",classification:"Private Sale / Personal Collection"};
const entry=(i=item,category="31387",confirmed=true)=>({item:i,category,confirmed});
test("German draft export uses only tested Draft action and exact schema, preserves text",()=>{
 const before=JSON.stringify(item); const csv=buildEbayDraftCsv([entry()]);
 assert.ok(csv.startsWith(DRAFT_INFO+"\r\n"+DRAFT_HEADER+"\r\n"));
 assert.match(csv,/Draft;RES-test-001;31387;"Test Radio; ""München""";;25\.50;1;;;/);
 assert.match(csv,/;FixedPrice\r\n$/);assert.equal(JSON.stringify(item),before);
});
test("requires explicit review and verified numeric category, refuses duplicate ids",()=>{
 for(const bad of [entry(item,"",true),entry(item,"=123"),entry(item,"31387",false)])assert.throws(()=>buildEbayDraftCsv([bad]));
 assert.throws(()=>buildEbayDraftCsv([entry(),entry()]),/Duplicate/);
});
test("excludes active, sold, returned, personal, reserved, and known marketplace records",()=>{
 for(const i of [{status:"Listed"},{status:"Sold"},{status:"Complete"},{status:"Returned"},{status:"personal_collection"},{stockWorkflow:{stock:"reserved"}},{ebayItemId:"123"},{ebayListingSnapshot:{listingId:"123"}},{saleDate:"2026-01-01"}])assert.equal(draftEligible({...item,...i}),false);
});
test("blocks unsafe or unreviewed output and excludes private acquisition fields",()=>{
 for(const i of [{ebayTitle:"=CMD()"},{chosenListingPrice:"0"},{generatedHtmlDescription:"<p>Confidential note</p>",notes:"Confidential note"},{generatedHtmlDescription:"<script>alert(1)</script>"},{conditionGrade:""}])assert.throws(()=>buildEbayDraftCsv([entry({...item,...i})]));
 const csv=buildEbayDraftCsv([entry({...item,notes:"Private purchase note",purchasePrice:"12",proofNotes:"Secret receipt",noReceiptReason:"No private proof"})]);
 assert.doesNotMatch(csv,/Private purchase note|Secret receipt|No private proof/);
});
test("multiple distinct drafts export once each, fixed quantity and empty condition ID",()=>{
 const csv=buildEbayDraftCsv([entry(),entry({...item,id:"test-002"})]);
 assert.equal((csv.match(/\r\nDraft;/g)||[]).length,2);
 assert.equal(draftCandidate(item,"31387").warnings.length,0);
});
