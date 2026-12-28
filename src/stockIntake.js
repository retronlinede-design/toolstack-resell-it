import { emptyItem, DEFAULT_CLASSIFICATION, classificationOptions, proofTypes } from "./resellitSchema.js";
import { blankWorkflow } from "./stockWorkflow.js";
import { validateIntakeDetails, cleanIntakeDetails } from "./intakeDetails.js";

const trim = value => String(value ?? "").trim();
const fold = value => trim(value).normalize("NFKC").toLowerCase().replace(/\s+/g," ");
export function parseIntakeMoney(value) {
  const raw = trim(value);
  if (!raw) return {ok:true,value:""};
  // No ambiguous thousands separators or negative/approximate costs.
  const text = raw.replace(",",".");
  if (!/^\d+(?:\.\d{1,2})?$/.test(text) || !Number.isSafeInteger(Math.round(Number(text)*100))) return {ok:false,value:raw};
  return {ok:true,value:Number(text).toFixed(2)};
}
export function localDate(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}-${String(now.getDate()).padStart(2,"0")}`;
}
export function validIntakeDate(value, today=localDate()) {
  if (!trim(value)) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value>today) return false;
  const d = new Date(value+"T00:00:00Z");
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===value;
}
export function newStockIntake(prefill={}) {
  return {...emptyItem,...prefill, id:undefined, status:"Draft", purchaseDate:"", purchaseYear:"", purchasePrice:"",
    sourceType:"", sourceName:"", sourceLocation:"", paymentMethod:"", notes:"",
    classification:DEFAULT_CLASSIFICATION, sellerClassification:"private",
    hasReceipt:"No", receiptType:"", proofType:"", proofDate:"", proofAmount:"",
    proofStoredExternally:"No", proofFileName:"", proofFolderLocation:"", proofNotes:"",
    proofImageName:"",proofImageDataUrl:"",noReceiptReason:"",
    stockLocation:"",stockIntakeVersion:1,stockWorkflow:{...blankWorkflow(),listing:"unlisted"}};
}
export function intakeDuplicateCandidates(form, items) {
  const name=fold(form.name),brand=fold(form.brand),model=fold(form.model),serial=fold(form.researchSerial);
  return items.filter(item=>item.id!==form.id && (
    (name && fold(item.name)===name) ||
    (brand && model && fold(item.brand)===brand && fold(item.model)===model) ||
    (serial && fold(item.researchSerial)===serial)
  ));
}
export function intakeDuplicateToken(form,items) {
  return JSON.stringify([fold(form.name),fold(form.brand),fold(form.model),fold(form.researchSerial),intakeDuplicateCandidates(form,items).map(i=>i.id).sort()]);
}
export function validateStockIntake(form, items=[], confirmedToken="", today=localDate()) {
  const errors=validateIntakeDetails(form,null,today);
  if (!trim(form.name)) errors.push("Enter an item name.");
  if (!parseIntakeMoney(form.purchasePrice).ok) errors.push("Purchase cost must be blank or a non-negative EUR amount, e.g. 12,50.");
  if (!validIntakeDate(form.purchaseDate,today)) errors.push("Enter a real acquisition date no later than today, or leave it unknown.");
  if (!classificationOptions.includes(form.classification)) errors.push("Choose an operational classification or Review later.");
  if (!["unknown","available","personal"].includes(form.stockWorkflow?.stock)) errors.push("Select a physical stock state.");
  if (form.proofStoredExternally==="Yes" || form.hasReceipt==="Yes") {
    if (!trim(form.proofFileName) && !trim(form.proofFolderLocation)) errors.push("Record where the receipt or proof can be found.");
    if (!proofTypes.includes(form.proofType)) errors.push("Choose a proof type.");
  }
  if (intakeDuplicateCandidates(form,items).length && confirmedToken!==intakeDuplicateToken(form,items)) errors.push("Review the matching records and confirm this is a separate physical item.");
  return errors;
}
export function prepareStockIntake(form,{items=[],confirmedToken="",id,openListing=false,now=new Date()}={}) {
  const errors=validateStockIntake(form,items,confirmedToken,localDate(now));
  if (errors.length) return {errors,item:null};
  const personal=form.stockWorkflow.stock==="personal";
  const item={...form,...cleanIntakeDetails(form),id,name:trim(form.name),brand:trim(form.brand),model:trim(form.model),researchSerial:trim(form.researchSerial),
    purchaseDate:trim(form.purchaseDate),purchasePrice:parseIntakeMoney(form.purchasePrice).value,stockLocation:trim(form.stockLocation),
    sourceName:trim(form.sourceName),sourceLocation:trim(form.sourceLocation),proofFileName:trim(form.proofFileName),proofFolderLocation:trim(form.proofFolderLocation),
    status:personal?"personal_collection":"Draft",
    stockWorkflow:{...blankWorkflow(),stock:form.stockWorkflow.stock,listing:personal?"unknown":openListing?"draft":"unlisted"},
    intakeRecordedAt:now.toISOString(),stockIntakeVersion:1};
  return {errors:[],item};
}

