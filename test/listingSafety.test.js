
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { conditionNeedsReview, conditionReviewKey, generatedConditionFromFacts, generateListingDraft, listingCopyBlockReason, listingTemplateCorruptionReason, listingReadiness, listingWarnings, outputNeedsReview, outputReviewKey, validListingPrice } from "../src/ebayListingTemplate.js";
import { normalizeItem } from "../src/resellitSchema.js";

const base = { name:"Test Radio", language:"de", ebayTitle:"Test Radio", productDescriptionText:"Tragbares Radio.", ebay:{conditionText:"Gebraucht. Funktioniert."}, chosenListingPrice:"25", shippingNotes:"DHL mit Sendungsverfolgung", classification:"Private Sale / Personal Collection" };
const generated = item => { const p=generateListingDraft(item,{preferSaved:false}); return {...item, generatedPlainDescription:p.description, generatedHtmlDescription:p.htmlDescription, descriptionText:p.description, htmlDescription:p.htmlDescription}; };

test("positive EUR price validation rejects invalid, zero and negative chosen price", () => {
  for (const price of ["", " ", "0", "0,00", 0, "-10", -1, "abc", "5x", Infinity, NaN, true, "1e2", "2.999"]) {
    assert.equal(validListingPrice(price),false,String(price));
    assert.notEqual(listingReadiness({...base,chosenListingPrice:price}), "Ready");
    assert.ok(listingWarnings({...base,chosenListingPrice:price}).some(w=>w.includes("positive EUR")));
  }
  for (const price of [0.01,"0,01","49,90","49.90",25,"25"]) assert.equal(validListingPrice(price),true,String(price));
});
test("editing source details blocks copying stale saved output; generating refreshes both", () => {
  const prior=generated(base);
  const updated={...prior,productDescriptionText:"Tragbares Radio mit neuem Hinweis."};
  const snapshot=structuredClone(updated);
  assert.equal(outputNeedsReview(prior),false);
  assert.equal(outputNeedsReview(updated),true);
  assert.notEqual(listingReadiness(updated),"Ready");
  assert.ok(listingCopyBlockReason(updated,"html"));
  assert.ok(listingCopyBlockReason(updated,"plain"));
  assert.deepEqual(updated,snapshot);
  const revised=generated(updated);
  assert.equal(outputNeedsReview(revised),false);
  assert.equal(listingCopyBlockReason(revised,"html"),"");
  assert.ok(revised.generatedPlainDescription.includes("neuem Hinweis"));
});
test("legacy custom output remains unchanged and may be explicitly confirmed, but further changes invalidate review", () => {
  const item={...generated(base),generatedPlainDescription:"Manually edited listing",generatedHtmlDescription:"<p>Custom description</p>"};
  assert.ok(outputNeedsReview(item));
  const approved={...item,outputReviewKey:outputReviewKey(item)};
  assert.equal(outputNeedsReview(approved),false);
  assert.equal(outputNeedsReview(normalizeItem(approved)),false);
  assert.equal(approved.generatedPlainDescription,item.generatedPlainDescription);
  assert.ok(outputNeedsReview({...approved,productDescriptionText:"Different"}));
  assert.ok(outputNeedsReview({...approved,generatedHtmlDescription:"<p>New custom</p>"}));
});
test("recorded defects and limited testing cannot silently be obscured by old explicit condition", () => {
  const old=generated(base);
  for (const change of [{defectsNotes:"Display defekt."},{conditionNotes:"Batteriefach beschädigt."},{defectDisclosure:{cracks:true}},{testedStatus:"Not tested"}]) {
    const item={...old,...change};
    assert.ok(conditionNeedsReview(item));
    assert.ok(listingCopyBlockReason(item,"condition"));
    assert.ok(listingCopyBlockReason(item,"html"));
    assert.notEqual(listingReadiness(item),"Ready");
    assert.ok(conditionNeedsReview(generated(item)), "regeneration alone must not approve condition");
  }
  const corrected=generated({...old,defectsNotes:"Display defekt.",ebay:{conditionText:"Gebraucht. Display defekt."}});
  assert.equal(conditionNeedsReview(corrected),false);
  assert.equal(listingCopyBlockReason(corrected,"condition"),"");
});
test("condition review is bound to the exact facts and condition language", () => {
  const item={...base,defectsNotes:"The screen has a crack.",ebay:{conditionText:"Das Display hat einen Riss."}};
  assert.ok(conditionNeedsReview(item));
  const reviewed={...item,conditionReviewKey:conditionReviewKey(item)};
  assert.equal(conditionNeedsReview(normalizeItem(reviewed)),false);
  assert.ok(conditionNeedsReview({...reviewed,defectsNotes:"The screen has a crack. Power supply broken."}));
  assert.ok(conditionNeedsReview({...reviewed,ebay:{conditionText:"Neuwertig."}}));
});
test("locally generated condition includes recorded defects instead of only grade",()=> {
  const text=generatedConditionFromFacts({...base,ebay:{conditionText:""},conditionGrade:"Gut",defectsNotes:"Display defekt."});
  assert.ok(text.includes("Display defekt."));
});
test("both editor and inventory detail enforce copy review",()=>{
  const studio=readFileSync(new URL("../src/components/item-editor/EbayStudio.jsx",import.meta.url),"utf8");
  const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
  assert.match(studio,/disabled=\{conditionBlocked\}/);
  assert.match(studio,/disabled=\{descriptionBlocked\}/);
  assert.match(studio,/Confirm saved descriptions reviewed/);
  assert.match(app,/copyListingText\(item, "html", "HTML description", listingDraft.htmlDescription\)/);
});

test("the original branded template remains intact after product corrections", () => {
  const old = generated(base);
  const updated = generated({...old, measurements:"37 mm / 18 mm", includedItems:"Nicht originale Box", productDescriptionText:"Ein neuer Hinweis <ohne HTML>."});
  assert.equal(listingTemplateCorruptionReason(updated.generatedHtmlDescription), "");
  assert.match(updated.generatedHtmlDescription, /37 mm \/ 18 mm/);
  assert.match(updated.generatedHtmlDescription, /Nicht originale Box/);
  assert.match(updated.generatedHtmlDescription, /&lt;ohne HTML&gt;/);
  for (const stripe of ['height:6px;background:#2f9d9a;border-bottom:3px solid #e0b947;', 'height:3px;background:#d9783b;border-bottom:3px solid #b7412e;']) {
    assert.ok(updated.generatedHtmlDescription.includes(stripe+'"></div>'));
  }
  assert.equal(listingCopyBlockReason(updated,"html"), "");
});

test("eBay visual editor stripe corruption cannot be approved or exported", () => {
  const old = generated(base);
  const damaged = old.generatedHtmlDescription.replace('height:6px;background:#2f9d9a;border-bottom:3px solid #e0b947;"></div>', 'height:6px;background:#2f9d9a;border-bottom:3px solid #e0b947;">Swatch Scuba text</div>');
  const item = {...old, generatedHtmlDescription:damaged, htmlDescription:damaged};
  const reviewed = {...item,outputReviewKey:outputReviewKey(item)};
  assert.match(listingCopyBlockReason(reviewed,"html"), /template is damaged/);
  assert.match(listingCopyBlockReason(reviewed,"plain"), /template is damaged/);
  assert.equal(outputNeedsReview(reviewed), true);
  assert.equal(listingTemplateCorruptionReason("<p>Custom description</p>"),"");
  assert.equal(listingCopyBlockReason(generated(reviewed),"html"),"");
});
