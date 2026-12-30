import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { generateListingDraft, listingCopyBlockReason, outputNeedsReview } from "../src/ebayListingTemplate.js";

const studio=readFileSync(new URL("../src/components/item-editor/EbayStudio.jsx",import.meta.url),"utf8");
const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
const workspace=readFileSync(new URL("../src/components/inventory/WorkflowWorkspace.jsx",import.meta.url),"utf8");
test("Listing Studio has one shared item form, three reachable steps, and the existing reviewed importer",()=>{
  for(const name of ["Item facts","GPT review","eBay listing"]) assert.ok(studio.includes(name));
  assert.match(studio,/steps\.map/);
  assert.match(studio,/setStage\(i\)/);
  assert.match(studio,/<GptListingImport form=\{form\} setForm=\{setForm\}/);
  assert.match(studio,/<IncludedAccessoriesEditor value=\{form\.includedAccessories\}/);
  assert.match(app,/onClick=\{\(\) => saveCurrentItem\(\)\}[^>]*>Save Item<\/button>/);
  assert.doesNotMatch(studio,/localStorage|onSaveItem|fetch\(/);
});
test("draft and listed stock records link directly to the real listing editor, not duplicate item creation",()=>{
  assert.match(workspace,/\["Draft","Listed"\]\.includes\(row\.status\).*?openListing\(row\.item\)/s);
  assert.match(app,/onOpenListing=\{\(item, queueIds\) => editItem\(item, "listing", queueIds\)\}/);
  assert.match(app,/openPersistedItemEditor\(item, workflowSection, queueIds\)/);
});
test("preview distinguishes current source content from saved output, and copy remains guarded",()=>{
  assert.match(studio,/showSourcePreview \? fresh : actual/);
  assert.match(studio,/sanitizeHtmlPreview\(preview\.htmlDescription\)/);
  assert.match(studio,/disabled=\{descriptionBlocked\}/);
  assert.match(studio,/onCopyText\("HTML description", html, "html"\)/);
  assert.match(studio,/Photos (?:→|.*) eBay directly/);
  const base={name:"Radio",language:"de",ebay:{conditionText:"Gebraucht."},productDescriptionText:"Tragbares Radio",chosenListingPrice:"30",shippingNotes:"DHL"};
  const old=generateListingDraft(base,{preferSaved:false});
  const newItem={...base,generatedPlainDescription:old.description,generatedHtmlDescription:old.htmlDescription,productDescriptionText:"Neuer Hinweis"};
  assert.ok(outputNeedsReview(newItem));
  assert.ok(listingCopyBlockReason(newItem,"html"));
  assert.ok(generateListingDraft(newItem,{preferSaved:false}).description.includes("Neuer Hinweis"));
  assert.equal(generateListingDraft(newItem).description,old.description);
});
