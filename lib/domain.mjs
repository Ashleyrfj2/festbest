// Shared planner definitions, based on the corresponding Fest feature modules.
const text = (label, required = true) => ({label, type:'text', required});
const number = (label, min=0, max=100000, step=1) => ({label,type:'number',min,max,step,required:true});
const date = label => ({label,type:'date',required:true});
const clock = label => ({label,type:'time',required:true});
const choice = (label, options) => ({label,type:'select',options,required:true});
const member = (label, required=false) => ({label,type:'member',required});
const notes = label => ({label,type:'textarea',required:false});
const yes = label => ({label,type:'checkbox'});
export const modules = {
  members:{label:'Crew',singular:'member',fields:{name:text('Display label'),role:choice('Planning role',['Organizer','Member','Guest']),notes:notes('Notes')}},
  packing:{label:'Packing',singular:'packing item',fields:{name:text('Item'),category:choice('Category',['Shelter','Festival Gear','Clothing','Hygiene','Medical','Kitchen','Comfort']),quantity:number('Quantity',1,999),assigned:member('Assigned to'),packed:yes('Packed')}},
  supplies:{label:'Supplies',singular:'supply',fields:{name:text('Item'),category:choice('Category',['Shelter','Kitchen','Food','Cooler','Hygiene','Medical','Festival Essentials','Misc']),quantity:number('Quantity',1,999),assigned:member('Assigned to'),status:choice('Status',['Unassigned','Claimed','Packed']),notes:notes('Notes')}},
  camp:{label:'Camp grid',singular:'camp item',fields:{name:text('Label'),kind:choice('Type',['Tent','Canopy','Car','Table','Cooler','Path','Custom']),x:number('X (ft)',0,1000,0.5),y:number('Y (ft)',0,1000,0.5),width:number('Width (ft)',0.5,1000,0.5),height:number('Height (ft)',0.5,1000,0.5)}},
  lineup:{label:'Lineup',singular:'artist',fields:{name:text('Artist'),stage:text('Stage',false),day:date('Date'),start:clock('Start'),end:clock('End'),preference:choice('Preference',['Must see','Want to see','Skip']),notes:notes('Notes')}},
  budget:{label:'Budget',singular:'expense',fields:{name:text('Description'),amount:number('Amount ($)',0.01,100000,0.01),category:choice('Category',['Food','Supplies','Fuel','Activity','Misc']),payer:member('Paid by',true),participants:{label:'Split with',type:'members',required:true}}},
  meals:{label:'Food',singular:'meal',fields:{name:text('Meal'),day:date('Date'),slot:choice('Meal',['Breakfast','Lunch','Dinner','Snacks']),servings:number('Servings',1,999),cook:member('Cook'),ingredients:notes('Ingredients'),notes:notes('Dietary planning notes')}},
  travel:{label:'Travel',singular:'travel plan',fields:{name:text('Plan label'),kind:choice('Mode',['Car','Flight','Shuttle','Meetup','Other']),day:date('Date'),time:clock('Time'),location:text('Location',false),capacity:number('Seats / places',1,999),assigned:member('Coordinator'),notes:notes('Notes')}},
  safety:{label:'Safety',singular:'safety note',fields:{name:text('Label'),category:choice('Category',['Meeting point','Emergency plan','Weather','Equipment','Other']),notes:notes('General planning notes')}}
};
export const tripFields={name:text('Trip name'),festival:text('Festival',false),start:date('Start date'),end:date('End date'),width:number('Camp width (ft)',1,1000,0.5),height:number('Camp height (ft)',1,1000,0.5)};
export function validDate(s) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d=new Date(s+'T00:00:00Z');
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10)===s;
}
export function validate(fields, input, memberIds=[]) {
  if(!input || typeof input!=='object' || Array.isArray(input)) throw Error('Expected an object');
  const result={};
  for(const [key,f] of Object.entries(fields)){
    let v=input[key];
    if(f.type==='checkbox'){result[key]=v===true;continue;}
    if(f.type==='members'){
      if(!Array.isArray(v)||!v.length||new Set(v).size!==v.length||v.some(id=>!memberIds.includes(id)))throw Error(f.label+' requires valid unique members');
      result[key]=v;continue;
    }
    if(f.type==='number'){
      if(typeof v!=='number'||!Number.isFinite(v)||v<f.min||v>f.max||Math.abs(v/f.step-Math.round(v/f.step))>0.000001)throw Error(f.label+' is out of range');
      result[key]=v;continue;
    }
    if(v==null)v='';
    if(typeof v!=='string')throw Error(f.label+' must be text');
    v=v.trim();
    if(f.required&&!v)throw Error(f.label+' is required');
    if(v.length>2000)throw Error(f.label+' is too long');
    if(f.type==='select'&&!f.options.includes(v))throw Error('Invalid '+f.label);
    if(f.type==='date'&&!validDate(v))throw Error('Invalid '+f.label);
    if(f.type==='time'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))throw Error('Invalid '+f.label);
    if(f.type==='member'&&v&&!memberIds.includes(v))throw Error('Unknown member');
    result[key]=v;
  }
  return result;
}
export function validateTrip(input){
  const t=validate(tripFields,input);
  if(t.end<t.start)throw Error('End date must not precede start date');
  return t;
}
export function intersects(a,b){
  return a.x<b.x+b.width && a.x+a.width>b.x && a.y<b.y+b.height && a.y+a.height>b.y;
}
export function campWarnings(items,trip){
  const warnings=[];
  for(let i=0;i<items.length;i++){
    const a=items[i];
    if(a.x<0||a.y<0||a.x+a.width>trip.width||a.y+a.height>trip.height)warnings.push(a.name+' extends beyond camp boundaries.');
    for(let j=i+1;j<items.length;j++)if(intersects(a,items[j]))warnings.push(a.name+' overlaps '+items[j].name+'.');
  }
  return warnings;
}
export function scheduleConflicts(items){
  const warnings=[];
  const selected=items.filter(i=>i.preference!=='Skip');
  for(let i=0;i<selected.length;i++)for(let j=i+1;j<selected.length;j++){
    const a=selected[i],b=selected[j];
    if(a.day===b.day&&a.start<b.end&&b.start<a.end)warnings.push(a.name+' overlaps '+b.name+' on '+a.day+'.');
  }
  return warnings;
}
// Adapted from Fest/lib/budgetSettlements.ts. Money is calculated in integer cents.
export function splitExpense(expense){
  const cents=Math.round(expense.amount*100);
  const participants=expense.participants;
  if(!participants.length)return [];
  const share=Math.floor(cents/participants.length);
  const remainder=cents-share*participants.length;
  return participants.map((id,i)=>({id,cents:share+(i===0?remainder:0)}));
}
export function settleExpenses(expenses,members){
  const balances=new Map(members.map(m=>[m.id,{id:m.id,name:m.name,paid:0,owed:0,net:0}]));
  for(const e of expenses){
    if(!balances.has(e.payer))continue;
    balances.get(e.payer).paid+=Math.round(e.amount*100);
    for(const s of splitExpense(e))if(balances.has(s.id))balances.get(s.id).owed+=s.cents;
  }
  const list=[...balances.values()];
  for(const b of list)b.net=b.paid-b.owed;
  const debtors=list.filter(b=>b.net<0).map(b=>({...b,remaining:-b.net}));
  const creditors=list.filter(b=>b.net>0).map(b=>({...b,remaining:b.net}));
  const settlements=[];
  let i=0,j=0;
  while(i<debtors.length&&j<creditors.length){
    const a=debtors[i],b=creditors[j],cents=Math.min(a.remaining,b.remaining);
    settlements.push({from:a.name,to:b.name,cents});
    a.remaining-=cents;b.remaining-=cents;
    if(!a.remaining)i++;
    if(!b.remaining)j++;
  }
  return {balances:list,settlements,total:expenses.reduce((sum,e)=>sum+Math.round(e.amount*100),0)};
}
export function validateRecord(kind,input,trip,members){
  const def=modules[kind];
  if(!Object.hasOwn(modules,kind))throw Error('Unknown module');
  const r=validate(def.fields,input,members.map(m=>m.id));
  if(kind==='lineup'&&r.end<=r.start)throw Error('End time must be later than start time on the same day');
  if(kind==='budget'&&!r.participants.includes(r.payer))throw Error('Payer must be included in the split');
  if(['lineup','meals','travel'].includes(kind)&& (r.day<trip.start||r.day>trip.end))throw Error('Date must be within the trip');
  if(kind==='supplies'&&r.status!=='Unassigned'&&!r.assigned)throw Error('Choose an assigned member for claimed or packed supplies');
  return r;
}
