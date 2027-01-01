// Private, operator-maintained LUCID registration and system participation details.
export const LUCID_STATUSES={unknown:'Not recorded',not_registered:'Not currently registered',pending:'Application pending',registered:'Registered (recorded)'};
export const emptyLucid=()=>({status:'unknown',number:'',registeredOn:'',previousNumber:'',previousEndedOn:'',provider:'',contractRef:'',contractUntil:'',lastReportOn:'',nextReviewOn:''});
const date=v=>v===''||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
export function assertLucid(lucid){
 const template=emptyLucid();
 if(!lucid||typeof lucid!=='object'||Array.isArray(lucid)||Object.keys(lucid).some(k=>!Object.hasOwn(template,k))||Object.keys(template).some(k=>typeof lucid[k]!=='string'||lucid[k].length>300)||!Object.hasOwn(LUCID_STATUSES,lucid.status))throw Error('Invalid LUCID registration record.');
 for(const k of ['registeredOn','previousEndedOn','contractUntil','lastReportOn','nextReviewOn'])if(!date(lucid[k]))throw Error('Invalid LUCID date.');
 for(const k of ['number','previousNumber'])if(lucid[k]&&!/^DE\d{13}$/.test(lucid[k]))throw Error('LUCID number must be DE followed by 13 digits.');
 if(lucid.status==='registered'&&!lucid.number)throw Error('Record a current LUCID number before marking registered.');
 if(lucid.status==='not_registered'&&(lucid.number||lucid.registeredOn))throw Error('Keep ended registrations in the previous registration fields.');
 if(lucid.previousEndedOn&&!lucid.previousNumber)throw Error('Previous registration end date requires its number.');
 if(lucid.number&&lucid.number===lucid.previousNumber)throw Error('Current and ended registration numbers must be separate.');
 if(lucid.contractUntil&&!lucid.provider)throw Error('Contract expiry requires a system provider.');
 return lucid;
}
export function cleanLucid(draft){
 const data=Object.fromEntries(Object.keys(emptyLucid()).map(k=>[k,String(draft[k]??'').trim()]));
 data.number=data.number.toUpperCase();data.previousNumber=data.previousNumber.toUpperCase();
 return assertLucid(data);
}
