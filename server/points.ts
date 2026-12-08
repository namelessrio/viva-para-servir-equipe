import type {Actor} from './policy';
export function pointPeriod(instant:Date){const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',hour:'numeric',hour12:false}).format(instant));return hour<12?'manhã':'tarde'}
export function pointDay(instant:Date){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo'}).format(instant)}
export function periodOfEvent(event:any){return event.period||pointPeriod(new Date(event.at))}
export function pointCount(record:any){return new Set((record.events||[]).filter((e:any)=>e.status==='in').map(periodOfEvent)).size}
export function appendPoint(actor:Actor,previous:any,status:string,instant=new Date()){
 const username=actor.username||actor.id;if(['daniel','marcio','bia'].includes(username))throw Error('Este perfil não registra ponto.');
 if(!['in','away'].includes(status))throw Error('Marcação inválida.');
 const day=pointDay(instant),period=pointPeriod(instant),events=previous?.events||[];
 if(previous&&(previous.userId!==actor.id&&previous.username!==username||previous.day!==day))throw Error('Ponto fora do acesso deste perfil.');
 const last=events.filter((e:any)=>periodOfEvent(e)===period).at(-1);if(last?.status==='in'||last?.status===status)return {unchanged:true,record:previous};
 return {unchanged:false,record:{...previous,id:previous?.id||actor.id+':'+day,userId:actor.id,username,name:actor.name,day,status,events:[...events,{status,period,at:instant.toISOString()}],updatedAt:instant.toISOString()}};
}
