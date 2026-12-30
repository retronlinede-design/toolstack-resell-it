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

test("Banner text is contained and wraps; all header controls use one action design",()=>{
 const banner=read("components/shared/WorkspaceBanner.jsx"),css=read("components/shared/WorkspaceBanner.css");
 assert.match(css,/container: workspace-banner \/ inline-size/);
 assert.match(css,/overflow-wrap: anywhere/);
 assert.match(css,/grid-template-columns: minmax\(0, 1fr\)/);
 assert.match(css,/flex-wrap: wrap/);
 assert.match(css,/width: max-content/);
 assert.match(css,/min-height: 36px/);
 assert.doesNotMatch(css,/172px|grid-auto-rows:/);
 assert.match(banner,/resellit-banner-text/);
 assert.match(banner,/resellit-banner-actions/);
 for(const name of ["inventory/DashboardWorkspace.jsx","inventory/WorkflowWorkspace.jsx","inventory/ListingReconciliation.jsx","finance/FinanceWorkspace.jsx","tools/Toolbox.jsx"]){const src=read("components/"+name);const hero=src.match(/<WorkspaceBanner [\s\S]*?<\/WorkspaceBanner>/)?.[0];assert.ok(hero?.includes("<BannerAction"),name);assert.doesNotMatch(hero,/<button |<Button |<Action /);}
});
