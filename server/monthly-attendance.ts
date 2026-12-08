import {monday} from './policy';
export const regularWeekdays:Record<string,number[]>={A:[5,6],B:[5,6],C:[3,6],D:[3,6],E:[3,6],F:[4,6],G:[4,6],H:[4,6]};
const linked:Record<string,string[]>={D:['jiu-sex'],E:['jiu-sex'],F:['jiu-sab14'],G:['jiu-sab14'],H:['jiu-sab1530']};
export function teachingDays(c:any,month:string,plans:any[]){const plan=plans.find(p=>p.groupId===c.id&&p.month===month&&Array.isArray(p.weekdays));return plan?.weekdays||regularWeekdays[c.id]||[]}
export function cancelledDay(day:string,groupId:string,exceptions:any[]){return exceptions.find(e=>e.active!==false&&(e.day||e.date)===day&&['all','regular',groupId].includes(e.groupId||e.classId||'all'))}
export function monthMeetings(c:any,month:string,classes:any[],plans:any[],exceptions:any[]){
 if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return [];
 const weekdays=teachingDays(c,month,plans),days=new Date(Date.UTC(+month.slice(0,4),+month.slice(5),0)).getUTCDate();
 return Array.from({length:days},(_,i)=>month+'-'+String(i+1).padStart(2,'0')).filter(day=>weekdays.includes(new Date(day+'T12:00:00Z').getUTCDay())).map(day=>({day,groupId:c.id,week:monday(day),sourceIds:[c.id,...(linked[c.id]||[]).filter(id=>classes.find(g=>g.id===id)?.sessions?.some((s:any)=>s.day===new Date(day+'T12:00:00Z').getUTCDay()))],cancelled:cancelledDay(day,c.id,exceptions)}));
}
export function monthlyAttendance(people:any[],classes:any[],attendance:any[],plans:any[],exceptions:any[],month:string,today:string,group=''){
 const marksByPersonDay=new Map<string,any[]>();
 for(const mark of attendance){if(!mark.day?.startsWith(month))continue;const key=mark.personId+'|'+mark.day;const bucket=marksByPersonDay.get(key);if(bucket)bucket.push(mark);else marksByPersonDay.set(key,[mark]);}
 const out:any[]=[];
 for(const c of classes.filter(c=>c.type==='regular'&&(!group||c.id===group))){
  const meetings=monthMeetings(c,month,classes,plans,exceptions),valid=meetings.filter(m=>!m.cancelled);
  for(const p of people.filter(p=>p.classIds?.includes(c.id))){
   const days=valid.map(m=>{const marks=(marksByPersonDay.get(p.id+'|'+m.day)||[]).filter(a=>m.sourceIds.includes(a.classId));const mark=marks.find(a=>a.status==='P')||marks.find(a=>a.status==='JF')||marks.find(a=>a.status==='F');return {...m,mark,status:mark?.status||(m.day>today?'previsto':'não lançada')}});
   const present=days.filter(d=>d.status==='P').length,justified=days.filter(d=>d.status==='JF').length,absent=days.filter(d=>d.status==='F').length,unmarked=days.filter(d=>d.status==='não lançada').length;
   out.push({personId:p.id,groupId:c.id,name:p.name,code:p.codeVps||p.codeBr||'',className:c.name,month,scheduled:meetings.length,cancelled:meetings.length-valid.length,expected:valid.length,elapsed:valid.filter(d=>d.day<=today).length,present,absent,justified,unmarked,percentage:valid.length?Math.round(present/valid.length*10000)/100:null,days});
  }
 }return out;
}
