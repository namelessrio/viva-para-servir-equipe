import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
const result=await build({entryPoints:['app/monthly-matrix.ts'],bundle:true,write:false,format:'esm'});
const {matrixRows,matrixChanges}=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
test('monthly Excel preserves distinct class dates and imports only edited marks on valid meetings',()=>{
 const rows=[{name:'Ana',code:'VPS1',groupId:'A',className:'Turma A',expected:1,days:[{day:'2026-11-06',status:'F',mark:{classId:'A'}}]},{name:'Beto',code:'VPS2',groupId:'D',className:'Turma D',expected:1,days:[{day:'2026-11-04',status:'P',mark:{classId:'jiu-sex'}}]}];
 const grid=matrixRows(rows);
 assert.deepEqual(Object.keys(grid[0]),Object.keys(grid[1]));
 assert.equal(grid[0]['2026-11-04'],'');
 grid[0]['2026-11-06']='P';
 assert.deepEqual(matrixChanges(grid,rows,'2026-11-19'),[{codigo:'VPS1',turma:'A',data:'2026-11-06',presenca:'P',justificativa:''}]);
 grid[1]['2026-11-06']='F';
 assert.throws(()=>matrixChanges(grid,rows,'2026-11-19'),/marcação/);
});
