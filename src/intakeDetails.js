import { parcelFitWarnings } from "./dhlParcelPresets.js";
const trim = value => String(value ?? "").trim();
export const packageFields = [
  ["packageWeightKg","Packed weight (kg)",3],
  ["packageLengthCm","Packed length (cm)",2],
  ["packageWidthCm","Packed width (cm)",2],
  ["packageHeightCm","Packed height (cm)",2],
];
export function parseIntakeDecimal(value, places=2, positive=false) {
  const raw=trim(value);
  if (!raw) return {ok:true,value:""};
  const normalized=raw.replace(",",".");
  const valid=new RegExp("^\\d+(?:\\.\\d{1,"+places+"})?$").test(normalized);
  const number=Number(normalized);
  if (!valid || !Number.isSafeInteger(Math.round(number*10**places)) || (positive && number<=0)) return {ok:false,value:raw};
  return {ok:true,value:number.toFixed(places)};
}
export function acquisitionLabel(item) {
  return trim(item.purchaseDate) || (trim(item.purchaseYear) ? trim(item.purchaseYear)+" (year only)" : "");
}
const changed=(form,baseline,keys)=>!baseline || keys.some(k=>JSON.stringify(form[k]??null)!==JSON.stringify(baseline[k]??null));
const cleanSpecifics = values => (Array.isArray(values)?values:[]).map(row=>({name:trim(row?.name),value:trim(row?.value)})).filter(row=>row.name||row.value);
export function validateIntakeDetails(form,baseline=null,today=new Date().toISOString().slice(0,10)) {
  const errors=[];
  if(changed(form,baseline,["ebayCategoryId"])&&trim(form.ebayCategoryId)&&!/^[1-9]\d{0,11}$/.test(trim(form.ebayCategoryId)))errors.push("Verified eBay category ID must be numeric or blank.");
  if(changed(form,baseline,["purchaseYear","purchaseDate"])) {
    const year=trim(form.purchaseYear);
    if(year && (!/^[1-9]\d{3}$/.test(year)||year>today.slice(0,4))) errors.push("Acquisition year must be a four-digit year no later than this year.");
    if(year && trim(form.purchaseDate)) errors.push("Record either an exact acquisition date or a year only, not both.");
  }
  for(const [key,label,places] of packageFields)
    if(changed(form,baseline,[key])&&!parseIntakeDecimal(form[key],places,true).ok) errors.push(label+" must be blank or a positive decimal.");
  if(changed(form,baseline,["plannedShippingService",...packageFields.map(([key])=>key)])) errors.push(...parcelFitWarnings(form));
  if(changed(form,baseline,["plannedShippingCharge"])&&!parseIntakeDecimal(form.plannedShippingCharge).ok) errors.push("Planned buyer postage must be blank or a non-negative EUR amount.");
  if(changed(form,baseline,["chosenListingPrice","minimumAcceptPrice"])) {
    const asking=parseIntakeDecimal(form.chosenListingPrice,2,true), minimum=parseIntakeDecimal(form.minimumAcceptPrice,2,true);
    if(!asking.ok) errors.push("Asking price must be blank or a positive EUR amount.");
    if(!minimum.ok) errors.push("Minimum offer must be blank or a positive EUR amount.");
    if(minimum.ok&&minimum.value!==""&&asking.ok&&(asking.value===""||Number(minimum.value)>Number(asking.value))) errors.push("Minimum offer requires an asking price and cannot exceed it.");
  }
  if(changed(form,baseline,["itemSpecifics"])) {
    const rows=cleanSpecifics(form.itemSpecifics), names=rows.map(row=>row.name.normalize("NFKC").toLowerCase().replace(/\s+/g," "));
    if(rows.some(row=>!row.name||!row.value)) errors.push("Each recorded item specific needs a name and a verified value.");
    if(new Set(names).size!==names.length) errors.push("Item-specific names must be unique.");
  }
  return errors;
}
// Preserve all unedited legacy values, including price strings and existing saved copy.
export function cleanIntakeDetails(form,baseline=null) {
  const result={};
  if(changed(form,baseline,["purchaseYear","purchaseDate"])) result.purchaseYear=trim(form.purchaseYear);
  for(const [key,,places] of packageFields) if(changed(form,baseline,[key])) result[key]=parseIntakeDecimal(form[key],places,true).value;
  for(const key of ["chosenListingPrice","minimumAcceptPrice","plannedShippingCharge"]) if(changed(form,baseline,[key])) result[key]=parseIntakeDecimal(form[key],2,key!=="plannedShippingCharge").value;
  if(changed(form,baseline,["plannedShippingService"])) result.plannedShippingService=trim(form.plannedShippingService);
  if(changed(form,baseline,["itemSpecifics"])) result.itemSpecifics=cleanSpecifics(form.itemSpecifics);
  return result;
}
