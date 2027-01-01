import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {businessMargin,monthlyShopCosts,commercialRate} from '../src/businessEbayFees.js';
const example={category:'devices',condition:'eligibleUsed',plan:'none',sale:'50',shipping:'5',purchase:'10',label:'6.19',packaging:'0',other:'0',adRate:'6',monthlyListings:'1',monthlyOrders:'1'};
test('used-camera example uses full buyer payment, 19% VAT and one listing cost',()=>{
 const r=businessMargin(example);
 assert.equal(r.orderTotal,5500);assert.equal(r.variable,275);assert.equal(r.fixed,45);assert.equal(r.commissionGross,381);
 assert.equal(r.adGross,393);assert.equal(r.monthlyAllocation,42);assert.equal(r.remainder,3065);assert.equal(r.withoutAds,3458);
 assert.deepEqual(r.missing,[]);
});
test('used-rate eligibility is category-specific; watches and clothing retain standard rates',()=>{
 for(const [category,standard,used] of [['devices',7,5],['accessories',12,5],['stationery',14,5],['watches',11,11],['watchParts',14,14],['jewelry',16,16],['clothing',12,12],['media',12,12]]){
  assert.equal(commercialRate({...example,category,condition:'standard'}).rate,standard);
  assert.equal(commercialRate({...example,category}).rate,used);
 }
});
test('order flat fee and variable tier correctly include postage',()=>{
 const a=businessMargin({...example,sale:'9',shipping:'1'}), b=businessMargin({...example,sale:'9',shipping:'1.01'});
 assert.equal(a.fixed,35);assert.equal(b.fixed,45);
 const watch={...example,category:'watches',sale:'995',shipping:'5'};
 assert.equal(businessMargin(watch).variable,10920);
 assert.equal(businessMargin({...watch,plan:'basis'}).variable,6200);
});
test('monthly insertion fees include renewals, shop allowance, and exact break-even',()=>{
 const a=monthlyShopCosts('44');assert.equal(a[0].net,1540);assert.equal(a[0].gross,1833);assert.equal(a[1].gross,4754);
 assert.ok(monthlyShopCosts('114')[0].net<monthlyShopCosts('114')[1].net);
 assert.ok(monthlyShopCosts('115')[0].net>monthlyShopCosts('115')[1].net);
 assert.equal(monthlyShopCosts('401')[1].net,4005);
 const r=businessMargin({...example,monthlyListings:'44',monthlyOrders:'10'});assert.equal(r.monthlyAllocation,183);
});
test('unknowns are explicit, not treated as complete margin; no division by zero',()=>{
 const r=businessMargin({...example,purchase:'',label:'',packaging:'',other:'',monthlyOrders:'0'});
 assert.equal(r.missing.length,5);assert.equal(r.monthlyAllocation,null);assert.equal(r.purchase,null);
 assert.ok(Number.isFinite(r.remainder));
 for(const changes of [{sale:'0'},{shipping:'-1'},{adRate:'100.01'},{monthlyOrders:'1.5'},{purchase:'1.111'},{category:'invalid'},{plan:'invalid'}])assert.throws(()=>businessMargin({...example,...changes}));
});
test('business calculator is a separate read-only view with verified links, not an actual-sale posting path',()=>{
 const read=p=>readFileSync(new URL('../src/'+p,import.meta.url),'utf8');
 assert.match(read('components/business/BusinessAdministration.jsx'),/<BusinessFeeCalculator/);
 assert.match(read('components/business/BusinessFeeCalculator.jsx'),/BUSINESS_FEE_SOURCE/);
 assert.doesNotMatch(read('components/business/BusinessFeeCalculator.jsx'),/persistAll|onSave|updateItemField|localStorage/);
 assert.doesNotMatch(read('resellitLogic.js'),/businessEbayFees/);
});
