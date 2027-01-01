// DHL parcel planning presets. Limits are not measurements; label prices are historical observations.
export const DHL_PRESETS = [
 {service:'DHL Paket bis 2 kg',maxKg:2,maxCm:[60,30,15],girthCm:null,referencePrice:6.19,observedOn:'2026-12-29'},
 {service:'DHL Paket bis 5 kg',maxKg:5,maxCm:[120,60,60],girthCm:300,referencePrice:7.69,observedOn:'2026-12-29'}
];
export const dhlPreset=service=>DHL_PRESETS.find(p=>p.service===service)||null;
export function parcelFitWarnings(item) {
 const p=dhlPreset(item.plannedShippingService);if(!p)return [];
 const warnings=[];
 const n=key=>{const s=String(item[key]??'').trim();return s?Number(s.replace(',','.')):NaN;};
 const weight=n('packageWeightKg');
 if(Number.isFinite(weight)&&weight>p.maxKg)warnings.push('Packed weight exceeds the selected DHL parcel limit.');
 const dims=['packageLengthCm','packageWidthCm','packageHeightCm'].map(n);
 const known=dims.filter(Number.isFinite).sort((a,b)=>b-a);
 if(known.some((d,i)=>d>p.maxCm[i]))warnings.push('Packed dimensions exceed the selected DHL parcel limits.');
 if(known.length===3&&p.girthCm&&known[0]+2*known[1]+2*known[2]>p.girthCm)warnings.push('Packed dimensions exceed the DHL maximum girth.');
 return warnings;
}
