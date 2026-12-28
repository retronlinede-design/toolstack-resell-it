import {moneyCents} from "./financeFoundation.js";
import {reportListingPriceCents} from "./stockWorkflow.js";
import {validIntakeDate,localDate} from "./stockIntake.js";
import {parseIntakeDecimal} from "./intakeDetails.js";
const trim=v=>String(v??"").trim();
const MAX=99999999;
const cent=v=>{const c=moneyCents(v);return c!==null&&c<=MAX?c:null;};
const rate=v=>{const p=parseIntakeDecimal(v);return trim(v)&&p.ok&&Number(p.value)<=100?Math.round(Number(p.value)*100):null;};
export const SCENARIO_FIELDS=[
 ["asking","Asking price (EUR)"],["minimum","Minimum offer (EUR, optional)"],["cost","Acquisition cost (EUR)"],
 ["buyerShipping","Buyer pays postage (EUR)"],["shippingCost","Your shipping cost (EUR)"],["packaging","Packaging cost (EUR)"],
 ["feeRate","Variable platform / promotion fees (%)"],["fixedFees","Fixed fees / other charges (EUR)"],["target","Target contribution (EUR, optional)"],["minutes","Time spent per item (minutes, optional)"]
];
export function newPricingScenario(item={}){
 const reported=reportListingPriceCents(item);
 return {asking:reported==null?trim(item.chosenListingPrice):String(reported/100),minimum:trim(item.minimumAcceptPrice),cost:trim(item.purchasePrice),buyerShipping:trim(item.plannedShippingCharge),shippingCost:"",packaging:"",feeRate:"",fixedFees:"",target:"",minutes:""};
}
function margin(price,c){
 const gross=price+c.buyerShipping;
 const variableFee=Math.round(gross*c.feeRate/10000);
 const expenses=c.cost+c.shippingCost+c.packaging+c.fixedFees+variableFee;
 return {price,gross,variableFee,expenses,net:gross-expenses,cashBeforeStock:gross-expenses+c.cost,percent:gross?100*(gross-expenses)/gross:null,hourly:c.minutes?(gross-expenses)*60/c.minutes:null};
}
function threshold(c,target){
 if(c.feeRate>=10000&&margin(MAX,c).net<target)return null;
 if(margin(MAX,c).net<target)return null;
 let lo=0,hi=MAX;
 while(lo<hi){const mid=Math.floor((lo+hi)/2);if(margin(mid,c).net>=target)hi=mid;else lo=mid+1;}
 return lo;
}
export function calculatePricingScenario(form){
 const c={},missing=[],errors=[];
 const required=["asking","cost","buyerShipping","shippingCost","packaging","feeRate","fixedFees"];
 for(const [key,label] of SCENARIO_FIELDS){
  const value=trim(form[key]);
  if(!value){if(required.includes(key))missing.push(label);c[key]=null;continue;}
  c[key]=key==="feeRate"?rate(value):key==="minutes"?(/^\d{1,5}$/.test(value)&&Number(value)>0?Number(value):null):cent(value);
  if(c[key]===null||(["asking","minimum"].includes(key)&&c[key]===0))errors.push(label+" has an invalid value.");
 }
 if(c.minimum!==null&&c.asking!==null&&c.minimum>c.asking)errors.push("Minimum offer cannot exceed the asking price.");
 if(missing.length||errors.length)return {ready:false,missing,errors,asking:null,minimum:null,breakEven:null,targetPrice:null,maxAcquisition:null};
 const asking=margin(c.asking,c);
 return {ready:true,missing,errors,asking,minimum:c.minimum===null?null:margin(c.minimum,c),breakEven:threshold(c,0),targetPrice:c.target===null?null:threshold(c,c.target),maxAcquisition:c.target===null?null:asking.cashBeforeStock-c.target};
}
export function comparableSourceKey(value){
 try{const u=new URL(trim(value));if(u.protocol!=="https:"||u.username||u.password)return "";const host=u.hostname.toLowerCase();const ebay=/(^|\.)ebay\.[a-z.]+$/.test(host);const id=ebay&&u.pathname.match(/\/itm\/(?:[^/]+\/)?(\d{9,})(?:\/|$)/);return id?"ebay:"+id[1]:host+u.pathname.replace(/\/$/,"")+u.search;}
 catch{return "";}
}
export function summarizeComparables(rows,today=localDate()){
 const observed=[],sold=[],seen=new Set(),review=[];
 for(const [index,row] of rows.entries()){
   const reasons=[],url=comparableSourceKey(row.url),price=cent(row.price),shipping=cent(row.shipping);
   if(!url)reasons.push("HTTPS source link required");
   if(url&&seen.has(url))reasons.push("Duplicate source");
   if(!trim(row.date)||!validIntakeDate(trim(row.date),today))reasons.push("Valid observation date required");
   if(!trim(row.condition))reasons.push("Condition or comparison notes required");
   if(row.match!=="yes")reasons.push("Exact comparable not confirmed");
   if(price===null||price<=0)reasons.push("Known positive item price required");
   if(!["asking","sold"].includes(row.kind))reasons.push("Actual paid price not confirmed");
   if(reasons.length){review.push({index,reasons});continue;}
   seen.add(url);
   const v={price,delivered:shipping===null?null:price+shipping,index};
   (row.kind==="sold"?sold:observed).push(v);
 }
 const stats=values=>{const x=values.sort((a,b)=>a-b);return x.length?{count:x.length,low:x[0],median:Math.round((x[Math.floor((x.length-1)/2)]+x[Math.ceil((x.length-1)/2)])/2),high:x[x.length-1]}:{count:0,low:null,median:null,high:null};};
 const group=x=>({item:stats(x.map(v=>v.price)),delivered:stats(x.filter(v=>v.delivered!==null).map(v=>v.delivered))});
 return {asking:group(observed),sold:group(sold),review};
}

