import { assertLucid, cleanLucid } from "./lucidRegistration.js";
// A dated, append-only record of the operator's own administrative review.
export const businessTasks = [
 {id:'scope',group:'Before starting',title:'Activity and start date',detail:'Clarify the proposed activities, place of business, genuine private disposals versus resale activity, and opening date. Do not treat platform reporting thresholds as permission to trade.',source:'https://verwaltung.bund.de/leistungsverzeichnis/DE/leistung/99050012104000'},
 {id:'employment',group:'Before starting',title:'Employment and side activity',detail:'Review employment terms and any notification or approval obligations. Record the employer response or the reason the check does not apply.'},
 {id:'residence',group:'Before starting',title:'Residence and work permission',detail:'Verify current authorization for self-employment if relevant; record a reference, not an identity document.',source:'https://verwaltung.bund.de/leistungsverzeichnis/DE/rechte-und-pflichten/102837982'},
 {id:'insurance',group:'Before starting',title:'Health insurance',detail:'Clarify your insurer’s classification and contribution implications in writing, considering your employment and planned hours and profit.',source:'https://www.dak.de/dak/leistungen/nebenberuflich-selbststaendig-krankenversicherung_64014'},
 {id:'trade',group:'Registration',title:'Gewerbeanmeldung',detail:'Confirm the competent local authority, activity description, start date, registration fee and receipt. Registration status is a factual record, not a licence determination.',source:'https://verwaltung.bund.de/leistungsverzeichnis/DE/leistung/99050012104000'},
 {id:'tax',group:'Registration',title:'ELSTER and tax registration',detail:'Prepare the tax registration questionnaire, record submission and tax-office responses. Track the relevant dates and reference.',source:'https://www.elster.de/eportal/formulare-leistungen/alleformulare/fseeun?locale=en_US'},
 {id:'vat',group:'Registration',title:'VAT regime',detail:'Check eligibility and the effect of prior activity, then document the applicable VAT treatment. Never infer tax status from turnover alone.',source:'https://www.gesetze-im-internet.de/ustg_1980/__19.html'},
 {id:'chamber',group:'Registration',title:'Chamber and accident insurance',detail:'Clarify the relevant chamber and accident insurance body, registration or notification, fees and coverage.',source:'https://www.bghw.de/mitgliedschaft-beitrag/anmeldung'},
 {id:'marketplace',group:'Before commercial listing',title:'Commercial eBay account and consumer terms',detail:'Review seller account type, legal seller information, consumer rights and returns, pricing and invoice setup. Do not change the account automatically.',source:'https://www.ebay.de/verkaeuferportal/verkaufen-bei-ebay/gewerblich'},
 {id:'packaging',group:'Before commercial listing',title:'Packaging obligations',detail:'Check LUCID registration, system participation, relevant packaging and reporting duties. Record confirmations and renewal dates where applicable.',source:'https://www.verpackungsregister.org/systembeteiligung-und-datenmeldung/ueberblick'},
 {id:'safety',group:'Before commercial listing',title:'Product compliance and safety',detail:'Review the applicable product rules, condition, electrical or battery responsibilities and product-safety disclosures for the actual stock.',source:'https://eur-lex.europa.eu/eli/reg/2023/988'},
 {id:'opening',group:'Ongoing control',title:'Opening stock and business records',detail:'Establish a documented opening stock list, separate private and business acquisition purpose, record costs and evidence without rewriting original history.'},
 {id:'closing',group:'Ongoing control',title:'Bookkeeping and reporting calendar',detail:'Set your own review dates for records, receipts, bank reconciliation and tax preparation. Confirm statutory deadlines with the relevant authority.'},
];
export const adminStatuses={not_started:'Not started',in_progress:'In progress',waiting:'Waiting for response',documented:'Documented',not_applicable:'Not applicable (reason recorded)'};
const keys=new Set(businessTasks.map(x=>x.id));
const date=v=>v===''||typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const time=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(v)&&!Number.isNaN(Date.parse(v));
const str=(v,max)=>typeof v==='string'&&v.length<=max;
export function assertBusinessAdministration(events){
 if(!Array.isArray(events))throw Error('Invalid business administration history.');
 const ids=new Set();
 for(const e of events){
  if(!e||!str(e.id,100)||!e.id||ids.has(e.id)||!keys.has(e.taskId)||!Object.hasOwn(adminStatuses,e.status)||!str(e.reference,300)||!str(e.note,2000)||!date(e.reviewDate)||!time(e.recordedAt)||((e.status==='documented')&&!e.reference.trim())||(e.status==='not_applicable'&&!e.note.trim()))throw Error('Invalid business administration record.');
  if(Object.hasOwn(e,"lucid")){if(e.taskId!=="packaging")throw Error("LUCID details belong to packaging.");assertLucid(e.lucid);}
  ids.add(e.id);
 }
 return events;
}
export function latestAdmin(events,taskId){return [...events].reverse().find(e=>e.taskId===taskId)||null;}
export function adminSummary(events,today){
 const rows=businessTasks.map(task=>({...task,current:latestAdmin(events,task.id)}));
 return {rows,documented:rows.filter(r=>r.current?.status==='documented').length,notApplicable:rows.filter(r=>r.current?.status==='not_applicable').length,waiting:rows.filter(r=>r.current?.status==='waiting').length,overdue:rows.filter(r=>r.current?.reviewDate&&r.current.reviewDate<today&&!['documented','not_applicable'].includes(r.current.status)).length};
}
export function appendAdminReview(events,{taskId,status,reference='',note='',reviewDate='',expectedRevision=null,id,lucid,recordedAt=new Date().toISOString()}){
 assertBusinessAdministration(events);
 if((latestAdmin(events,taskId)?.id??null)!==expectedRevision)throw Error('This administrative record has changed. Reopen it before saving.');
 const prior=latestAdmin(events,taskId);
 const entry={id,taskId,status,reference:reference.trim(),note:note.trim(),reviewDate,recordedAt};
 if(lucid!==undefined)entry.lucid=cleanLucid(lucid);
 else if(prior?.lucid)entry.lucid=prior.lucid;
 return assertBusinessAdministration([...events,entry]);
}
