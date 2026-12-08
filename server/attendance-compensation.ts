import {monday} from './policy';
export function compensatedAttendance(attendance:any[],classes:any[],replacements:any[]){
 const type=new Map(classes.map(c=>[c.id,c.type]));
 const sunday=(a:any)=>new Date(a.day+'T12:00:00Z').getUTCDay()===0;
 const byPerson=new Map<string,any[]>();for(const a of attendance)byPerson.set(a.personId,[...(byPerson.get(a.personId)||[]),a]);
 const existing=new Map(attendance.map(a=>[a.id,a]));
 const links=replacements.filter(r=>!r.automatic&&existing.get(r.sourceId)?.status==='P'&&existing.has(r.regularId));
 const used=new Set(links.map(r=>r.sourceId)),taken=new Set(links.map(r=>r.regularId)),updated=new Map<string,any>();
 for(const [personId,marks]of byPerson){
  const sources=marks.filter(a=>a.status==='P'&&(['oficina','regular_jiu','ebd'].includes(type.get(a.classId))||type.get(a.classId)==='regular'&&sunday(a))).sort((a,b)=>a.day.localeCompare(b.day)||a.id.localeCompare(b.id));
  for(const regular of marks.filter(a=>(a.status==='F'||a.autoCompensated)&&type.get(a.classId)==='regular'&&!sunday(a)&&!taken.has(a.id)).sort((a,b)=>a.day.localeCompare(b.day)||a.id.localeCompare(b.id))){
   const source=sources.find(a=>!used.has(a.id)&&monday(a.day)===monday(regular.day));
   if(source){used.add(source.id);updated.set(regular.id,{...regular,status:'P',autoCompensated:true,autoSourceId:source.id});links.push({id:'auto:'+regular.id,personId,regularId:regular.id,sourceId:source.id,automatic:true})}
   else if(regular.autoCompensated){const value={...regular,status:'F'};delete value.autoCompensated;delete value.autoSourceId;updated.set(regular.id,value)}
  }
 }
 for(const r of links.filter(r=>!r.automatic)){const a=existing.get(r.regularId);if(a?.status==='F')updated.set(a.id,{...a,status:'P'})}
 return {attendance:attendance.map(a=>updated.get(a.id)||a),replacements:links};
}
