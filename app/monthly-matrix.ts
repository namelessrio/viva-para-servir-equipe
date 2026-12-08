type Row = Record<string, any>;
export function matrixRows(rows:Row[]) {
 const dates = [...new Set<string>(rows.flatMap(row => row.days.map((cell:Row) => cell.day)))].sort();
 return rows.map(row => {
  const marks = new Map(row.days.map((cell:Row) => [cell.day,cell.status]));
  return {Turma:row.className, turma_id:row.groupId, codigo:row.code, Participante:row.name, Previstos:row.expected,
   ...Object.fromEntries(dates.map(day=>[day,marks.has(day)?({previsto:'Previsto','não lançada':'—'}[String(marks.get(day))]||marks.get(day)):''])),
   Presenças:row.present, Faltas:row.absent, Justificadas:row.justified, 'Frequência (%)':row.percentage??''};
 });
}
export function matrixChanges(input:Row[], current:Row[], today:string) {
 if (!input.some(row=>'turma_id' in row)) return input;
 const index=new Map(current.map(row=>[row.groupId+'|'+row.code,row]));
 const changes:Row[]=[];
 for(const row of input){
  const person=index.get(row.turma_id+'|'+row.codigo);
  if(!person || !row.codigo) throw Error('Participante ou turma fora do relatório selecionado.');
  for(const [day,value] of Object.entries(row)){
   if(!/^\d{4}-\d{2}-\d{2}$/.test(day))continue;
   const status=String(value).trim().toUpperCase();
   if(['','—','PREVISTO'].includes(status))continue;
   const cell=person.days.find((d:Row)=>d.day===day);
   if(!cell || day>today || !['F','P','JF'].includes(status))throw Error('Confira a marcação de '+row.Participante+' em '+day+'.');
   if(status===cell.status)continue;
   changes.push({codigo:row.codigo,turma:cell.mark?.classId||person.groupId,data:day,presenca:status,justificativa:row['Justificativa '+day]||cell.mark?.reason||''});
  }
 }
 if(!changes.length)throw Error('A planilha já corresponde ao relatório. Nenhuma alteração encontrada.');
 return changes;
}
