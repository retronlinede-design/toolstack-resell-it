import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
const read = file => readFileSync(new URL("../src/" + file, import.meta.url), "utf8");

test("legacy surfaces use a single scoped retro design system without altering section banners or buyer previews", () => {
  const app = read("App.jsx"), css = read("retroUi.css");
  assert.match(read("main.jsx"), /import '\.\/retroUi\.css'/);
  assert.match(app, /className="resellit-ui /);
  assert.match(app, /data-ui-section=\{activeTab\}/);
  assert.equal((app.match(/className="resellit-description-preview" dangerouslySetInnerHTML/g)||[]).length,2);
  for (const boundary of [".rw-app-sidebar *", ".resellit-workspace-banner *", ".ls-buyer-preview *", ".resellit-description-preview *"]) assert.ok(css.includes(boundary), boundary);
  for (const area of ["stock","sales","finance","business","tools"]) assert.ok(css.includes('data-ui-section="'+area+'"'),area);
});
test("legacy dialog headers share section-matched styling and existing accessible titles", () => {
  for (const file of ["shared/ModalDialog.jsx","inventory/GptItemImport.jsx","item-editor/GptListingImport.jsx","purchases/PurchaseInvoiceManager.jsx"]) {
    const source=read("components/"+file);
    assert.match(source,/retro-dialog-heading/);
    assert.match(source,/role="dialog"/);
    assert.match(source,/aria-modal="true"/);
  }
  assert.match(read("components/shared/FormControls.jsx"), /retro-field/);
});