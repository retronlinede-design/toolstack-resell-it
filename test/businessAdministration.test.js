import test from 'node:test';
import assert from 'node:assert/strict';
import {businessTasks,adminSummary,appendAdminReview,assertBusinessAdministration,latestAdmin} from '../src/businessAdministration.js';
import {createBackup,prepareBackupRestore,validateStoredCollections} from '../src/backupFoundation.js';
import {loadInitialAppData,STORAGE_KEY} from '../src/resellitStorage.js';
const at='2026-12-29T12:00:00Z';
const entry={id:'review1',taskId:'insurance',status:'waiting',reference:'Request dated 29 Dec',note:'Await written response',reviewDate:'2027-01-08',recordedAt:at};
test('new setup has only generic unstarted tasks and no presumed business registration',()=>{
 const s=adminSummary([],'2026-12-29');assert.equal(s.rows.length,13);assert.equal(s.documented,0);assert.equal(s.waiting,0);assert.ok(s.rows.every(r=>r.current===null));assert.equal(new Set(businessTasks.map(r=>r.id)).size,13);
});
test('review appends history, never mutates prior evidence',()=>{
 const first=appendAdminReview([],entry);
 const next=appendAdminReview(first,{...entry,id:'review2',status:'documented',reference:'Written insurer response',expectedRevision:'review1'});
 assert.equal(first.length,1);assert.equal(first[0].status,'waiting');assert.equal(next.length,2);assert.equal(latestAdmin(next,'insurance').status,'documented');assert.equal(adminSummary(next,'2027-01-09').documented,1);
 assert.equal(adminSummary(first,'2027-01-09').overdue,1);
});
test('unverified outcomes, duplicate IDs, stale edits and invalid dates are rejected',()=>{
 const first=appendAdminReview([],entry);
 for(const partial of [{status:'documented',reference:''},{status:'not_applicable',note:''},{reviewDate:'2027-02-31'},{taskId:'fake'},{status:'fake'}])assert.throws(()=>appendAdminReview([],{...entry,...partial}));
 assert.throws(()=>appendAdminReview(first,{...entry,id:'review2'}),/changed/);
 assert.throws(()=>appendAdminReview(first,{...entry,expectedRevision:'review1'}));
 assert.throws(()=>assertBusinessAdministration([entry,entry]));
});
test('v5 backup round-trips admin history and preserves existing items and source batches',()=>{
 const items=[{id:'one',name:'Watch',status:'Draft',stockWorkflow:{listing:'unlisted'}}],batches=[{id:'report',columns:[],rows:[]}];
 const events=appendAdminReview([],entry);
 const backup=createBackup({items,ebayImportBatches:batches,businessAdministration:events},at);
 assert.equal(backup.version,6);
 assert.deepEqual(prepareBackupRestore(backup).businessAdministration,events);
 const loaded=loadInitialAppData({getItem:k=>k===STORAGE_KEY?JSON.stringify(backup):null});
 assert.equal(loaded.warning,'');assert.deepEqual(loaded.data.businessAdministration,events);
 assert.equal(loaded.data.items[0].id,'one');assert.deepEqual(loaded.data.ebayImportBatches,batches);
 const older={...backup,version:4};delete older.businessAdministration;
 assert.deepEqual(prepareBackupRestore(older).businessAdministration,[]);
 assert.throws(()=>prepareBackupRestore(older,batches,[],events),/omits business administration history/);
 const broken={...backup};delete broken.businessAdministration;
 assert.throws(()=>validateStoredCollections(broken),/businessAdministration/);
 assert.throws(()=>prepareBackupRestore({...backup,businessAdministration:[{...entry,status:'documented',reference:''}]}));
});
