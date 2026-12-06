import {modules,tripFields,campWarnings,scheduleConflicts,settleExpenses} from '/lib/domain.mjs';
const $=id=>document.getElementById(id);
const state={trips:[],id:null,detail:null,tab:'overview',save:null};
function el(tag,text='',className=''){
  const node=document.createElement(tag);node.textContent=text;if(className)node.className=className;return node;
}
function button(label,fn,cls=''){
  const b=el('button',label,cls);b.type='button';b.addEventListener('click',async()=>{try{await fn();}catch(e){notice(e.message);}});return b;
}
function notice(text){const n=$('notice');n.textContent=text;n.style.display='block';clearTimeout(notice.timer);notice.timer=setTimeout(()=>n.style.display='none',4500);}
async function api(path='',method='GET',data){
  const options={method,headers:{}};
  if(method!=='GET'){options.headers['Content-Type']='application/json';options.body=JSON.stringify(data??{});}
  const res=await fetch('/api/trips'+path,options);const value=await res.json();
  if(!res.ok)throw Error(value.error||'Request failed');return value;
}
const money=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
function recordURL(kind,id=''){return '/'+state.id+'/records/'+kind+(id?'/'+id:'');}
async function refresh(){state.trips=await api();if(state.id&&!state.trips.some(t=>t.id===state.id))state.id=null;if(!state.id&&state.trips.length)state.id=state.trips[0].id;state.detail=state.id?await api('/'+state.id):null;render();}
function render(){
  const nav=$('trips');nav.replaceChildren();
  for(const t of state.trips)nav.append(button(t.name,async()=>{state.id=t.id;state.tab='overview';await refresh();},t.id===state.id?'active':''));
  const main=$('main');main.replaceChildren();
  if(!state.detail){main.append(el('h1','Plan your next festival'),el('p','Create a trip to get started.','muted'),button('Create a trip',()=>tripEditor(),'primary'));return;}
  const {trip,data}=state.detail;
  const title=el('div','','bar');const info=el('div');info.append(el('h1',trip.name),el('p',[trip.festival,trip.start+' — '+trip.end].filter(Boolean).join(' · '),'muted'));
  const actions=el('div','','bar');
  actions.append(button('Settings',()=>tripEditor(trip)),button('Export JSON',()=>exportTrip()),button('Delete trip',async()=>{if(confirm('Delete this trip and all its records?')){await api('/'+trip.id,'DELETE');state.id=null;await refresh();}},'danger'));
  title.append(info,actions);main.append(title);
  const tabs=el('nav','','tabs');tabs.setAttribute('aria-label','Planning modules');
  for(const [key,label] of [['overview','Overview'],...Object.entries(modules).map(([k,v])=>[k,v.label])])tabs.append(button(label,()=>{state.tab=key;render();},state.tab===key?'active':''));
  main.append(tabs);
  if(state.tab==='overview'){overview(main,data);return;}
  const kind=state.tab,def=modules[kind];
  const heading=el('div','','bar');heading.append(el('h2',def.label),button('+ Add '+def.singular,()=>recordEditor(kind),'primary'));main.append(heading);
  if(kind==='camp')camp(main,data.camp,trip);
  if(kind==='lineup')for(const w of scheduleConflicts(data.lineup))main.append(el('p',w,'warning'));
  if(kind==='budget')budget(main,data);
  if(kind==='packing'||kind==='supplies'){
    const total=data[kind].length,done=data[kind].filter(x=>kind==='packing'?x.packed:x.status==='Packed').length;
    main.append(el('p',done+' of '+total+' items packed','muted'));
  }
  const rows=el('div','','records');
  if(!data[kind].length)rows.append(el('div','No '+def.label.toLowerCase()+' records yet.','empty'));
  for(const r of data[kind])rows.append(recordCard(kind,r,data.members));
  main.append(rows);
}
function overview(main,data){
  const cards=el('div','','cards');
  const metrics=[['Crew members',data.members.length],['Packing progress',data.packing.filter(r=>r.packed).length+' / '+data.packing.length],['Shared supplies',data.supplies.length],['Trip spending',money(settleExpenses(data.budget,data.members).total)],['Artists planned',data.lineup.length],['Camp items',data.camp.length],['Meals planned',data.meals.length],['Travel plans',data.travel.length]];
  for(const [label,value] of metrics){const c=el('div','','card');c.append(el('p',label,'muted'),el('div',String(value),'metric'));cards.append(c);}
  main.append(cards,el('h2','Recent activity'));
  const activity=state.detail.activity;
  if(!activity.length)main.append(el('p','Nothing recorded yet.','muted'));
  else for(const a of activity){const r=el('div','','card');r.append(el('div',a.message),el('p',new Date(a.created).toLocaleString(),'muted'));main.append(r);}
}
function recordCard(kind,r,members){
  const card=el('article','','record'),info=el('div');
  info.append(el('h3',r.name));
  const label=id=>members.find(m=>m.id===id)?.name||'Unassigned';
  for(const [k,f] of Object.entries(modules[kind].fields)){
    if(k==='name')continue;
    let v=r[k];
    if(f.type==='member')v=label(v);
    else if(f.type==='members')v=v.map(label).join(', ');
    else if(f.type==='checkbox')v=v?'Yes':'No';
    else if(kind==='budget'&&k==='amount')v=money(Math.round(v*100));
    if(v!==''&&v!=null)info.append(el('p',f.label+': '+v,'muted'));
  }
  const actions=el('div','','record-actions');
  if(kind==='packing')actions.append(button(r.packed?'Unpack':'Mark packed',async()=>{await api(recordURL(kind,r.id),'PUT',{...r,packed:!r.packed});await refresh();}));
  actions.append(button('Edit',()=>recordEditor(kind,r)),button('Delete',async()=>{if(confirm('Delete '+r.name+'?')){await api(recordURL(kind,r.id),'DELETE');await refresh();}},'danger'));
  card.append(info,actions);return card;
}
function camp(main,items,trip){
  for(const w of campWarnings(items,trip))main.append(el('p',w,'warning'));
  const ns='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 '+trip.width+' '+trip.height);svg.setAttribute('width','650');svg.classList.add('camp-grid');svg.setAttribute('role','img');svg.setAttribute('aria-label','Camp layout in feet');
  const rect=(x,y,w,h,fill,stroke)=>{const r=document.createElementNS(ns,'rect');for(const [k,v] of Object.entries({x,y,width:w,height:h,fill,stroke,'stroke-width':Math.max(trip.width,trip.height)/400}))r.setAttribute(k,v);return r;};
  svg.append(rect(0,0,trip.width,trip.height,'#242335','#d8b765'));
  const step=Math.max(1,Math.ceil(Math.max(trip.width,trip.height)/40));
  for(let x=step;x<trip.width;x+=step)svg.append(rect(x,0,0.02,trip.height,'#383248','#383248'));
  for(let y=step;y<trip.height;y+=step)svg.append(rect(0,y,trip.width,0.02,'#383248','#383248'));
  const colors=['#547e74','#80639b','#98703e','#526a9e'];
  for(const [i,r] of items.entries()){
    const shape=rect(r.x,r.y,r.width,r.height,colors[i%colors.length],'#efe9f8');const t=document.createElementNS(ns,'title');t.textContent=r.name+' ('+r.width+' × '+r.height+' ft)';shape.append(t);svg.append(shape);
    const name=document.createElementNS(ns,'text');name.setAttribute('x',r.x+0.25);name.setAttribute('y',r.y+Math.min(r.height*0.7,1.2));name.setAttribute('font-size',Math.min(r.height*0.5,trip.width/32));name.setAttribute('fill','#fff');name.textContent=r.name;svg.append(name);
  }
  const wrap=el('div','','grid-wrap');wrap.append(svg);main.append(el('p',trip.width+' × '+trip.height+' ft · edit coordinates to position items','muted'),wrap);
}
function budget(main,data){
  const result=settleExpenses(data.budget,data.members),card=el('div','','card');
  card.append(el('h3','Total expenses'),el('div',money(result.total),'metric'));
  for(const b of result.balances)card.append(el('p',b.name+': '+(b.net>=0?'is owed ':'owes ')+money(Math.abs(b.net))));
  card.append(el('h3','Suggested settlements'));
  if(!result.settlements.length)card.append(el('p','No outstanding balances.','muted'));
  for(const s of result.settlements)card.append(el('p',s.from+' → '+s.to+': '+money(s.cents)));
  main.append(card);
}
function editor(title,fields,values,save){
  $('form-title').textContent=title;$('form-error').textContent='';const root=$('fields');root.replaceChildren();
  const readers={};
  const members=state.detail?.data.members||[];
  for(const [key,f] of Object.entries(fields)){
    const wrap=el('div','','field');
    if(f.type==='members'){
      wrap.append(el('span',f.label));const options=[];
      for(const m of members){const l=el('label','','check'),i=document.createElement('input');i.type='checkbox';i.value=m.id;i.checked=values[key]?.includes(m.id)||false;l.append(i,document.createTextNode(m.name));wrap.append(l);options.push(i);}
      if(!members.length)wrap.append(el('p','Add crew members first.','muted'));
      readers[key]=()=>options.filter(i=>i.checked).map(i=>i.value);
    }else{
      const l=el('label');l.append(el('span',f.label));let i;
      if(f.type==='select'||f.type==='member'){
        i=document.createElement('select');
        const options=f.type==='member'?[['','Unassigned'],...members.map(m=>[m.id,m.name])]:f.options.map(o=>[o,o]);
        for(const [v,label] of options){const option=el('option',label);option.value=v;i.append(option);}
      }else if(f.type==='textarea')i=document.createElement('textarea');
      else{i=document.createElement('input');i.type=f.type;if(f.type==='number'){i.min=f.min;i.max=f.max;i.step=f.step;}}
      i.required=!!f.required;
      if(f.type==='checkbox')i.checked=values[key]===true;
      else i.value=values[key]??(f.type==='number'?f.min:f.type==='select'?f.options[0]:'');
      l.append(i);wrap.append(l);
      readers[key]=()=>f.type==='checkbox'?i.checked:f.type==='number'?i.valueAsNumber:i.value;
    }
    root.append(wrap);
  }
  state.save=()=>save(Object.fromEntries(Object.entries(readers).map(([k,fn])=>[k,fn()])));
  $('editor').showModal();
}
function tripEditor(t){
  const now=new Date().toISOString().slice(0,10);
  editor(t?'Edit trip':'New trip',tripFields,t||{start:now,end:now,width:20,height:20},async values=>{
    const r=await api(t?'/'+t.id:'',t?'PUT':'POST',values);state.id=r.id;await refresh();
  });
}
function recordEditor(kind,r){
  const def=modules[kind],trip=state.detail.trip;
  editor((r?'Edit ':'Add ')+def.singular,def.fields,r||{day:trip.start,quantity:1,width:5,height:5,servings:1,capacity:1},async values=>{
    await api(recordURL(kind,r?.id),r?'PUT':'POST',values);await refresh();
  });
}
function exportTrip(){
  const blob=new Blob([JSON.stringify(state.detail,null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='festbest-trip.json';a.click();URL.revokeObjectURL(url);
}
$('new-trip').addEventListener('click',()=>tripEditor());
for(const id of ['close','cancel'])$(id).addEventListener('click',()=>$('editor').close());
$('form').addEventListener('submit',async e=>{e.preventDefault();const b=e.target.querySelector('button[type=submit]');b.disabled=true;try{await state.save();$('editor').close();notice('Saved');}catch(err){$('form-error').textContent=err.message;}finally{b.disabled=false;}});
refresh().catch(e=>notice(e.message));
