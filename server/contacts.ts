export function normalizedPhones(value:any){
 const source=Array.isArray(value)?value.join(';'):String(value||'');
 return [...new Set(source.split(/\s*(?:;|\||\/|\n|\bou\b)\s*/i).filter(Boolean).map(raw=>{let digits=raw.replace(/\D/g,'');if(!raw.trim().startsWith('+')&&[10,11].includes(digits.length))digits='55'+digits;return digits.length>=10&&digits.length<=15?{raw:raw.trim(),number:'+'+digits,valid:true}:{raw:raw.trim(),number:'',valid:false}}).map(p=>JSON.stringify(p)))].map(s=>JSON.parse(s));
}
export function contactRows(people:any[],classes:any[],group=''){
 return people.filter(p=>!group||p.classIds?.includes(group)).flatMap(p=>{
  const phones=normalizedPhones(p.phone),base={personId:p.id,name:p.name,code:p.codeVps||p.codeBr||'',guardian:p.guardian||p.mother||p.father||'',mother:p.mother||'',father:p.father||'',status:p.status,programs:p.programs||[],classIds:p.classIds||[],classes:(p.classIds||[]).map((id:string)=>classes.find(c=>c.id===id)?.name||id).join(' | ')};
  return phones.length?phones.map(phone=>({...base,phone:phone.number,rawPhone:phone.raw,valid:phone.valid})):[{...base,phone:'',rawPhone:'',valid:false}];
 });
}
