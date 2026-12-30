import { useState } from "react";
import {
  conditionNeedsReview, conditionReviewKey, outputNeedsReview, outputReviewKey,
  listingCopyBlockReason, listingContainsPrivateNotes, listingTemplateCorruptionReason, validListingPrice, generateListingDraft, generatedConditionText,
  generatedListingTitle, generatedConditionFromFacts, hasListingPreviewInput, listingReadiness,
} from "../../ebayListingTemplate.js";
import {
  ebayConditionText, languageLabel, normalizeBooleanRecord, normalizeListingLanguageValue,
} from "../../resellitSchema.js";
import { Input, Select } from "../shared/FormControls.jsx";
import { GptListingImport } from "./GptListingImport.jsx";
import { IncludedAccessoriesEditor } from "./IncludedAccessoriesEditor.jsx";
import { PackagePlanFields, ListingPriceFields, ItemSpecificsEditor } from "./IntakeDetails.jsx";
import "./ListingStudio.css";
import { statusPresentation } from "../../statusPresentation.js";

const steps = [
  ["facts", "Item facts", "Identity & condition"],
  ["review", "GPT review", "Research & chosen price"],
  ["listing", "eBay listing", "Preview & copy"],
];

const firstRecorded = (...values) => values.find(value => value !== null && value !== undefined && String(value).trim() !== "");
const money = (value) => {
  if (value === null || value === undefined || String(value).trim() === "") return "Not recorded";
  const n = Number(String(value).replace(",", "."));
  return Number.isFinite(n) ? new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" }).format(n) : "Review";
};

function Field({ label, value, onChange, hint, rows = 3, readOnly = false, mono = false }) {
  return <label className="ls-field"><span>{label}</span><textarea rows={rows} value={value ?? ""} onChange={onChange} readOnly={readOnly} className={mono ? "ls-mono" : ""} />{hint && <small>{hint}</small>}</label>;
}

function Fold({ label, open, onToggle, children }) {
  return <section className="ls-fold"><button className="ls-fold-trigger" type="button" aria-expanded={open} onClick={onToggle}><span>{label}</span><span aria-hidden="true">{open ? "▴" : "▾"}</span></button>{open && <div className="ls-fold-body">{children}</div>}</section>;
}

