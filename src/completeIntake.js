import { newStockIntake, validateStockIntake } from "./stockIntake.js";
import { classificationOptions, conditionGradeOptions, testedStatusOptions, proofTypes, DEFAULT_CLASSIFICATION } from "./resellitSchema.js";
import { INCLUDED_ACCESSORY_TYPE_VALUES, materializeImportedAccessories } from "./includedAccessories.js";
import { generateListingDraft, listingContainsPrivateNotes } from "./ebayListingTemplate.js";

const text = v => typeof v==="string"?v.trim():"";
const simple=(...keys)=>Object.fromEntries(keys.map(k=>[k,"text"]));
export const COMPLETE_INTAKE_GROUPS={
 identity:{...simple("name","brand","model","category","colour","measurements","researchReference","researchEAN","researchSerial","researchYear"),itemSpecifics:"specifics"},
 condition:{conditionGrade:conditionGradeOptions,testedStatus:testedStatusOptions,...simple("conditionNotes","defectsNotes"),includedAccessories:"accessories"},
 acquisition:{...simple("purchaseDate","purchaseYear","sourceName","sourceLocation","notes"),purchasePrice:"decimal",sourceType:["Flea market","Second-hand shop","Private seller","Online marketplace","Gift / inherited","Other"],paymentMethod:["Cash","Card","PayPal","Bank transfer","Other"]},
 stock:{physicalStock:["unknown","available","personal"],classification:classificationOptions,...simple("stockLocation")},
 proof:{proofStatus:["unknown","reference","self"],proofType:proofTypes,...simple("proofFileName","proofFolderLocation","noReceiptReason","proofNotes")},
 listing:{...simple("ebayTitle","productDescriptionText","keyFeatures","buyerNotes","shippingNotes","ebayCategoryId"),chosenListingPrice:"decimal",minimumAcceptPrice:"decimal"},
 parcel:{packageWeightKg:"decimal",packageLengthCm:"decimal",packageWidthCm:"decimal",packageHeightCm:"decimal",plannedShippingService:"text",plannedShippingCharge:"decimal"}
};
export const completeIntakeTemplate=()=>({format:"resellit_complete_intake",version:1,...Object.fromEntries(Object.entries(COMPLETE_INTAKE_GROUPS).map(([group,fields])=>[group,Object.fromEntries(Object.keys(fields).map(field=>[field,null]))]))});
const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const placeholder=v=>/^(unknown|n\/a|not provided|not known|unbekannt)$/i.test(text(v));
const scalar=v=>v==null?"":String(v).trim();
const publicKeys=new Set(["ebayTitle","productDescriptionText","keyFeatures","buyerNotes","shippingNotes","conditionNotes","defectsNotes"]);
export function validateCompleteIntake(source) {
 const errors=[], unknown=[], groups=[];
 if(!plain(source)||source.format!=="resellit_complete_intake"||source.version!==1) return {ok:false,errors:["Expected resellit_complete_intake version 1."],form:null,groups,unknown};
 for(const k of Object.keys(source))if(!["format","version",...Object.keys(COMPLETE_INTAKE_GROUPS)].includes(k)) errors.push("Unknown or protected section: "+k);
 const values={};
 for(const [section,fields] of Object.entries(COMPLETE_INTAKE_GROUPS)){
   const raw=source[section]??{};
   if(!plain(raw)){errors.push(section+" must be an object.");continue;}
   for(const k of Object.keys(raw))if(!Object.hasOwn(fields,k))errors.push("Unknown or protected field: "+section+"."+k);
   const entries=[];
   for(const [key,type] of Object.entries(fields)){
     const value=raw[key];
     if(value==null){unknown.push(section+"."+key);entries.push({key,value:null});continue;}
     if(type==="specifics"||type==="accessories"){
       if(!Array.isArray(value)||value.length>60){errors.push(key+" must be an array of at most 60 entries.");continue;}
       const names=new Set();
       for(const entry of value){
         const allowed=type==="specifics"?["name","value"]:["name","type","titlePriority","notes"];
         if(!plain(entry)||Object.keys(entry).some(k=>!allowed.includes(k))||!text(entry.name)||placeholder(entry.name)){errors.push("Invalid "+key+" entry.");continue;}
         const normalized=text(entry.name).toLowerCase().normalize("NFKC");
         if(names.has(normalized))errors.push("Duplicate "+key+" name: "+entry.name);
         names.add(normalized);
         if(type==="specifics"&&(!text(entry.value)||placeholder(entry.value)))errors.push("Item-specific values must be confirmed text.");
         if(type==="accessories"&&(!INCLUDED_ACCESSORY_TYPE_VALUES.includes(entry.type)||typeof entry.titlePriority!=="boolean"||(entry.notes!=null&&typeof entry.notes!=="string")))errors.push("Accessory needs confirmed name, valid type, titlePriority, and optional notes.");
       }
       values[key]=structuredClone(value);entries.push({key,value});continue;
     }
     if(Array.isArray(type)?!type.includes(value):type==="decimal"?!(typeof value==="string"||typeof value==="number")||!text(String(value)):/^$/.test(text(value))||placeholder(value)||typeof value!=="string"){
       errors.push("Invalid "+section+"."+key+"; use null for unknown.");continue;
     }
     if(typeof value==="string"&&value.length>16000){errors.push(key+" is too long.");continue;}
     if(publicKeys.has(key)&&/<\s*\/?\s*(script|iframe|form|object|embed)\b|\bon\w+\s*=|javascript\s*:/i.test(String(value)))errors.push("Unsafe active content in "+key+".");
     values[key]=scalar(value);entries.push({key,value});
   }
   groups.push({section,entries});
 }
 if(errors.length)return {ok:false,errors,form:null,groups,unknown};
 const {physicalStock,proofStatus,...direct}=values;
 const form={...newStockIntake(),...direct};
 form.stockWorkflow={...form.stockWorkflow,stock:physicalStock||"unknown"};
 form.classification=values.classification||DEFAULT_CLASSIFICATION;
 form.sellerClassification=["Business Stock / Resale Inventory","Legacy Stock / Previous Business"].includes(form.classification)?"pre_registration":"private";
 form.sizeSpecs=form.measurements||"";
 form.includedAccessories=materializeImportedAccessories(values.includedAccessories||[]);
 form.hasReceipt=proofStatus==="reference"&&["Shop receipt","Invoice"].includes(values.proofType)?"Yes":"No";
 form.proofStoredExternally=proofStatus==="reference"?"Yes":"No";
 form.receiptType=proofStatus==="reference"?values.proofType||"":proofStatus==="self"?"Eigenbeleg needed":"";
 form.proofType=proofStatus==="reference"?values.proofType||"":proofStatus==="self"?"Eigenbeleg":"";
 if(proofStatus!=="reference"&&(values.proofFileName||values.proofFolderLocation||values.proofType==="Shop receipt"||values.proofType==="Invoice"))errors.push("A proof reference requires proofStatus reference.");
 if(proofStatus==="reference"&&values.noReceiptReason)errors.push("Receipt reference conflicts with no-receipt reason.");
 if(form.ebayCategoryId&&!/^[1-9]\d{0,11}$/.test(form.ebayCategoryId))errors.push("eBay category ID must be verified numeric text or null.");
 if(form.ebayTitle&&Array.from(form.ebayTitle).length>80)errors.push("eBay title exceeds 80 characters.");
 errors.push(...validateStockIntake(form));
 if(listingContainsPrivateNotes(form))errors.push("Buyer-facing wording contains internal acquisition or proof notes.");
 return {ok:errors.length===0,errors,form:errors.length?null:form,groups,unknown,preview:errors.length?null:generateListingDraft(form,{preferSaved:false})};
}
export function parseCompleteIntake(input){
 try{if(typeof input!=="string"||input.length>200000)throw Error();return validateCompleteIntake(JSON.parse(input));}
 catch{return {ok:false,errors:["Paste a valid complete-intake JSON object (max 200 KB)."],form:null,groups:[],unknown:[]};}
}
