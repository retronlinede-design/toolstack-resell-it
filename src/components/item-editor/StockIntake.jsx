import { useState } from "react";
import { Input, Select } from "../shared/FormControls.jsx";
import { classificationOptions, proofTypes, conditionGradeOptions, testedStatusOptions } from "../../resellitSchema.js";
import { intakeDuplicateCandidates, intakeDuplicateToken, parseIntakeMoney, validateStockIntake, localDate } from "../../stockIntake.js";
import { IncludedAccessoriesEditor } from "./IncludedAccessoriesEditor.jsx";
import { AcquisitionYearField, PackagePlanFields, ListingPriceFields, ItemSpecificsEditor } from "./IntakeDetails.jsx";
import { acquisitionLabel } from "../../intakeDetails.js";
import "./StockIntake.css";

const choices = (values) => values.map(v=><option key={v}>{v}</option>);
const Field = ({form,change,field,label,...props})=><Input label={label} value={form[field]??""} onChange={e=>change(field,e.target.value)} {...props}/>;
const Pick = ({form,change,field,label,values})=><Select label={label} value={form[field]??""} onChange={e=>change(field,e.target.value)}><option value="">Unknown / not recorded</option>{choices(values)}</Select>;
const Section=({number,title,sub,children})=><section className="si-panel"><header><span>{number}</span><div><h3>{title}</h3><p>{sub}</p></div></header><div className="si-fields">{children}</div></section>;
export function StockIntake({form,setForm,items,onSave,onClose,onOpenExisting}) {
 const [confirmed,setConfirmed]=useState(""),[attempt,setAttempt]=useState(false),[saving,setSaving]=useState(false);
 const change=(field,value)=>setForm(current=>({...current,[field]:value,...(field==="purchaseDate"&&value?{purchaseYear:""}:{}),...(field==="measurements"?{sizeSpecs:value}:{})}));
 const matches=intakeDuplicateCandidates(form,items), token=intakeDuplicateToken(form,items);
 const errors=validateStockIntake(form,items,confirmed);
 const cost=parseIntakeMoney(form.purchasePrice);
 const proof=form.proofStoredExternally==="Yes";
 const personal=form.stockWorkflow?.stock==="personal";
 const fields={form,change};
 function submit(openListing){
   setAttempt(true);
   if(errors.length||saving) return;
   setSaving(true);
   if(!onSave({confirmedToken:confirmed,openListing})) setSaving(false);
 }
 return <div className="stock-intake" role="dialog" aria-modal="true" aria-label="Stock Intake">
   <div className="si-hero"><div><p>STOCK CONTROL / INTAKE</p><h2>Bring something into stock</h2><small>One physical item, one record. Enter only what you know; finish the listing separately.</small></div><button type="button" className="si-secondary" onClick={onClose}>Close</button></div>
   <div className="si-stripe"/>
   <div className="si-layout">
     <div className="si-main">
       <Section number="01" title="Identify the item" sub="Use a short brand and model name. Record only verified product facts.">
         <Field {...fields} field="name" label="Item name *" className="si-full" placeholder="e.g. Sony Walkman WM-EX" autoFocus/>
         <Field {...fields} field="brand" label="Brand"/><Field {...fields} field="model" label="Model / reference"/>
         <Field {...fields} field="category" label="Category"/><Field {...fields} field="researchSerial" label="Serial number (optional)"/>
         <Field {...fields} field="colour" label="Colour"/><Field {...fields} field="measurements" label="Item measurements / size (not parcel)"/>
         <Field {...fields} field="researchReference" label="Manufacturer reference"/><Field {...fields} field="researchEAN" label="EAN / GTIN (if known)"/>
         <Field {...fields} field="researchYear" label="Model / manufacture year (if known)"/>
         <div className="si-full"><ItemSpecificsEditor form={form} change={change}/></div>
         <div className="si-full"><IncludedAccessoriesEditor value={form.includedAccessories} onChange={v=>change("includedAccessories",v)}/></div>
       </Section>
       <Section number="02" title="Condition & testing" sub="Describe actual condition, functional tests and limitations honestly.">
         <Pick {...fields} field="conditionGrade" label="Condition grade" values={conditionGradeOptions}/>
         <Pick {...fields} field="testedStatus" label="Tested status" values={testedStatusOptions}/>
         <Field {...fields} field="conditionNotes" label="Condition and test details" className="si-full"/>
         <Field {...fields} field="defectsNotes" label="Defects and wear" className="si-full"/>
       </Section>
       <Section number="03" title="Acquisition & cost" sub="Leave missing historical information blank; €0 means actually free.">
         <Field {...fields} field="purchaseDate" label="Acquisition date" type="date" max={localDate()}/>
         <AcquisitionYearField form={form} change={change}/>
         <Field {...fields} field="purchasePrice" label="Purchase cost (€)" inputMode="decimal" placeholder="Unknown, 0, or 12,50"/>
         <Pick {...fields} field="sourceType" label="Source type" values={["Flea market","Second-hand shop","Private seller","Online marketplace","Gift / inherited","Other"]}/>
         <Field {...fields} field="sourceName" label="Source / seller"/>
         <Field {...fields} field="sourceLocation" label="Acquisition location"/>
         <Pick {...fields} field="paymentMethod" label="Payment method" values={["Cash","Card","PayPal","Bank transfer","Other"]}/>
         <Field {...fields} field="notes" label="Acquisition notes (private)" className="si-full"/>
       </Section>
       <Section number="04" title="Stock & classification" sub="Separate possession, intended use and listing status.">
         <Select label="Physical stock" value={form.stockWorkflow?.stock??"unknown"} onChange={e=>change("stockWorkflow",{...form.stockWorkflow,stock:e.target.value})}><option value="unknown">Not yet verified</option><option value="available">In stock — confirmed</option><option value="personal">Personal collection — not for sale</option></Select>
         <Field {...fields} field="stockLocation" label="Storage location" placeholder="e.g. Shelf B / Box 3"/>
         <Select label="Operational classification" value={form.classification} onChange={e=>{const value=e.target.value;setForm(current=>({...current,classification:value,sellerClassification:value==="Business Stock / Resale Inventory"||value==="Legacy Stock / Previous Business"?"pre_registration":"private"}));}}>{choices(classificationOptions)}</Select>
         <div className="si-note">Quantity: <b>1 physical item</b>. Use a separate record for another unit. Classification is a reviewable operational label, not a tax determination.</div>
       </Section>
       <Section number="05" title="Records & proof" sub="No photo uploads required. Reference the actual original.">
         <Select label="Proof status" value={proof?"reference":form.receiptType==="Eigenbeleg needed"?"self":"missing"} onChange={e=>{const v=e.target.value;setForm(current=>({...current,hasReceipt:v==="reference"?"Yes":"No",proofStoredExternally:v==="reference"?"Yes":"No",receiptType:v==="reference"?"Shop receipt":v==="self"?"Eigenbeleg needed":"",proofType:v==="reference"?"Shop receipt":v==="self"?"Eigenbeleg":"",proofFileName:"",proofFolderLocation:""}));}}><option value="missing">Unknown / no proof recorded</option><option value="reference">Original proof available — reference</option><option value="self">No receipt — self-record may be needed</option></Select>
         {proof&&<><Select label="Proof type" value={form.proofType} onChange={e=>change("proofType",e.target.value)}>{choices(proofTypes)}</Select><Field {...fields} field="proofFileName" label="Proof file / reference"/><Field {...fields} field="proofFolderLocation" label="Storage folder / physical location"/></>}
         {form.receiptType==="Eigenbeleg needed"&&<Field {...fields} field="noReceiptReason" label="Reason no receipt" className="si-full"/>}
       </Section>
       {!personal&&<Section number="06" title="Listing & parcel plan" sub="Private selling plan; not an actual sale, postage payment or published listing. Unknown values stay blank.">
         <ListingPriceFields form={form} change={change}/><Field {...fields} field="ebayCategoryId" label="Verified eBay category ID (optional)" inputMode="numeric"/>
         <PackagePlanFields form={form} change={change}/>
         <Field {...fields} field="shippingNotes" label="Buyer-facing shipping notes (optional)" className="si-full"/>
       </Section>}
     </div>
     <aside className="si-summary">
       <p>INTAKE REVIEW</p><h3>{form.name.trim()||"New stock item"}</h3>
       <dl><div><dt>Recorded quantity</dt><dd>1 unit</dd></div><div><dt>Acquisition date</dt><dd>{acquisitionLabel(form)||"Unknown"}</dd></div><div><dt>Cost</dt><dd>{!cost.ok?"Invalid amount":cost.value===""?"Unknown":Number(cost.value).toLocaleString("de-DE",{style:"currency",currency:"EUR"})}</dd></div><div><dt>Physical stock</dt><dd>{personal?"Collection":form.stockWorkflow?.stock==="available"?"Confirmed":"Unverified"}</dd></div><div><dt>Storage</dt><dd>{form.stockLocation||"Not recorded"}</dd></div>{!personal&&<><div><dt>Asking / minimum</dt><dd>{form.chosenListingPrice||"Unknown"} / {form.minimumAcceptPrice||"Unknown"}</dd></div><div><dt>Packed weight</dt><dd>{form.packageWeightKg?form.packageWeightKg+" kg":"Not measured"}</dd></div><div><dt>Parcel dimensions (cm)</dt><dd>{[form.packageLengthCm,form.packageWidthCm,form.packageHeightCm].map(v=>v||"?").join(" × ")}</dd></div><div><dt>Planned shipping</dt><dd>{form.plannedShippingService||"Unknown"}{form.plannedShippingCharge!==""&&form.plannedShippingCharge!=null?" · €"+form.plannedShippingCharge:""}</dd></div></>}<div><dt>Next step</dt><dd>{personal?"Keep in collection":"Save or prepare eBay listing"}</dd></div></dl>
       {matches.length>0&&<div className="si-warning"><strong>Possible duplicate · {matches.length}</strong><p>These are matching records, not proof of duplicates. Check before adding another unit.</p>{matches.slice(0,5).map(item=><button type="button" key={item.id} className="si-match" onClick={()=>onOpenExisting(item)}>{item.name} · {item.status||"Unknown"} · {acquisitionLabel(item)||"Date unknown"}</button>)}<label><input type="checkbox" checked={confirmed===token} onChange={e=>setConfirmed(e.target.checked?token:"")}/>I confirm this is a different physical item.</label></div>}
       {attempt&&errors.length>0&&<div className="si-error" role="alert"><strong>Before saving</strong><ul>{errors.map(error=><li key={error}>{error}</li>)}</ul></div>}
       <div className="si-buttons"><button type="button" className="si-primary" disabled={saving} onClick={()=>submit(false)}>Save Stock</button>{!personal&&<button type="button" className="si-secondary" disabled={saving} onClick={()=>submit(true)}>Save &amp; Open Listing Studio →</button>}</div>
       <small>Nothing is published to eBay. Unknown acquisition values remain unknown.</small>
     </aside>
   </div>
 </div>;
}