export function EbayStudio({
  form, setForm, formListingLabels, formListingSectionHeadings, conditionDefectsLabel,
  listingChecksOpen, listingAdvancedDetailsOpen, listingConditionHelpersOpen, listingAdditionalNotesOpen,
  listingLanguageOpen, listingAdvancedOutputOpen, conditionGradeOptions, testedStatusOptions,
  defectDisclosureItems, defaultDefectDisclosure, languageOptions, ListingReadinessBadge,
  ListingCompleteness, ListingWarningsPanel, ChecklistGrid, sanitizeHtmlPreview,
  onToggleListingChecks, onToggleListingAdvancedDetails, onToggleListingConditionHelpers,
  onToggleListingAdditionalNotes, onToggleListingLanguage, onToggleListingAdvancedOutput,
  onGenerateFullListingPack, onUpdateListingTitle, onCopyText, classificationLabel, statusLabel,
}) {
  const [stage, setStage] = useState(() => form.productDescriptionText || form.ebayTitle || form.listingTitle ? 1 : 0);
  const [savedPreview, setSavedPreview] = useState(false);
  const privacyBlocked = listingContainsPrivateNotes(form);
  const conditionReview = conditionNeedsReview(form);
  const outputReview = outputNeedsReview(form);
  const readiness = listingReadiness(form);
  const priceReady = validListingPrice(form.chosenListingPrice);
  const conditionBlocked = Boolean(listingCopyBlockReason(form, "condition", generatedConditionText(form)));
  const descriptionBlocked = Boolean(listingCopyBlockReason(form, "html")) || !priceReady;
  const title = form.ebayTitle || form.listingTitle || generatedListingTitle(form);
  const titleLength = Array.from(title).length;
  const titleBlocked = !String(title).trim() || titleLength > 80 || Boolean(listingCopyBlockReason(form, "title", title));
  const actual = generateListingDraft(form);
  const fresh = generateListingDraft(form, { preferSaved: false });
  // When saved copy is stale, show the current source-derived preview but never
  // substitute it into the clipboard until the seller generates or reviews it.
  const showSourcePreview = outputReview && !savedPreview;
  const preview = showSourcePreview ? fresh : actual;
  const plain = actual.description;
  const html = actual.htmlDescription;
  const templateDamage = listingTemplateCorruptionReason(html);
  const set = (key, value) => setForm(current => ({ ...current, [key]: value }));
  const change = key => e => set(key, e.target.value);
  const priceHint = !priceReady ? "Enter a positive EUR price before marking the listing ready." : "";
  const descriptionReason = listingCopyBlockReason(form, "html") || priceHint;
  const recordedNotes = form.researchNotes || form.priceResearchNotes || "";

  return <section className="listing-studio" aria-label="Listing Studio">
    <header className="ls-summary">
      <div className="ls-identity">
        <span className="ls-productmark" aria-hidden="true">▣</span>
        <div><p className="ls-kicker">Stock Control / Listing Studio</p><h3>{form.name || "Untitled item"}</h3><span>{[form.brand, form.model, form.category].filter(Boolean).join(" · ") || "Item details"}</span></div>
      </div>
      <div className="ls-badges"><span>{classificationLabel}</span><span className={statusPresentation(statusLabel)}>{statusLabel}</span><ListingReadinessBadge item={form} /></div>
    </header>
    <nav className="ls-steps" aria-label="Listing steps">
      {steps.map(([key, label, detail], i) => <button key={key} type="button" className={i === stage ? "ls-step active" : "ls-step"} aria-current={i === stage ? "step" : undefined} onClick={() => setStage(i)}><b>{i + 1}</b><span><strong>{label}</strong><small>{detail}</small></span></button>)}
    </nav>
    {(conditionReview || outputReview) && <div className="ls-notice ls-warning" role="alert"><strong>Review required before copying.</strong> {conditionReview && "Check condition wording against the recorded facts. "}{privacyBlocked ? "Internal notes are present in listing copy; clean them before copying. " : outputReview && "Saved description differs from current item details. "}<button type="button" className="ls-link" onClick={() => setStage(2)}>Review the final listing</button></div>}
    <div className="ls-grid">
      <div className="ls-panel">
        <div className="ls-panel-heading"><div><p className="ls-kicker">Step {stage + 1} / 3</p><h3>{["Item identity & condition", "Review & price", "Final eBay listing"][stage]}</h3></div><span className="ls-chip">{["Physical facts", "GPT handoff", "Buyer-facing copy"][stage]}</span></div>
        <div className="ls-panel-body">
          {stage === 0 && <div className="ls-stack">
            <div className="ls-notice"><strong>Record what you know.</strong> These fields update the same item record. Purchase, classification and proof remain in their existing sections.</div>
            <div className="ls-form">
              <Input className="ls-full" label="Item Name" value={form.name || ""} onChange={change("name")} />
              <Input label="Brand" value={form.brand || ""} onChange={change("brand")} />
              <Input label="Model" value={form.model || ""} onChange={change("model")} />
              <Input label="Category" value={form.category || ""} onChange={change("category")} />
              <Input label="Colour" value={form.colour || ""} onChange={change("colour")} />
              <Input label="Manufacturer reference" value={form.researchReference||""} onChange={change("researchReference")}/>
              <Input label="EAN / GTIN (if known)" value={form.researchEAN||""} onChange={change("researchEAN")}/>
              <Input label="Model / manufacture year" value={form.researchYear||""} onChange={change("researchYear")}/>
              <Input className="ls-full" label="Measurements & Size Specs" value={form.measurements || form.sizeSpecs || ""} onChange={e => setForm(current => ({ ...current, measurements: e.target.value, sizeSpecs: e.target.value }))} />
              <Select label="Condition Grade" value={form.conditionGrade || ""} onChange={change("conditionGrade")}><option value="">Select condition</option>{conditionGradeOptions.map(grade => <option key={grade}>{grade}</option>)}{form.conditionGrade && !conditionGradeOptions.includes(form.conditionGrade) && <option>{form.conditionGrade}</option>}</Select>
              <Select label="Tested Status" value={form.testedStatus || "Not specified"} onChange={change("testedStatus")}>{testedStatusOptions.map(status => <option key={status}>{status}</option>)}{form.testedStatus && !testedStatusOptions.includes(form.testedStatus) && <option>{form.testedStatus}</option>}</Select>
            </div>
            <Field label={conditionDefectsLabel} value={form.defectsNotes} onChange={change("defectsNotes")} hint="Record actual defects and wear separately from the German listing text." />
            <Field label="Condition Notes" value={form.conditionNotes} onChange={change("conditionNotes")} />
            <Fold label="Advanced Condition Helpers" open={listingConditionHelpersOpen} onToggle={onToggleListingConditionHelpers}>
              <ChecklistGrid title="Defect Disclosure" items={defectDisclosureItems} value={normalizeBooleanRecord(form.defectDisclosure, defaultDefectDisclosure)} onChange={value => set("defectDisclosure", value)} />
            </Fold>
            <ItemSpecificsEditor form={form} change={set}/>
            <div className="ls-accessories"><IncludedAccessoriesEditor value={form.includedAccessories} onChange={value => set("includedAccessories", value)} /></div>
            <Fold label="Advanced Details" open={listingAdvancedDetailsOpen} onToggle={onToggleListingAdvancedDetails}>
              <div className="ls-stack">
                <Field label="Compatibility & Platform Info" value={form.compatibilityInfo} onChange={change("compatibilityInfo")} />
                <Field label="Key Features" value={form.keyFeatures} onChange={change("keyFeatures")} hint="One feature per line is preferred; comma decimals are preserved." />
              </div>
            </Fold>
          </div>}
          {stage === 1 && <div className="ls-stack">
            <GptListingImport form={form} setForm={setForm} sanitizeHtmlPreview={sanitizeHtmlPreview} />
            <div><p className="ls-section-label">Recorded market research</p><div className="ls-market">
              {[["Low", firstRecorded(form.priceResearchLow, form.researchedLowPrice)], ["Mid", firstRecorded(form.priceResearchMid, form.researchedMidPrice)], ["High", firstRecorded(form.priceResearchHigh, form.researchedHighPrice)]].map(([label, value]) => <div key={label} className="ls-metric"><span>{label}</span><b>{money(value)}</b></div>)}
            </div><p className="ls-subtle">Values from the item record, not live market prices. A suggested price is not the price you chose.</p></div>
            <div className="ls-form">
              <Input label="Suggested Listing Price (€)" value={form.suggestedListingPrice || ""} onChange={change("suggestedListingPrice")} />
              <ListingPriceFields form={form} change={set}/>{priceHint && <p role="status" className="ls-error ls-full">{priceHint}</p>}
            </div>
            <Field label="Research summary" value={recordedNotes} onChange={change("researchNotes")} hint="Research is optional. Verify claims before using them." />
            <Field label="Description & Item Details" value={form.productDescriptionText} onChange={change("productDescriptionText")} hint={formListingSectionHeadings.productDescription + " — buyer-facing product information, not condition or shipping."} rows={5} />
            <div className="ls-notice"><strong>Review physical facts separately.</strong> Confirm identity, accessories and testing in Item facts. The existing GPT importer still requires review before applying proposed fields.</div>
          </div>}
          {stage === 2 && <div className="ls-stack">
            <Fold label="Listing Checks" open={listingChecksOpen} onToggle={onToggleListingChecks}><div className="ls-stack"><ListingCompleteness item={form} /><ListingWarningsPanel item={form} /></div></Fold>
            <label className="ls-field"><span>eBay Title <b className={titleLength > 80 ? "ls-error" : "ls-count"}>{titleLength}/80 characters</b></span><input value={title} onChange={e => onUpdateListingTitle(e.target.value)} /></label>
            <Field label="Description & Item Details" value={form.productDescriptionText} onChange={change("productDescriptionText")} hint="Edit the public text here; the original retro template remains unchanged." rows={4} />
            <Input label="Measurements & Size Specs" value={form.measurements || form.sizeSpecs || ""} onChange={e => setForm(current => ({ ...current, measurements: e.target.value, sizeSpecs: e.target.value }))} />
            <IncludedAccessoriesEditor value={form.includedAccessories} onChange={value => set("includedAccessories", value)} />
            <Field label="Condition Text" value={ebayConditionText(form)} onChange={e => setForm(current => ({ ...current, ebay: { ...(current.ebay || {}), conditionText: e.target.value } }))} hint="Exact condition wording for eBay. Verify against the item facts." />
            <Field label="Condition Preview" value={generatedConditionText(form)} readOnly />
            {conditionReview && <div className="ls-notice ls-warning" role="alert"><strong>Recorded facts may not be reflected in the condition wording.</strong>
              {form.conditionNotes && <p>Condition notes: {form.conditionNotes}</p>}{form.defectsNotes && <p>Defects: {form.defectsNotes}</p>}{form.testedStatus && <p>Test status: {form.testedStatus}</p>}{defectDisclosureItems.filter(([key]) => form.defectDisclosure?.[key]).length > 0 && <p>Selected defects: {defectDisclosureItems.filter(([key]) => form.defectDisclosure?.[key]).map(([,label]) => label).join(", ")}</p>}
              <p>Update condition wording, or explicitly confirm that the recorded facts are accurately disclosed.</p><button className="ls-button secondary" type="button" onClick={() => setForm(current => ({ ...current, conditionReviewKey: conditionReviewKey(current) }))}>Confirm condition wording reviewed</button></div>}
            {!ebayConditionText(form).trim() && generatedConditionFromFacts(form) && <button className="ls-button secondary" type="button" onClick={() => setForm(current => ({ ...current, ebay: { ...(current.ebay || {}), conditionText: generatedConditionFromFacts(current) } }))}>Use recorded condition facts</button>}
            <div className="ls-notice"><strong>Parcel & delivery plan</strong><p>These are planned values, not actual shipping costs. Verify the service and postage on eBay.</p></div>
            <div className="ls-form"><PackagePlanFields form={form} change={set}/></div>
            <Field label="Shipping Notes" value={form.shippingNotes} onChange={change("shippingNotes")} hint="Photos are uploaded directly to eBay, not ResellIt." />
            <Fold label="Buyer Notes (public)" open={listingAdditionalNotesOpen} onToggle={onToggleListingAdditionalNotes}><Field label="Buyer Notes" value={form.buyerNotes} onChange={change("buyerNotes")} hint="Visible to buyers. Purchase, receipt and acquisition notes are private and stay in Purchase." /></Fold>
            <Fold label="Advanced / Language" open={listingLanguageOpen} onToggle={onToggleListingLanguage}><Select label="Language" value={normalizeListingLanguageValue(form)} onChange={e => setForm(current => ({ ...current, language: e.target.value, listingLanguage: languageLabel(e.target.value) }))}>{languageOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select></Fold>
            <div className="ls-notice"><strong>{readiness === "Ready" ? "Listing checks passed." : "Check the listing before copying."}</strong> {priceHint || "Generate Locally refreshes the original retro HTML and plain description from your updated facts. Review the preview before copying. Existing descriptions are never rewritten automatically."}</div>
            {templateDamage && <div className="ls-notice ls-warning" role="alert">{templateDamage}</div>}
            <button type="button" className="ls-button" onClick={onGenerateFullListingPack}>Generate Locally</button>
            {outputReview && <div className="ls-notice ls-warning" role="alert"><strong>{privacyBlocked ? "Private notes detected in listing copy." : "Saved listing output differs from current item details."}</strong><p>{privacyBlocked ? "Regenerate clean descriptions or remove the private wording from both saved outputs and any buyer-facing fields. Internal purchase notes remain unchanged. Review alone cannot unblock private text." : "Generate Locally to refresh both descriptions, or review the saved HTML and plain text before retaining custom wording."}</p><button type="button" className="ls-button secondary" onClick={() => { setSavedPreview(true); if (!listingAdvancedOutputOpen) onToggleListingAdvancedOutput(); }}>Review saved descriptions</button><button type="button" disabled={privacyBlocked || conditionReview || Boolean(templateDamage) || !savedPreview || !listingAdvancedOutputOpen} onClick={() => setForm(current => ({ ...current, outputReviewKey: outputReviewKey(current) }))} className="ls-button secondary">Confirm saved descriptions reviewed</button></div>}
            <Fold label="Advanced Output" open={listingAdvancedOutputOpen} onToggle={onToggleListingAdvancedOutput}><div className="ls-stack">
              <Field label="Generated Plain Description" value={form.generatedPlainDescription || form.descriptionText} onChange={e => setForm(current => ({ ...current, generatedPlainDescription: e.target.value, descriptionText: e.target.value }))} rows={5} />
              <Field label="Raw Generated HTML" hint="Advanced only. Edit facts above and regenerate instead of modifying the template markup." value={form.generatedHtmlDescription || form.htmlDescription} onChange={e => setForm(current => ({ ...current, generatedHtmlDescription: e.target.value, htmlDescription: e.target.value }))} rows={5} mono />
              <div className="ls-buttons"><button type="button" className="ls-button secondary" disabled={descriptionBlocked} title={descriptionReason} onClick={() => onCopyText(formListingLabels.description.toLowerCase(), plain, "plain")}>Copy Plain Description</button><button type="button" className="ls-button secondary" onClick={() => onCopyText("shipping notes", form.shippingNotes || "", "shipping")}>Copy Shipping Notes</button></div>
            </div></Fold>
          </div>}
        </div>
        <footer className="ls-panel-actions">
          <button type="button" className="ls-button secondary" disabled={stage === 0} onClick={() => setStage(s => s - 1)}>{stage === 2 ? "← GPT review" : "← Item facts"}</button>
          {stage < 2 ? <button type="button" className="ls-button" onClick={() => setStage(s => s + 1)}>{stage === 0 ? "Review GPT & price →" : "Review eBay listing →"}</button> : <span className="ls-subtle">Use Save Item above to retain your changes.</span>}
        </footer>
      </div>
      <aside className="ls-preview-column">
        <div className="ls-panel">
          <header className="ls-panel-heading"><div><p className="ls-kicker">Buyer-facing output</p><h3>{normalizeListingLanguageValue(form) === "de" ? "German listing preview" : "Listing preview"}</h3><span>ResellIt's branded template</span></div><span className="ls-chip">{normalizeListingLanguageValue(form).toUpperCase()}</span></header>
          <div className="ls-copybar"><button type="button" disabled={titleBlocked} title={listingCopyBlockReason(form, "title", title) || (titleBlocked ? "Title must be 1-80 characters" : "")} onClick={() => onCopyText("title", title, "title")} className="ls-button secondary">Copy Title</button>
            <button type="button" disabled={conditionBlocked} title={listingCopyBlockReason(form, "condition", actual.condition)} onClick={() => onCopyText(formListingLabels.condition.toLowerCase(), actual.condition, "condition")} className="ls-button secondary">Copy Condition</button>
            <button type="button" disabled={descriptionBlocked} title={descriptionReason} onClick={() => onCopyText("HTML description", html, "html")} className="ls-button teal">Copy HTML Description</button></div>
          <div className="ls-notice"><strong>Copy to eBay:</strong> Enable “HTML-Code anzeigen”, select all existing HTML, paste the copied HTML, then turn HTML mode off and check the preview. Never paste replacement text into the visual editor.</div>
          <div className="ls-preview-meta"><div><span>Chosen listing price</span><strong>{money(form.chosenListingPrice)}</strong></div><ListingReadinessBadge item={form} /></div>
          {outputReview && <div className="ls-compare"><span>{showSourcePreview ? "Current source preview — not saved for copying" : "Saved listing output — needs review"}</span><div className="ls-buttons"><button type="button" className="ls-button secondary" aria-pressed={!savedPreview} onClick={() => setSavedPreview(false)}>Current draft</button><button type="button" className="ls-button secondary" aria-pressed={savedPreview} onClick={() => setSavedPreview(true)}>Saved output</button></div></div>}
          {hasListingPreviewInput(form) ? <div className="ls-buyer-preview" dangerouslySetInnerHTML={{ __html: sanitizeHtmlPreview(preview.htmlDescription) }} /> : <div className="ls-empty-preview">Add item facts or import a GPT package to preview your listing.</div>}
          <footer className="ls-preview-footer"><span>{conditionReview || outputReview ? "Review required" : "Preview reflects current copy"}</span><span>Photos → eBay directly</span></footer>
        </div>
        <div className="ls-notice"><strong>One source of truth.</strong> Editing facts updates the preview. Copy safeguards protect your saved listing; your existing eBay listing is never changed automatically.</div>
      </aside>
    </div>
  </section>;
}
