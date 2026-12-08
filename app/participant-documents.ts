import {termModel,termActivityItem} from './term-model';
import {download,escapeHTML} from './spreadsheets';
export async function textPdf(title:string,lines:string[],filename:string){
 const {PDFDocument,StandardFonts,rgb}=await import('pdf-lib');const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold);let page=pdf.addPage([595.28,841.89]),y=790;
 const clean=(s:any)=>String(s??'').replaceAll('☐','[ ]').replace(/[^\u0020-\u007e\u00a0-\u00ff\n]/g,' ');
 const logo=await pdf.embedPng(await (await fetch('/vps-logo.png')).arrayBuffer());page.drawImage(logo,{x:45,y:747,width:55,height:55});page.drawText(clean(title).slice(0,65),{x:115,y:772,size:16,font:bold,color:rgb(.32,.16,.5)});y=721;
 function line(text:string){if(y<55){page=pdf.addPage([595.28,841.89]);y=790}page.drawText(clean(text),{x:45,y,size:10,font});y-=16}
 for(const paragraph of lines){let current='';for(let word of clean(paragraph).split(/\s+/)){while(font.widthOfTextAtSize(word,10)>500){if(current){line(current);current=''}line(word.slice(0,70));word=word.slice(70)}if(font.widthOfTextAtSize(current+' '+word,10)>500&&current){line(current);current=word}else current=[current,word].filter(Boolean).join(' ')}line(current);y-=6}
 pdf.setTitle(title);download(await pdf.save(),filename+'.pdf','application/pdf');
}
export function authorizationHTML(p:any,classes:any[],today:string){
 const groups=classes.filter(c=>p.classIds?.includes(c.id)),code=p.codeVps||p.codeBr||p.id;
 const replacements:Record<string,string>={CODE:code,NAME:p.name,BIRTH:p.birth?p.birth.split('-').reverse().join('/'):'________________',GUARDIAN:p.guardian||p.mother||p.father||'________________',PHONE:p.phone||'________________',ADDRESS:p.address||'________________',CPF:p.cpf||'________________',SPORTS:groups.filter(c=>/futebol|jiu/i.test(c.name)).map(c=>c.name).join(', ')||'________________',ISSUE_DATE:today.split('-').reverse().join('/')};
 let html=termModel.replaceAll('{{ACTIVITY_ITEMS}}',groups.map(c=>termActivityItem.replaceAll('{{ACTIVITY}}',escapeHTML(c.name+' · '+(c.schedule||'Horário a confirmar')))).join(''));
 for(const [key,value]of Object.entries(replacements))html=html.replaceAll('{{'+key+'}}',escapeHTML(value));return html;
}
export async function downloadAuthorization(p:any,classes:any[],today:string,format='pdf'){
 const html=authorizationHTML(p,classes,today),name='Termo-'+(p.codeVps||p.codeBr||p.id);
 if(format==='word'){download(html,name+'.doc','application/msword');return}
 const doc=new DOMParser().parseFromString(html,'text/html');const lines=Array.from(doc.body.querySelectorAll('p,li')).map(n=>(n.textContent||'').replace(/\s+/g,' ').trim()).filter(Boolean);await textPdf('Termo de participação e autorização',lines,name);
}
export async function downloadParticipantSchedule(p:any,classes:any[]){
 const groups=classes.filter(c=>p.classIds?.includes(c.id)),lines=[p.name,'Código: '+(p.codeVps||p.codeBr||'Não informado'),...groups.flatMap(c=>[c.name+' · '+c.teacher,c.schedule||'Horário a confirmar',c.location?'Local: '+c.location:''])];
 if(groups.some(c=>c.type==='regular'))lines.push('Domingo · Escola Bíblica Dominical · todas as turmas regulares. Horário a confirmar com a equipe.');
 await textPdf('Horário individual do participante',lines.filter(Boolean),'Horario-'+(p.codeVps||p.codeBr||p.id));
}
