import {readFile,writeFile,mkdir,copyFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import path from 'node:path';
const [backupPath,fileIndexPath,out]=process.argv.slice(2);if(!out)throw Error('Informe backup, índice de anexos e pasta de saída.');
await mkdir(out,{recursive:true,mode:0o700});const source=await readFile(backupPath),backup=JSON.parse(source),files=JSON.parse(await readFile(fileIndexPath,'utf8'));
const modulePath=path.join(out,'projector.mjs');await build({entryPoints:['server/legacy-projector.ts'],bundle:true,platform:'node',format:'esm',outfile:modulePath});const {projectLegacy}=await import('file://'+path.resolve(modulePath));const plan=projectLegacy(backup);if(plan.issues.length)throw Error(plan.issues.length+' referências precisam de conferência.');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex'),parts=[];
async function part(type,bytes,metadata={}){const id=String(parts.length).padStart(4,'0'),file=id+'.part';await writeFile(path.join(out,file),bytes,{mode:0o600});parts.push({id,type,sha256:digest(bytes),bytes:bytes.length,file,...metadata})}
await part('snapshot',source);
async function chunks(type,rows){let batch=[],length=2;for(const row of rows){const size=Buffer.byteLength(JSON.stringify(row))+1;if(batch.length>=75||length+size>450000){await part(type,Buffer.from(JSON.stringify(batch)),{count:batch.length});batch=[];length=2}batch.push(row);length+=size}if(batch.length)await part(type,Buffer.from(JSON.stringify(batch)),{count:batch.length})}
await chunks('entities',plan.entities);await chunks('legacy',plan.legacy);await chunks('audit',plan.audit);
for(const photo of plan.photos){await part('blob',Buffer.from(photo.base64,'base64'),{fileId:photo.id,kind:'people',recordId:photo.personId,mime:photo.mime,name:photo.name})}
for(const f of plan.attachments){let bytes;if(f.inline){const m=f.inline.match(/^data:([^;]+);base64,([\s\S]+)$/);if(!m)throw Error('Anexo inline inválido.');bytes=Buffer.from(m[2],'base64')}else{const local=files.find(x=>x.id===f.id);if(!local)throw Error('Anexo não copiado: '+f.id);bytes=await readFile(local.path)}if(f.size&&f.size!==bytes.length)throw Error('Tamanho de anexo divergente: '+f.id);await part('blob',bytes,{fileId:f.id,kind:f.kind,recordId:f.recordId,mime:f.mime||'application/pdf',name:f.name})}
const manifest={version:1,sourceProject:'appgprj_6ab42b87f3a8819192c39079e939fb56',sourceSha256:digest(source),sourceExportedAt:backup.exportedAt,preparedAt:new Date().toISOString(),counts:plan.counts,parts};const encoded=Buffer.from(JSON.stringify(manifest));await writeFile(path.join(out,'manifest.json'),encoded,{mode:0o600});await writeFile(path.join(out,'manifest.sha256'),digest(encoded),{mode:0o600});console.log(JSON.stringify({manifestSha256:digest(encoded),counts:manifest.counts,parts:parts.length,issues:plan.issues.length}));
