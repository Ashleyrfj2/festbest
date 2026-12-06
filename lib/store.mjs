import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { modules, validateTrip, validateRecord } from './domain.mjs';
export function openStore(filename=':memory:'){
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
  db.exec([
    'CREATE TABLE IF NOT EXISTS trips (id TEXT PRIMARY KEY, payload TEXT NOT NULL, created TEXT NOT NULL);',
    'CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE, kind TEXT NOT NULL, payload TEXT NOT NULL, created TEXT NOT NULL, updated TEXT NOT NULL);',
    'CREATE INDEX IF NOT EXISTS records_trip_kind ON records(trip_id, kind);',
    'CREATE TABLE IF NOT EXISTS activity (id INTEGER PRIMARY KEY, trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE, message TEXT NOT NULL, created TEXT NOT NULL);'
  ].join('\n'));
  const now=()=>new Date().toISOString();
  const read=row=>row?{...JSON.parse(row.payload),id:row.id}:null;
  function trip(id){
    const t=read(db.prepare('SELECT * FROM trips WHERE id=?').get(id));
    if(!t)throw Error('Trip not found');
    return t;
  }
  function records(id,kind){
    return db.prepare('SELECT * FROM records WHERE trip_id=? AND kind=? ORDER BY created,id').all(id,kind).map(read);
  }
  function transaction(fn){
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  }
  function activity(id,message){
    db.prepare('INSERT INTO activity(trip_id,message,created) VALUES(?,?,?)').run(id,message,now());
  }
  return {
    listTrips(){return db.prepare('SELECT * FROM trips ORDER BY created,id').all().map(read);},
    createTrip(input){
      const value=validateTrip(input),id=randomUUID();
      return transaction(()=>{
        db.prepare('INSERT INTO trips VALUES(?,?,?)').run(id,JSON.stringify(value),now());
        activity(id,'Trip created');
        return {...value,id};
      });
    },
    updateTrip(id,input){
      trip(id);const value=validateTrip(input);
      for(const kind of ['lineup','meals','travel'])for(const r of records(id,kind)){
        if(r.day<value.start||r.day>value.end)throw Error('Update scheduled records before shortening the trip');
      }
      return transaction(()=>{
        db.prepare('UPDATE trips SET payload=? WHERE id=?').run(JSON.stringify(value),id);
        activity(id,'Trip settings updated');
        return {...value,id};
      });
    },
    deleteTrip(id){trip(id);db.prepare('DELETE FROM trips WHERE id=?').run(id);},
    getTrip(id){
      const t=trip(id);
      const data=Object.fromEntries(Object.keys(modules).map(k=>[k,records(id,k)]));
      const activity=db.prepare('SELECT message,created FROM activity WHERE trip_id=? ORDER BY id DESC LIMIT 100').all(id);
      return {trip:t,data,activity};
    },
    saveRecord(tripId,kind,input,id=null){
      const t=trip(tripId);
      if(!Object.hasOwn(modules,kind))throw Error('Unknown module');
      const old=id?read(db.prepare('SELECT * FROM records WHERE trip_id=? AND kind=? AND id=?').get(tripId,kind,id)):null;
      if(id&&!old)throw Error('Record not found');
      const value=validateRecord(kind,input,t,records(tripId,'members'));
      const key=id||randomUUID();
      return transaction(()=>{
        if(old)db.prepare('UPDATE records SET payload=?,updated=? WHERE id=?').run(JSON.stringify(value),now(),key);
        else db.prepare('INSERT INTO records VALUES(?,?,?,?,?,?)').run(key,tripId,kind,JSON.stringify(value),now(),now());
        activity(tripId,(old?'Updated ':'Added ')+modules[kind].singular+': '+value.name);
        return {...value,id:key};
      });
    },
    deleteRecord(tripId,kind,id){
      trip(tripId);
      if(!Object.hasOwn(modules,kind))throw Error('Unknown module');
      const r=read(db.prepare('SELECT * FROM records WHERE trip_id=? AND kind=? AND id=?').get(tripId,kind,id));
      if(!r)throw Error('Record not found');
      if(kind==='members'){
        for(const otherKind of Object.keys(modules).filter(k=>k!=='members')){
          for(const x of records(tripId,otherKind)){
            if(['assigned','payer','cook'].some(key=>x[key]===id)||x.participants?.includes(id))throw Error('Remove or reassign references to this member first');
          }
        }
      }
      transaction(()=>{
        db.prepare('DELETE FROM records WHERE id=?').run(id);
        activity(tripId,'Removed '+modules[kind].singular+': '+r.name);
      });
    },
    close(){db.close();}
  };
}
