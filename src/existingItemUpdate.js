import { normalizeItem, conditionGradeOptions, testedStatusOptions } from "./resellitSchema.js";
import { validateIntakeDetails, cleanIntakeDetails } from "./intakeDetails.js";
import { readWorkflow } from "./stockWorkflow.js";
import { listingContainsPrivateNotes, conditionNeedsReview, outputNeedsReview } from "./ebayListingTemplate.js";

export const UPDATE_FIELDS = Object.freeze({
  name:"Stock name", brand:"Brand", model:"Model", category:"Stock category", colour:"Colour",
  measurements:"Measurements", researchReference:"Model reference", researchEAN:"EAN",
  researchSerial:"Serial number", researchYear:"Model year", itemSpecifics:"Item specifics",
  conditionGrade:"Condition grade", testedStatus:"Testing status", conditionNotes:"Condition notes",
  defectsNotes:"Defects", ebayTitle:"eBay title", productDescriptionText:"Product details",
  keyFeatures:"Key features", buyerNotes:"Buyer notes", shippingNotes:"Shipping notes",
  ebayCategoryId:"eBay category ID", chosenListingPrice:"Planned asking price (EUR)",
  minimumAcceptPrice:"Minimum offer (EUR)", packageWeightKg:"Packed weight (kg)",
  packageLengthCm:"Packed length (cm)", packageWidthCm:"Packed width (cm)",
  packageHeightCm:"Packed height (cm)", plannedShippingService:"Planned shipping service",
  plannedShippingCharge:"Planned buyer postage (EUR)"
});
const derived = {listingTitle:"Synced title alias",sizeSpecs:"Synced measurements alias",researchBrand:"Research brand fallback",researchModel:"Research model fallback",suggestedListingPrice:"Suggested price fallback"};
const plain = v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
const equal = (a,b)=>JSON.stringify(a)===JSON.stringify(b);
const current = (item,key)=>item[key]??(key==="itemSpecifics"?[]:"");
const unsafe = /<\s*\/?\s*(script|iframe|form|object|embed)\b|\bon\w+\s*=|javascript\s*:/i;
const unknown = /^(unknown|n\/a|not provided|not known|unbekannt)$/i;
export const eligibleForUpdate = item => {
  const v=readWorkflow(item).values;
  return !!item?.id && ["Draft","Listed"].includes(item.status)
    && ["unknown","none"].includes(v.order) && !item.saleDate && !item.salePrice && !item.finalSalePrice
    && ["unknown","not_required"].includes(v.fulfilment) && ["unknown","unpaid"].includes(v.payment)
    && !["out","reserved"].includes(v.stock);
};
// Version token is a local change detector, not an authorization or security signature.
// It covers the whole normalized record without exporting internal notes or receipts.
export function itemUpdateRevision(item) {
  const text=JSON.stringify(normalizeItem(item));
  let a=2166136261,b=0x9e3779b9;
  for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=Math.imul(b^text.charCodeAt(i),2246822519);}
  return `v1:${text.length}:${a>>>0}:${b>>>0}`;
}
export function itemUpdateContext(item) {
  const n=normalizeItem(item);
  return {format:"resellit_existing_item_update",version:1,itemId:n.id,revision:itemUpdateRevision(n),
    changes:{},currentValues:Object.fromEntries(Object.keys(UPDATE_FIELDS).map(k=>[k,current(n,k)]))};
}
export function reviewExistingItemUpdate(raw,items,selectedId) {
  const fail=(...errors)=>({ok:false,errors,changes:[]});
  let pkg;
  try {if(typeof raw!=="string"||raw.length>200000)throw Error();pkg=JSON.parse(raw);}
  catch{return fail("Paste valid update JSON (maximum 200 KB).");}
  if(!plain(pkg)||pkg.format!=="resellit_existing_item_update"||pkg.version!==1) return fail("Expected resellit_existing_item_update version 1.");
  if(Object.keys(pkg).some(k=>!["format","version","itemId","revision","changes","currentValues"].includes(k)))return fail("Unknown or protected package field.");
  if(pkg.itemId!==selectedId)return fail("Package targets a different item. Select the exact stock record.");
  const matches=items.filter(i=>i.id===selectedId);
  if(matches.length!==1||!eligibleForUpdate(matches[0]))return fail("Item is missing, ambiguous or no longer eligible for listing corrections.");
  const before=normalizeItem(matches[0]);
  if(pkg.revision!==itemUpdateRevision(before))return fail("This package is stale. Copy fresh item context and prepare the changes again.");
  if(pkg.currentValues!==undefined&&(!plain(pkg.currentValues)||!equal(pkg.currentValues,itemUpdateContext(before).currentValues)))return fail("Current values differ from the exported context. Do not edit them.");
  if(!plain(pkg.changes)||!Object.keys(pkg.changes).length)return fail("Include only confirmed fields to change.");
  const patch={},errors=[];
  for(const [key,value] of Object.entries(pkg.changes)){
    if(!Object.hasOwn(UPDATE_FIELDS,key)){errors.push("Protected or unknown field: "+key);continue;}
    if(key==="itemSpecifics"){
      if(!Array.isArray(value)||value.length>60||value.some(row=>!plain(row)||Object.keys(row).length!==2||typeof row.name!=="string"||typeof row.value!=="string"||!row.name.trim()||!row.value.trim()||unknown.test(row.name.trim())||unknown.test(row.value.trim())||unsafe.test(row.name)||unsafe.test(row.value)||row.name.length>200||row.value.length>2000)){errors.push("Item specifics must be confirmed name/value text pairs (up to 60).");continue;}
      patch[key]=value.map(row=>({name:row.name.trim(),value:row.value.trim()}));continue;
    }
    if(typeof value!=="string"||value.length>16000||unsafe.test(value)||unknown.test(value.trim())){errors.push("Invalid value for "+UPDATE_FIELDS[key]+". Omit unknown fields.");continue;}
    const v=value.trim();
    if(key==="conditionGrade"&&v&&!conditionGradeOptions.includes(v))errors.push("Invalid condition grade.");
    if(key==="testedStatus"&&!testedStatusOptions.includes(v))errors.push("Invalid testing status.");
    if(key==="name"&&!v)errors.push("Stock name cannot be empty.");
    if(key==="ebayTitle"&&Array.from(v).length>80)errors.push("eBay title exceeds 80 characters.");
    patch[key]=v;
  }
  if(errors.length)return fail(...errors);
  const proposed={...before,...patch};
  if(Object.hasOwn(patch,"measurements"))proposed.sizeSpecs=patch.measurements;
  if(Object.hasOwn(patch,"ebayTitle"))proposed.listingTitle=patch.ebayTitle;
  errors.push(...validateIntakeDetails(proposed,before));
  if(errors.length)return fail(...errors);
  const after=normalizeItem({...proposed,...cleanIntakeDetails(proposed,before)});
  const changes=[];
  for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
    if(equal(before[key],after[key]))continue;
    if(!Object.hasOwn(patch,key)&&!Object.hasOwn(derived,key))return fail("Unexpected change to protected field: "+key);
    changes.push({key,label:UPDATE_FIELDS[key]||derived[key],before:before[key]??"",after:after[key]??"",derived:!Object.hasOwn(patch,key)});
  }
  if(!changes.length)return fail("No changes to save.");
  if(listingContainsPrivateNotes(after))return fail("Buyer-facing wording contains internal purchase or proof notes. Correct existing copy in Listing Studio first.");
  return {ok:true,errors:[],changes,item:after,revision:pkg.revision,
    requiresListingReview:conditionNeedsReview(after)||outputNeedsReview(after),name:before.name};
}
