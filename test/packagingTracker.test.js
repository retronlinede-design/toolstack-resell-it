import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {appendPackagingEvent,assertPackagingEvents,packagingState,packagingSummary,centsFromInput} from '../src/packagingTracker.js';
import {createBackup,prepareBackupRestore,validateStoredCollections} from '../src/backupFoundation.js';
import {loadInitialAppData,STORAGE_KEY} from '../src/resellitStorage.js';
const date='2027-01-01';
const box={id:'box',kind:'lot',date,name:'Standard box',scope:'private',material:'paper',unit:'piece',quantity:'3',gramsPerUnit:'200',cost:'1.00',supplier:'Supplier',dimensions:'35 x 30 x 15'};
const paper={id:'paper',kind:'lot',date,name:'Paper roll',scope:'private',material:'paper',unit:'gram',quantity:'100',cost:'',supplier:''};
const tape={id:'tape',kind:'lot',date,name:'Plastic tape',scope:'business',material:'plastic',unit:'gram',quantity:'30',cost:'0.27'};
const shipment=(id,lines,scope='private',d=date)=>({id,kind:'usage',date:d,scope,shipmentRef:id,itemId:'sold',lines});
const record=(events,draft)=>appendPackagingEvent(events,draft);
test('deduct actual materials and conserve purchased cents across the full lot',()=>{
 let events=record([],box);
 events=record(events,paper);
 events=record(events,shipment('s1',[{lotId:'box',quantity:'1'},{lotId:'paper',quantity:'20'}]));
 assert.equal(packagingState(events).lots[0].remaining,2);
 const report=packagingSummary(events,'2027','private');
 assert.equal(report.materials.paper,220);assert.equal(report.costCents,33);assert.equal(report.unknownCostLines,1);
 events=record(events,shipment('s2',[{lotId:'box',quantity:'1'}]));
 events=record(events,shipment('s3',[{lotId:'box',quantity:'1'}]));
 assert.equal(packagingSummary(events,'2027','private').costCents,100);
 assert.equal(packagingState(events).lots[0].remaining,0);
 assert.equal(packagingState(events).lots[1].remaining,80);
});
test('reject overuse, duplicates, wrong scope, invalid input and tampering',()=>{
 const events=record(record([],box),tape);
 for(const d of [shipment('bad',[{lotId:'box',quantity:'4'}]),shipment('bad',[{lotId:'box',quantity:'0'}]),shipment('bad',[{lotId:'box',quantity:'1.5'}]),shipment('bad',[{lotId:'box',quantity:'1'},{lotId:'box',quantity:'1'}]),shipment('bad',[{lotId:'tape',quantity:'2'}]),shipment('bad',[{lotId:'box',quantity:'1'}],'private','2026-12-31'),{...box,id:'new',cost:'-1'}, {...box,id:'new',gramsPerUnit:''}])assert.throws(()=>record(events,d));
 const saved=record(events,shipment('s',[{lotId:'box',quantity:'1'}]));
 assert.throws(()=>record(saved,{...shipment('new',[{lotId:'box',quantity:'1'}]),shipmentRef:'S'}));
 const corrupted=structuredClone(saved);corrupted.at(-1).lines[0].grams=10;
 assert.throws(()=>assertPackagingEvents(corrupted));
 assert.equal(packagingState(events).lots[0].remaining,3);
});
test('year and personal/business remain separate; no implicit commercial usage',()=>{
 let events=record(record([],box),tape);
 events=record(events,shipment('private',[{lotId:'box',quantity:'1'}]));
 events=record(events,shipment('commercial',[{lotId:'tape',quantity:'10'}],'business'));
 events=record(events,shipment('nextyear',[{lotId:'box',quantity:'1'}],'private','2028-01-01'));
 assert.equal(packagingSummary(events,2027,'private').grams,200);
 assert.equal(packagingSummary(events,2027,'business').materials.plastic,10);
 assert.equal(packagingSummary(events,2028,'private').grams,200);
});
test('reverse shipment to restore stock and allocated cost, preserving history',()=>{
 let events=record([],box);events=record(events,shipment('s1',[{lotId:'box',quantity:'1'}]));events=record(events,shipment('s2',[{lotId:'box',quantity:'1'}]));
 assert.throws(()=>record(events,{id:'bad',kind:'void',date,targetId:'box',reason:'Still used'}));
 events=record(events,{id:'v1',kind:'void',date,targetId:'s1',reason:'Wrong quantity'});
 assert.equal(packagingState(events).lots[0].remaining,2);
 assert.equal(packagingSummary(events,2027,'private').shipments,1);
 assert.throws(()=>record(events,{id:'v2',kind:'void',date,targetId:'s1',reason:'Again'}));
 events=record(events,{...shipment('s3',[{lotId:'box',quantity:'2'}]),shipmentRef:'s1'});
 assert.equal(packagingSummary(events,2027,'private').costCents,100);
 assert.equal(events.length,5);
});
test('zero cost known and blank cost unknown',()=>{assert.equal(centsFromInput('0'),0);assert.equal(centsFromInput(''),null);assert.equal(centsFromInput('1,23'),123);assert.throws(()=>centsFromInput('1.234'));});
test('backup v6 preserves packaging ledger, validates and protects older restore',()=>{
 const events=record([],box), backup=createBackup({items:[{id:'one',name:'Watch'}],packagingEvents:events},date);
 assert.equal(backup.version,6);
 assert.deepEqual(prepareBackupRestore(backup).packagingEvents,events);
 const loaded=loadInitialAppData({getItem:k=>k===STORAGE_KEY?JSON.stringify(backup):null});
 assert.equal(loaded.warning,'');assert.deepEqual(loaded.data.packagingEvents,events);
 const older={...backup,version:5};delete older.packagingEvents;
 assert.deepEqual(prepareBackupRestore(older).packagingEvents,[]);
 assert.throws(()=>prepareBackupRestore(older,[],[],[],events),/omits packaging history/);
 assert.throws(()=>validateStoredCollections({...backup,packagingEvents:undefined}),/packagingEvents/);
 const broken={...backup,packagingEvents:[{...events[0],gramsPerUnit:0}]};
 assert.throws(()=>prepareBackupRestore(broken));
});

test('Packaging page excludes legacy stock cards even with existing inventory',()=>{
 const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
 assert.match(app,/activeTab === "packaging" && <PackagingTracker/);
 assert.match(app,/activeTab !== "packaging" && filtered\.map\(\(item\) => \{/);
});