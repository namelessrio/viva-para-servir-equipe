import {isDirector,type Actor} from './policy';
export function checkWorkshopChange(u:Actor,p:any,classes:any[],fromId:string,toId:string){
 if(!p||p.archived)throw Error('Participante não encontrado.');
 if(!isDirector(u)&&u.role!=='professor')throw Error('Somente a direção e os professores podem alterar vínculos de oficinas.');
 if(!fromId&&(!isDirector(u)||!toId))throw Error('Informe o vínculo que deseja alterar.');
 const from=classes.find(c=>c.id===fromId),to=toId?classes.find(c=>c.id===toId):null;
 if(fromId&&(!from||!isDirector(u)&&!['oficina','regular_jiu'].includes(from.type)))throw Error('Escolha uma oficina de origem.');
 if(fromId&&!p.classIds?.includes(fromId))throw Error('O participante já não está nesta oficina.');
 if(toId&&(!to||!isDirector(u)&&!['oficina','regular_jiu'].includes(to.type)||toId===fromId||p.classIds.includes(toId)))throw Error('Escolha outra oficina em que o participante ainda não esteja matriculado.');
 if(!isDirector(u)&&(!u.groups.includes(fromId)||toId&&!u.groups.includes(toId)))throw Error('Você só pode remover ou transferir entre oficinas que leciona.');
 if(to?.capacity>0&&classes.find(c=>c.id===toId)?.full)throw Error('A oficina de destino está sem vagas.');
 return {...p,classIds:[...p.classIds.filter((id:string)=>id!==fromId),...(toId?[toId]:[])]};
}
