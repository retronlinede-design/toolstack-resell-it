import test from "node:test";
import assert from "node:assert/strict";
import { STORAGE_KEY, OLD_STORAGE_KEY, STORAGE_CONFLICT, STORAGE_UNVERIFIED, captureWorkspaceSnapshot, assertWorkspaceCurrent, commitWorkspaceSnapshot, loadInitialBrowserAppData } from "../src/resellitStorage.js";
import { LEGACY_EBAY_IMPORTS_KEY } from "../src/backupFoundation.js";
const memory=(values={})=>({getItem:key=>values[key]??null,setItem:(key,value)=>{values[key]=value;}});
const payload=name=>JSON.stringify({version:2,items:[{id:"one",name}]});
test("two tabs loaded at the same revision cannot sequentially overwrite newer changes",()=>{
 const storage=memory({[STORAGE_KEY]:payload("original")});
 const tabA=loadInitialBrowserAppData({localStorage:storage});
 const tabB=loadInitialBrowserAppData({localStorage:storage});
 const saved=commitWorkspaceSnapshot(storage,tabA.snapshot,payload("newer"));
 assert.equal(saved[STORAGE_KEY],payload("newer"));
 assert.throws(()=>commitWorkspaceSnapshot(storage,tabB.snapshot,payload("stale")),e=>e.message===STORAGE_CONFLICT);
 assert.equal(storage.getItem(STORAGE_KEY),payload("newer"));
 assert.throws(()=>assertWorkspaceCurrent(storage,tabB.snapshot),e=>e.message===STORAGE_CONFLICT);
 assert.doesNotThrow(()=>commitWorkspaceSnapshot(storage,saved,payload("next")));
});
test("external deletion or legacy batch changes invalidate a stale snapshot",()=>{
 const storage=memory({[STORAGE_KEY]:payload("original")});
 const baseline=captureWorkspaceSnapshot(storage);
 storage.setItem(LEGACY_EBAY_IMPORTS_KEY,"new");
 assert.throws(()=>commitWorkspaceSnapshot(storage,baseline,payload("stale")),e=>e.message===STORAGE_CONFLICT);
 storage.setItem(LEGACY_EBAY_IMPORTS_KEY,null);
 storage.setItem(STORAGE_KEY,null);
 assert.throws(()=>commitWorkspaceSnapshot(storage,baseline,payload("stale")),e=>e.message===STORAGE_CONFLICT);
 assert.equal(storage.getItem(STORAGE_KEY),null);
});
test("first-run snapshots support a verified first and second save",()=>{
 const storage=memory();
 const loaded=loadInitialBrowserAppData({localStorage:storage});
 const saved=commitWorkspaceSnapshot(storage,loaded.snapshot,payload("first"));
 assert.equal(saved[STORAGE_KEY],payload("first"));
 assert.equal(commitWorkspaceSnapshot(storage,saved,payload("second"))[STORAGE_KEY],payload("second"));
});
test("legacy migration captures the new root without discarding legacy records",()=>{
 const storage=memory({[OLD_STORAGE_KEY]:payload("legacy")});
 const loaded=loadInitialBrowserAppData({localStorage:storage});
 assert.equal(loaded.warning,"");
 assert.equal(loaded.data.items[0].name,"legacy");
 assert.equal(loaded.snapshot[STORAGE_KEY],storage.getItem(STORAGE_KEY));
 assert.equal(storage.getItem(OLD_STORAGE_KEY),payload("legacy"));
 assert.doesNotThrow(()=>commitWorkspaceSnapshot(storage,loaded.snapshot,payload("new")));
});
test("readback mismatch never reports successful save",()=>{
 const storage={getItem:()=>null,setItem:()=>{}};
 assert.throws(()=>commitWorkspaceSnapshot(storage,captureWorkspaceSnapshot(storage),payload("not saved")),e=>e.message===STORAGE_UNVERIFIED);
});
test("quota failure preserves prior payload and throws",()=>{
 const storage=memory({[STORAGE_KEY]:payload("old")});
 const baseline=captureWorkspaceSnapshot(storage);
 storage.setItem=()=>{throw new Error("quota")};
 assert.throws(()=>commitWorkspaceSnapshot(storage,baseline,payload("new")),/storage is full/);
 assert.equal(storage.getItem(STORAGE_KEY),payload("old"));
});
