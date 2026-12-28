import test from "node:test";
import assert from "node:assert/strict";
import {completeIntakeTemplate,validateCompleteIntake,parseCompleteIntake} from "../src/completeIntake.js";
import {prepareStockIntake} from "../src/stockIntake.js";
import {normalizeItem} from "../src/resellitSchema.js";
import {buildEbayDraftCsv} from "../src/ebayDraftExport.js";
const fixture=()=>({...completeIntakeTemplate(),identity:{name:"Test Radio",brand:"Test",model:"R1",itemSpecifics:[{name:"Material",value:"Metall"}]},condition:{conditionGrade:"Gut",testedStatus:"Partially tested",conditionNotes:"Eingeschaltet, kein Langzeittest.",defectsNotes:"Gebrauchsspuren.",includedAccessories:[{name:"Tragegurt",type:"strap",titlePriority:false,notes:null}]},acquisition:{purchaseYear:"2022",purchasePrice:"5,00",sourceType:"Flea market",paymentMethod:"Cash",notes:"Private purchase note."},stock:{physicalStock:"available",classification:"Private Sale / Personal Collection"},proof:{proofStatus:"self",noReceiptReason:"No original receipt held."},listing:{ebayTitle:"Test Radio R1",productDescriptionText:"Tragbares Radio.",chosenListingPrice:"20",minimumAcceptPrice:"15",ebayCategoryId:"31387"},parcel:{packageWeightKg:"2",packageLengthCm:"30",packageWidthCm:"25",packageHeightCm:"15",plannedShippingCharge:"5"}});
test("approved complete package stages all factual fields and preserves unknowns until existing stock save",()=>{
 const src=fixture(),before=JSON.stringify(src);const r=validateCompleteIntake(src); assert.equal(r.ok,true,r.errors.join(";"));assert.equal(JSON.stringify(src),before);
 assert.equal(r.form.purchaseDate,"");assert.equal(r.form.purchaseYear,"2022");assert.equal(r.form.purchasePrice,"5,00");assert.equal(r.form.stockWorkflow.stock,"available");assert.equal(r.form.receiptType,"Eigenbeleg needed");assert.equal(r.form.packageWeightKg,"2");
 const posted=prepareStockIntake(r.form,{id:"fictional-1",openListing:true}); assert.deepEqual(posted.errors,[]);
 const item=normalizeItem(posted.item);assert.equal(item.purchasePrice,"5.00");assert.equal(item.ebayCategoryId,"31387");assert.equal(item.minimumAcceptPrice,"15.00");assert.equal(item.itemSpecifics[0].value,"Metall");
 const csv=buildEbayDraftCsv([{item,category:item.ebayCategoryId,confirmed:true}]);assert.match(csv,/Draft;RES-fictional-1;31387/);assert.doesNotMatch(csv,/Private purchase note|No original receipt held/);
});
test("unknowns default only to review, not dates, cash cost or physical possession",()=>{
 const doc=completeIntakeTemplate();doc.identity.name="Unknown test"; const r=validateCompleteIntake(doc);assert.equal(r.ok,true,r.errors.join(";"));assert.equal(r.form.purchaseDate,"");assert.equal(r.form.purchasePrice,"");assert.equal(r.form.stockWorkflow.stock,"unknown");assert.equal(r.form.classification,"Unsure / Review Later");
});
test("refuses unknown, protected, and forged market or financial fields",()=>{
 for(const patch of [{id:"existing"},{status:"Listed"},{stock:{salePrice:40}},{listing:{generatedHtmlDescription:"<p>forged</p>"}},{acquisition:{purchaseDate:"2022-01-01",purchaseYear:"2022"}},{parcel:{packageWeightKg:-1}},{proof:{proofStatus:"reference",proofType:"Invoice"}},{listing:{chosenListingPrice:"10",minimumAcceptPrice:"20"}},{listing:{ebayCategoryId:"bad"}},{identity:{name:"x",itemSpecifics:[{name:"x",value:"y",privateField:"x"}]}}])assert.equal(validateCompleteIntake({...fixture(),...patch}).ok,false);
 assert.equal(parseCompleteIntake("broken").ok,false);
});
test("private notes and active HTML cannot enter buyer copy",()=>{
 const doc=fixture(); doc.listing.buyerNotes=doc.acquisition.notes; assert.equal(validateCompleteIntake(doc).ok,false);
 const d=fixture();d.listing.productDescriptionText="<script>alert(1)</script>";assert.equal(validateCompleteIntake(d).ok,false);
});
test("same physical item requires duplicate review using current stock",()=>{
 const r=validateCompleteIntake(fixture()); assert.ok(prepareStockIntake(r.form,{items:[{id:"old",name:r.form.name,brand:r.form.brand,model:r.form.model}],id:"new"}).errors.some(e=>e.includes("matching")));
});

