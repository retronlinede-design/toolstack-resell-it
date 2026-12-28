import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { generateListingDraft, listingContainsPrivateNotes, listingCopyBlockReason, outputNeedsReview, outputReviewKey } from "../src/ebayListingTemplate.js";
import { normalizeItem, normalizeRootAppData } from "../src/resellitSchema.js";

const base = {
  id: "fixture-radio", name: "Test Radio", language: "de", ebayTitle: "Test Radio",
  productDescriptionText: "Tragbares Radio.", ebay: { conditionText: "Gebraucht. Display cracked." },
  conditionNotes:"Display cracked.", defectsNotes: "Display cracked.",
  chosenListingPrice: "25", shippingNotes: "DHL tracked", classification: "Private Sale / Personal Collection",
  purchasePrice: "5", sourceType: "Flea market", notes: "Bought for EUR 5 from A & B.\nNo receipt from seller.",
  proofNotes: "Internal receipt reference R-912", buyerNotes: "Includes a carrying case."
};
const safeDraft = item => generateListingDraft(item, { preferSaved: false });
const sync = item => { const draft = safeDraft(item); return {...item, generatedPlainDescription:draft.description, descriptionText:draft.description, generatedHtmlDescription:draft.htmlDescription, htmlDescription:draft.htmlDescription}; };

test("fresh German and English outputs never include acquisition or receipt notes, but retain buyer notes and defects", () => {
  for (const language of ["de","en"]) {
    const item = {...base,language};
    const draft = safeDraft(item);
    for(const text of [draft.description,draft.htmlDescription]){
      assert.ok(text.includes(base.buyerNotes));
      assert.ok(text.includes("Display cracked."));
      assert.doesNotMatch(text,/Bought for EUR 5|No receipt from seller|R-912/);
    }
    assert.equal(listingContainsPrivateNotes(item),false);
    assert.equal(listingCopyBlockReason(sync(item),"html"),"");
  }
});

test("saved legacy HTML and text containing private notes cannot be copied or approved, even with review key", () => {
  const clean=sync(base);
  for (const [field,leaked] of [
    ["generatedPlainDescription",clean.descriptionText+"\n"+base.notes],
    ["generatedHtmlDescription",clean.htmlDescription+"<p>Bought for EUR 5 from A &amp; B.<br>No receipt from seller.</p>"],
    ["generatedHtmlDescription",clean.htmlDescription+"<p>Internal receipt reference R&#45;912</p>"],
    ["generatedPlainDescription",clean.descriptionText+"\nNo receipt from seller."]
  ]) {
    const item={...clean,[field]:leaked};
    const reviewed={...item,outputReviewKey:outputReviewKey(item)};
    const unchanged=structuredClone(reviewed);
    assert.equal(listingContainsPrivateNotes(reviewed),true);
    assert.equal(outputNeedsReview(reviewed),true);
    assert.match(listingCopyBlockReason(reviewed,"plain"),/internal purchase or proof/);
    assert.match(listingCopyBlockReason(reviewed,"html"),/internal purchase or proof/);
    assert.deepEqual(reviewed,unchanged);
    const regenerated=sync(reviewed);
    assert.equal(listingContainsPrivateNotes(regenerated),false);
    assert.equal(listingCopyBlockReason(regenerated,"html"),"");
    assert.equal(regenerated.notes,base.notes);
    assert.equal(regenerated.proofNotes,base.proofNotes);
  }
});

test("legacy aliases and stale review keys cannot bypass review; safe custom output can be approved",()=>{
  const legacy={...base,descriptionText:"Public info. "+base.notes,htmlDescription:"<p>No receipt from seller.</p>",outputReviewKey:"v1:legacy"};
  const item=normalizeItem(legacy);
  assert.ok(outputNeedsReview(item));
  assert.ok(listingCopyBlockReason(item,"html"));
  const cleanCustom={...sync(base),generatedPlainDescription:"Safe custom wording",generatedHtmlDescription:"<p>Safe custom wording</p>",outputReviewKey:"v1:old-approved"};
  assert.ok(outputNeedsReview(cleanCustom));
  const reviewed={...cleanCustom,outputReviewKey:outputReviewKey(cleanCustom)};
  assert.equal(outputNeedsReview(normalizeItem(reviewed)),false);
  assert.equal(listingCopyBlockReason(reviewed,"html"),"");
});

test("private fields copied manually into other buyer fields are blocked at copy action",()=>{
  for (const [kind,value] of [["title",base.notes],["condition",base.proofNotes],["shipping",base.notes]]) {
    assert.match(listingCopyBlockReason(base,kind,value),/internal purchase or proof/);
  }
  assert.match(listingCopyBlockReason({...base,ebayTitle:base.notes},"title"),/internal purchase or proof/);
  assert.match(listingCopyBlockReason({...base,notes:"EUR 5",generatedPlainDescription:"HINWEISE\nEUR 5"},"plain"),/internal purchase or proof/);
  assert.match(listingCopyBlockReason({...base,noReceiptReason:"Internal missing receipt detail",generatedHtmlDescription:"<p>Internal missing receipt detail</p>"},"html"),/internal purchase or proof/);
  const unsafe={...base,buyerNotes:base.notes};
  assert.ok(listingContainsPrivateNotes(unsafe));
  assert.ok(listingCopyBlockReason({...unsafe,outputReviewKey:outputReviewKey(unsafe)},"html"));
});

test("backup normalization preserves internal notes, buyer notes, and acquisition cost; no migration copies private notes",()=>{
  const legacy=normalizeItem({...base,buyerNotes:undefined});
  assert.equal(legacy.notes,base.notes);
  assert.equal(legacy.buyerNotes,"");
  const restored=normalizeRootAppData(JSON.parse(JSON.stringify({version:2,items:[sync(base)]}))).items[0];
  assert.equal(restored.notes,base.notes);
  assert.equal(restored.proofNotes,base.proofNotes);
  assert.equal(restored.buyerNotes,base.buyerNotes);
  assert.equal(restored.purchasePrice,base.purchasePrice);
});

test("editor wire-up routes public copy into the privacy guard and blocks approval of private text",()=>{
  const studio=readFileSync(new URL("../src/components/item-editor/EbayStudio.jsx",import.meta.url),"utf8");
  const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
  assert.match(studio,/Buyer Notes \(public\)/);
  assert.match(studio,/value=\{form\.buyerNotes\}/);
  assert.doesNotMatch(studio,/value=\{form\.notes\}/);
  assert.match(studio,/disabled=\{privacyBlocked \|\| conditionReview/);
  assert.match(app,/onCopyText=\{\(label, text, kind\) => copyListingText\(form, kind, label, text\)\}/);
  assert.match(app,/listingCopyBlockReason\(item, kind, text\)/);
});
