import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
const read = f => readFileSync(new URL("../src/"+f,import.meta.url),"utf8");
test("Main section banners share a single colour-coded component",()=>{
  const banner = read("components/shared/WorkspaceBanner.jsx");
  for (const [section,stripe] of Object.entries({stock:"#b7412e",sales:"#e06b2c",finance:"#f0be45",tools:"#1f9d99"})) {
    assert.match(banner,new RegExp(section+": \\{[^\\n]*stripe: \""+stripe+"\""));
  }
  assert.match(banner,/data-workspace-banner=\{section\}/);
  const files=["inventory/DashboardWorkspace.jsx","inventory/WorkflowWorkspace.jsx","inventory/ListingReconciliation.jsx","finance/FinanceWorkspace.jsx","tools/Toolbox.jsx"];
  for (const file of files) {
    const source=read("components/"+file);
    assert.equal((source.match(/<WorkspaceBanner /g)||[]).length,1,file);
  }
  assert.doesNotMatch(read("App.jsx"),/\{activeTitle\}|\{activeDescription\}/);
});

test("All section pages retain the dashboard width and reserved scrollbar gutter",()=>{
  assert.match(read("index.css"), /html\s*\{\s*scrollbar-gutter: stable;/);
  assert.match(read("App.jsx"), /mx-auto grid w-full min-w-0 max-w-\[1680px\] grid-cols-\[minmax\(0,1fr\)\]/);
  assert.match(read("App.jsx"), /<main className="w-full min-w-0/);
});
