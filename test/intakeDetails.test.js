import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newStockIntake,prepareStockIntake } from "../src/stockIntake.js";
import { acquisitionLabel,validateIntakeDetails,cleanIntakeDetails,parseIntakeDecimal } from "../src/intakeDetails.js";
import { normalizeItem } from "../src/resellitSchema.js";
import { createBackup,prepareBackupRestore } from "../src/backupFoundation.js";
import { generateListingDraft,outputNeedsReview } from "../src/ebayListingTemplate.js";
import { stockWorkspace } from "../src/workspaceQueues.js";
const now=new Date(2026,11,28,12);
const base=()=>({...newStockIntake(),name:"TEST ONLY compact camera",brand:"Fixture",model:"AF-1"});
const complete=()=>({...base(),purchaseYear:"2022",purchasePrice:"5",notes:"PRIVATE FIXTURE: Bought at flea market, no receipt.",conditionGrade:"Gut",testedStatus:"Partially tested",conditionNotes:"Power and functions tested; no film developed.",defectsNotes:"Light scratches",chosenListingPrice:"20",minimumAcceptPrice:"15",packageWeightKg:"2",packageLengthCm:"30",packageWidthCm:"25",packageHeightCm:"15",plannedShippingService:"DHL Paket",plannedShippingCharge:"5",itemSpecifics:[{name:" Filmformat ",value:" 35 mm "},{name:"Fokus",value:"Fixfokus"}]});
test("year-only acquisition is saved without an invented day or proof date",()=>{
 const r=prepareStockIntake(complete(),{id:"fixture",now,openListing:true});
 assert.deepEqual(r.errors,[]);
 assert.equal(r.item.purchaseDate,"");assert.equal(r.item.purchaseYear,"2022");assert.equal(r.item.proofDate,"");
 assert.equal(acquisitionLabel(r.item),"2022 (year only)");
 assert.equal(stockWorkspace([r.item]).rows[0].date,"2022 (year only)");
 assert.equal(normalizeItem({purchaseYear:"2022"}).purchaseDate,"");
 for(const data of [{purchaseYear:"2027"},{purchaseYear:"22"},{purchaseYear:"2022",purchaseDate:"2022-01-01"}]) assert.ok(validateIntakeDetails({...base(),...data},null,"2026-12-28").length);
});
test("parcel, pricing, condition, specifics persist through backup without recording a sale",()=>{
 const r=prepareStockIntake(complete(),{id:"fixture",now,openListing:true});
 assert.deepEqual(r.errors,[]);
 const i=normalizeItem(r.item);
 assert.equal(i.packageWeightKg,"2.000");assert.equal(i.packageLengthCm,"30.00");assert.equal(i.packageWidthCm,"25.00");assert.equal(i.packageHeightCm,"15.00");
 assert.equal(i.chosenListingPrice,"20.00");assert.equal(i.minimumAcceptPrice,"15.00");assert.equal(i.plannedShippingCharge,"5.00");assert.equal(i.plannedShippingService,"DHL Paket");
 for(const key of ["saleDate","finalSalePrice","shippingChargedToBuyer","actualShippingCost","shippingCost"]) assert.equal(i[key],"");
 assert.equal(i.testedStatus,"Partially tested");assert.equal(i.defectsNotes,"Light scratches");
 assert.deepEqual(i.itemSpecifics,[{name:"Filmformat",value:"35 mm"},{name:"Fokus",value:"Fixfokus"}]);
 assert.deepEqual(prepareBackupRestore(createBackup({items:[i]})).items[0],i);
 const pack=generateListingDraft(i,{preferSaved:false});
 for(const copy of [pack.description,pack.htmlDescription]){assert.doesNotMatch(copy,/PRIVATE FIXTURE|minimumAcceptPrice|15\.00|flea market/);}
});
test("optional quantities and prices reject invalid or reversed values and preserve zero postage",()=>{
 assert.deepEqual(parseIntakeDecimal("1,250",3,true),{ok:true,value:"1.250"});
 assert.deepEqual(parseIntakeDecimal("0",2),{ok:true,value:"0.00"});
 assert.equal(parseIntakeDecimal("0",3,true).ok,false);
 for(const values of [
  {packageWeightKg:"-2"},{packageLengthCm:"0"},{packageHeightCm:"1e2"},{plannedShippingCharge:"-1"},
  {chosenListingPrice:"5",minimumAcceptPrice:"6"},{chosenListingPrice:"",minimumAcceptPrice:"5"},
  {chosenListingPrice:"0"},{minimumAcceptPrice:"0"},{itemSpecifics:[{name:"Material",value:""}]},
  {itemSpecifics:[{name:" material ",value:"Metal"},{name:"Material",value:"plastic"}]},
 ]) assert.ok(validateIntakeDetails({...base(),...values},null,"2026-12-28").length,JSON.stringify(values));
 assert.deepEqual(validateIntakeDetails({...base(),plannedShippingCharge:"0"},null,"2026-12-28"),[]);
 assert.equal(cleanIntakeDetails({...base(),plannedShippingCharge:"0"}).plannedShippingCharge,"0.00");
});
test("unchanged historical values are preserved on ordinary edits, no date guessed or auto-rewriting",()=>{
 const old=normalizeItem({id:"old",name:"Camera",purchaseDate:"2020-03-05",chosenListingPrice:"10",minimumAcceptPrice:"20",generatedHtmlDescription:"old custom HTML",notes:"Old private"});
 const edited={...old,name:"Camera revised",packageWeightKg:"1,2"};
 assert.deepEqual(validateIntakeDetails(edited,old,"2026-12-28"),[]);
 assert.deepEqual(cleanIntakeDetails(edited,old),{packageWeightKg:"1.200"});
 const after={...edited,...cleanIntakeDetails(edited,old)};
 assert.equal(after.purchaseDate,old.purchaseDate);assert.equal(after.minimumAcceptPrice,old.minimumAcceptPrice);assert.equal(after.generatedHtmlDescription,old.generatedHtmlDescription);
 assert.ok(validateIntakeDetails({...edited,chosenListingPrice:"15"},old,"2026-12-28").length);
});
test("German decimals survive feature splitting in HTML, plain text, and generated title",()=>{
 const item={name:"Fixture camera",language:"de",brand:"Test",keyFeatures:"34 mm f/3,5, 1,25 kg\nISO 100, 200, 400",chosenListingPrice:"20"};
 const draft=generateListingDraft(item,{preferSaved:false});
 for(const content of [draft.description,draft.htmlDescription]){
  assert.match(content,/f\/3,5/);assert.match(content,/1,25 kg/);
  assert.doesNotMatch(content,/f\/3\s+5/);
 }
 assert.match(draft.title,/f\/3,5/);
 const legacy={...item,generatedPlainDescription:"f/3 5",generatedHtmlDescription:"<p>f/3</p><p>5</p>"};
 assert.equal(outputNeedsReview(legacy),true);
});
test("intake and listing studio use the same editors and existing save path",()=>{
 const intake=readFileSync(new URL("../src/components/item-editor/StockIntake.jsx",import.meta.url),"utf8");
 const listing=readFileSync(new URL("../src/components/item-editor/EbayStudio.jsx",import.meta.url),"utf8");
 const app=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
 for(const component of ["PackagePlanFields","ListingPriceFields","ItemSpecificsEditor"]){
  assert.match(intake,new RegExp("<"+component));assert.match(listing,new RegExp("<"+component));
 }
 assert.match(app,/validateIntakeDetails\(form,itemEditorBaseline,localDate\(\)\)/);
 assert.match(app,/cleanIntakeDetails\(form,itemEditorBaseline\)/);
});
