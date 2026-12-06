import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../lib/store.mjs';
import {campWarnings, scheduleConflicts, settleExpenses, splitExpense, validateTrip} from '../lib/domain.mjs';
const example={name:'Example trip',festival:'Example festival',start:'2027-06-01',end:'2027-06-03',width:20,height:20};
test('trip date validation',()=>{assert.throws(()=>validateTrip({...example,end:'2027-05-31'}));assert.throws(()=>validateTrip({...example,start:'2027-02-30'}));});
test('SQLite CRUD, foreign key deletion and local member references',()=>{
 const db=openStore();
 try{
  const t=db.createTrip(example),m=db.saveRecord(t.id,'members',{name:'Member A',role:'Organizer',notes:''});
  const p=db.saveRecord(t.id,'packing',{name:'Tent',category:'Shelter',quantity:1,assigned:m.id,packed:false});
  assert.equal(db.getTrip(t.id).data.packing.length,1);
  assert.throws(()=>db.deleteRecord(t.id,'members',m.id));
  db.saveRecord(t.id,'packing',{...p,packed:true},p.id);
  assert.equal(db.getTrip(t.id).data.packing[0].packed,true);
  db.deleteRecord(t.id,'packing',p.id);
  db.deleteRecord(t.id,'members',m.id);
  db.deleteTrip(t.id);assert.equal(db.listTrips().length,0);
 }finally{db.close();}
});
test('trip scoping prevents cross-trip record updates',()=>{
 const db=openStore();try{const a=db.createTrip(example),b=db.createTrip(example),m=db.saveRecord(a.id,'members',{name:'Member A',role:'Member'});
 assert.throws(()=>db.saveRecord(b.id,'members',{...m,name:'Wrong trip'},m.id));
 }finally{db.close();}
});
test('expense split and settlement preserve integer cents',()=>{
 const e={amount:10.01,payer:'a',participants:['a','b','c']};
 assert.equal(splitExpense(e).reduce((sum,r)=>sum+r.cents,0),1001);
 const r=settleExpenses([e],[{id:'a',name:'A'},{id:'b',name:'B'},{id:'c',name:'C'}]);
 assert.equal(r.balances.reduce((sum,b)=>sum+b.net,0),0);
 assert.equal(r.settlements.reduce((sum,s)=>sum+s.cents,0),666);
});
test('camp boundaries and overlaps',()=>{
 const a={name:'Tent',x:0,y:0,width:8,height:8},b={name:'Canopy',x:7,y:7,width:14,height:14};
 assert.equal(campWarnings([a,b],example).length,2);
});
test('schedule overlaps only selected artists on same day',()=>{
 const a={name:'A',day:example.start,start:'10:00',end:'11:00',preference:'Must see'};
 const b={...a,name:'B',start:'10:30',end:'11:30'};
 assert.equal(scheduleConflicts([a,b]).length,1);
 assert.equal(scheduleConflicts([a,{...b,preference:'Skip'}]).length,0);
});
test('invalid and out-of-trip records are rejected',()=>{
 const db=openStore();try{const t=db.createTrip(example);
 assert.throws(()=>db.saveRecord(t.id,'lineup',{name:'Example',day:'2027-06-04',start:'10:00',end:'11:00',preference:'Must see'}));
 assert.throws(()=>db.saveRecord(t.id,'supplies',{name:'Tent',category:'Shelter',quantity:1,status:'Claimed'}));
 }finally{db.close();}
});
