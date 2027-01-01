import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DHL_PRESETS,dhlPreset,parcelFitWarnings} from '../src/dhlParcelPresets.js';
import {validateIntakeDetails} from '../src/intakeDetails.js';
import {newStockIntake,prepareStockIntake} from '../src/stockIntake.js';
import {emptyLucid,cleanLucid} from '../src/lucidRegistration.js';
import {appendAdminReview,assertBusinessAdministration,latestAdmin} from '../src/businessAdministration.js';
import {createBackup,prepareBackupRestore} from '../src/backupFoundation.js';
const at='2027-01-01T12:00:00Z';
const old={...emptyLucid(),status:'not_registered',previousNumber:'DE1234567890123',previousEndedOn:'2024-04-15'};
const review={taskId:'packaging',id:'a',status:'not_started',reference:'Historical registry check',recordedAt:at};
test('DHL presets persist in stock intake and backup without inventing measured weights, postage or actual expenses',()=>{
 const base={...newStockIntake(),name:'Fixture',plannedShippingService:DHL_PRESETS[0].service};
 const r=prepareStockIntake(base,{id:'fixture',now:new Date(at),openListing:true});
 assert.deepEqual(r.errors,[]);
 assert.equal(dhlPreset(r.item.plannedShippingService).maxKg,2);
 for(const key of ['packageWeightKg','packageLengthCm','packageWidthCm','packageHeightCm','plannedShippingCharge','actualShippingCost','shippingCost','shippingChargedToBuyer'])assert.equal(r.item[key],'',key);
 assert.equal(prepareBackupRestore(createBackup({items:[r.item]})).items[0].plannedShippingService,DHL_PRESETS[0].service);
 assert.equal(dhlPreset('DHL Paket'),null);
});
test('parcel fit compares known packed measurements to service limits and preserves legacy untouched values',()=>{
 const two=DHL_PRESETS[0].service,five=DHL_PRESETS[1].service;
 assert.deepEqual(parcelFitWarnings({plannedShippingService:two,packageWeightKg:'2',packageLengthCm:'15',packageWidthCm:'35',packageHeightCm:'30'}),[]);
 assert.ok(parcelFitWarnings({plannedShippingService:two,packageWeightKg:'2.001'}).length);
 assert.ok(parcelFitWarnings({plannedShippingService:two,packageLengthCm:'61'}).length);
 assert.ok(parcelFitWarnings({plannedShippingService:five,packageLengthCm:'120',packageWidthCm:'60',packageHeightCm:'60'}).some(w=>w.includes('girth')));
 const historical={...newStockIntake(),name:'Fixture',plannedShippingService:two,packageWeightKg:'3'};
 assert.deepEqual(validateIntakeDetails({...historical,name:'Unrelated edit'},historical),[]);
 assert.ok(validateIntakeDetails({...historical,packageWeightKg:'4'},historical).length);
 assert.deepEqual(validateIntakeDetails({...historical,plannedShippingService:five},historical),[]);
});
test('ended registration cannot be marked current and current number is distinct',()=>{
 assert.deepEqual(cleanLucid(old),old);
 for(const lucid of [{...old,status:'registered'},{...old,number:old.previousNumber},{...old,status:'registered',number:old.previousNumber},{...old,previousEndedOn:'2024-02-31'},{...old,previousNumber:'DE1'},{...old,contractUntil:'2027-12-31'}])assert.throws(()=>cleanLucid(lucid));
 const current={...old,status:'registered',number:'DE9876543210987',registeredOn:'2027-01-01',provider:'Fixture',contractUntil:'2027-12-31'};
 assert.deepEqual(cleanLucid(current),current);
});
test('LUCID records use existing append-only admin history, survive generic reviews and backup restore',()=>{
 const a=appendAdminReview([],{...review,lucid:old});
 const b=appendAdminReview(a,{...review,id:'b',expectedRevision:'a',note:'General review'});
 assert.equal(a.length,1);assert.deepEqual(latestAdmin(b,'packaging').lucid,old);
 assert.throws(()=>appendAdminReview(b,{...review,id:'c',expectedRevision:'a',lucid:old}),/changed/);
 assert.throws(()=>assertBusinessAdministration([{...a[0],taskId:'insurance'}]));
 assert.deepEqual(prepareBackupRestore(createBackup({businessAdministration:b})).businessAdministration,b);
});
test('Packaging dashboard and both existing item editors use shared presets and private LUCID data',()=>{
 const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
 assert.match(read('components/business/PackagingTracker.jsx'),/DHL_PRESETS.map/);
 assert.match(read('components/business/PackagingTracker.jsx'),/onAdminSave/);
 assert.match(read('components/item-editor/IntakeDetails.jsx'),/DHL_PRESETS.map/);
 for(const p of ['components/item-editor/StockIntake.jsx','components/item-editor/EbayStudio.jsx'])assert.match(read(p),/<PackagePlanFields/);
 assert.doesNotMatch(read('lucidRegistration.js'),/DE\d{13}/);
});
