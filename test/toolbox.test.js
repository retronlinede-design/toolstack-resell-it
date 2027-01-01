import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
const tools=readFileSync(new URL("../src/components/tools/Toolbox.jsx",import.meta.url),"utf8");
test("toolbox reuses the actual stock, marketplace, sales, finance, and backup entry points",()=>{
 for(const queue of ["draft","review","verify_stock","missing_price"]) assert.ok(tools.includes('onStock("'+queue+'")'));
 for(const route of ["thisMonth","yearEnd","taxRecords","expenses","reconciliation"]) assert.ok(tools.includes('onFinance("'+route+'")'));
 assert.match(tools,/onSales\("dispatch"\)/);
 assert.match(app,/onListingReconciliation=\{\(\)=>\{setActiveToolPanel\(null\);openStockQueue\("all"\);setListingReconciliationOpen\(true\);\}\}/);
 assert.match(app,/onFinance=\{key=>\{setActiveToolPanel\(null\);openDashboardFinance\(key\);\}\}/);
 assert.match(app,/onExport=\{exportJson\}/);
 assert.match(tools,/onClick=\{onExport\}/);
 assert.doesNotMatch(tools,/localStorage|fetch\(|persist\(|window\.open/);
});
test("roadmap is informational rather than dead or fake buttons and tooling makes no legal determination",()=>{
 assert.match(tools,/roadmap\.map\(\(\[state,name,detail\]\)=><article/);
 assert.match(tools,/Not yet available/);
 assert.doesNotMatch(tools,/\sdisabled(?:=|\s|>)/);
 assert.match(app,/not a determination of tax obligations or private seller eligibility/);
 assert.match(app,/Version 6 JSON backups include all thirteen data collections/);
 assert.match(app,/raw eBay import batches/);
 assert.match(tools,/Advanced diagnostics/);
 assert.match(tools,/onPanel\("canonical_field_audit"\)/);
});

test("Backup tools and AI import live in Toolbox instead of duplicated sidebar",()=>{
 const sidebar=app.match(/<aside className="rw-app-sidebar[\s\S]*?<\/aside>/)?.[0];
 assert.ok(sidebar);
 assert.doesNotMatch(sidebar,/Import GPT Item|Export Backup|Import Backup|AI Tools/);
 assert.match(tools,/<Tool name="Import GPT Item"/);
 assert.match(tools,/<Tool name="Import Backup"[^>]*onClick=\{onImportBackup\}/);
 assert.match(app,/onImportBackup=\{\(\)=>backupFileInputRef.current\?\.click\(\)\}/);
 assert.match(app,/ref=\{backupFileInputRef\}[^>]*onChange=\{importBackupJson\}/);
 assert.match(app,/Seller’s Toolbox → Help & backup/);
 assert.match(app,/window.confirm\(`Restore this ResellIt backup/);
 assert.match(tools,/role="status"/);
});
