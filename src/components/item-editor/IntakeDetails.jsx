import { Input, Select } from "../shared/FormControls.jsx";
import { packageFields } from "../../intakeDetails.js";
import { DHL_PRESETS, dhlPreset, parcelFitWarnings } from "../../dhlParcelPresets.js";

const field=(form,change,key,label,props={})=><Input key={key} label={label} value={form[key]??""} onChange={e=>change(key,e.target.value)} {...props}/>;
export function AcquisitionYearField({form,change}) {
  return field(form,change,"purchaseYear","Acquisition year (if exact date unknown)",{inputMode:"numeric",maxLength:4,placeholder:"e.g. 2022",disabled:!!form.purchaseDate});
}
export function PackagePlanFields({form,change}) {
  const preset=dhlPreset(form.plannedShippingService);
  const warnings=parcelFitWarnings(form);
  return <>
    <Select label="Parcel preset" value={preset?.service||""} onChange={e=>change("plannedShippingService",e.target.value)}>
      <option value="">Custom / not selected</option>
      {DHL_PRESETS.map(p=><option key={p.service} value={p.service}>{p.service}</option>)}
    </Select>
    {!preset&&field(form,change,"plannedShippingService","Planned shipping service",{placeholder:"e.g. DHL Paket or collection"})}
    {preset&&<div className="rounded-xl border border-stone-200 bg-stone-50 p-2 text-xs">
      <strong>Up to {preset.maxKg} kg · {preset.maxCm.join(" × ")} cm</strong>
      {preset.girthCm&&<p>Maximum girth {preset.girthCm} cm.</p>}
      <p>eBay label reference €{preset.referencePrice.toFixed(2)} (29 Dec 2026). Check current rate when buying.</p>
      <p>Measure the packed parcel separately; buyer postage stays independent.</p>
    </div>}
    {packageFields.map(([key,label])=>field(form,change,key,label,{inputMode:"decimal",placeholder:"Not measured"}))}
    {warnings.length>0&&<div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-2 text-xs text-amber-950">{warnings.join(" ")}</div>}
    {field(form,change,"plannedShippingCharge","Planned buyer postage (EUR)",{inputMode:"decimal",placeholder:"Unknown, 0, or 5,00"})}
  </>;
}
export function ListingPriceFields({form,change}) {
  return <>
    {field(form,change,"chosenListingPrice","Asking price (EUR)",{inputMode:"decimal",placeholder:"Not decided"})}
    {field(form,change,"minimumAcceptPrice","Minimum offer (EUR, private)",{inputMode:"decimal",placeholder:"Not decided"})}
  </>;
}
export function ItemSpecificsEditor({form,change}) {
  const rows=Array.isArray(form.itemSpecifics)?form.itemSpecifics:[];
  const update=(index,key,value)=>change("itemSpecifics",rows.map((row,i)=>i===index?{...row,[key]:value}:row));
  return <section className="rounded-2xl border border-stone-200 bg-stone-50/70 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h4 className="text-sm font-semibold">Additional item specifics</h4><p className="text-xs text-stone-500">Verified category-specific details, for example Material, Anschluss or Uhrwerk. Use identity fields above for brand, model and colour. These values are retained for eBay preparation, not automatically published.</p></div>
      <button type="button" className="rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold" onClick={()=>change("itemSpecifics",[...rows,{name:"",value:""}])}>+ Add specific</button></div>
    {rows.length===0&&<p className="mt-2 text-xs text-stone-500">No additional specifics recorded.</p>}
    <div className="mt-3 space-y-2">{rows.map((row,i)=><div key={i} className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end">
      <Input label={"Specific name "+(i+1)} value={row.name??""} onChange={e=>update(i,"name",e.target.value)} placeholder="Material"/>
      <Input label={"Specific value "+(i+1)} value={row.value??""} onChange={e=>update(i,"value",e.target.value)} placeholder="Edelstahl"/>
      <button type="button" className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-700" aria-label={"Remove specific "+(i+1)} onClick={()=>change("itemSpecifics",rows.filter((_,j)=>j!==i))}>Remove</button>
    </div>)}</div>
  </section>;
}
