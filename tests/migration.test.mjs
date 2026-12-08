import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {build} from 'esbuild';

await test('migration finalization supports D1 short LIKE limits and isolates the exact manifest',async()=>{
 const sql=new DatabaseSync(':memory:');
 for(const file of ['0000_small_bromley.sql','0001_tough_red_skull.sql'])sql.exec(await readFile('drizzle/'+file,'utf8'));
 const wrap=(query,args=[])=>({bind:(...v)=>wrap(query,v),async all(){if(/\bLIKE\b/i.test(query)&&args.some(v=>typeof v==='string'&&v.length>50))throw Error('LIKE or GLOB pattern too complex');return {results:sql.prepare(query).all(...args)}},async first(){return sql.prepare(query).get(...args)||null},async run(){return sql.prepare(query).run(...args)},query,args});
 const DB={prepare:q=>wrap(q),async batch(statements){return statements.map(s=>sql.prepare(s.query).run(...s.args))}};
 const digest='a'.repeat(64),counts={participants:0,classes:0,enrollments:0,attendance:0,users:0,points:0,letters:0,sponsors:0,photos:0,letterFiles:0};
 const manifest={parts:[{id:'0000'}],counts,sourceSha256:'source'};
 globalThis.__MIGRATION_TEST_ENV={DB,VPS_MIGRATION_MANIFEST_SHA:digest,BUCKET:{async get(){return {async json(){return manifest}}}}};
 const source=(await readFile('server/migration.ts','utf8')).replace("import {runtimeEnv as env} from './runtime-env';",'const env=globalThis.__MIGRATION_TEST_ENV;');
 const bundle=await build({stdin:{contents:source,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
 await mkdir('.sites-runtime/tests',{recursive:true});await writeFile('.sites-runtime/tests/migration.mjs',bundle.outputFiles[0].contents);
 const {migration}=await import('../.sites-runtime/tests/migration.mjs');
 const finish=()=>migration(new Request('https://test.invalid/api/vps2/migration?action=finish',{method:'POST',body:'{}'}));
 sql.prepare('INSERT INTO vps2_migration_parts VALUES(?,?,?)').run('b'.repeat(64)+':0000','hash','now');
 assert.equal((await finish()).status,409);
 sql.prepare('INSERT INTO vps2_migration_parts VALUES(?,?,?)').run(digest+':0000','hash','now');
 const result=await finish();assert.equal(result.status,200);assert.equal((await result.json()).ok,true);
 assert.equal(sql.prepare("SELECT value FROM vps2_settings WHERE id='migration_complete'").get().value,digest);
 sql.close();
});
