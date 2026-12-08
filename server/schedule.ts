import source from '../data/horario-2026-11-19.json';
export const scheduleSource=source;
export const scheduleNotes=['A planilha repete música na sexta às 8h em F10 e F14. As duas referências foram preservadas em uma atividade, sem duplicar matrículas ou chamadas.','A planilha usa Janine em D25 e Janini em E24/G22. As grafias originais permanecem nas referências.','O arquivo não informa duração, vigência, capacidade ou novas matrículas. Esses dados não são inferidos.','Turmas ausentes da planilha não são excluídas automaticamente. Atendimentos no lar e históricos permanecem preservados.'];
const entry=(day:number,time:string,activity:string,teacher:string,cells:string[],classIds:string[]=[])=>({day,time,activity,teacher,cells,classIds});
export const sessions=[
 entry(4,'08:00','Informática','Jorge',['E7'],['informatica-qui8']),
 entry(5,'08:00','Sala normal · A e B','Nalvinha',['F7'],['A','B']),
 entry(5,'08:00','Oficina de música','Daniel',['F10','F14'],['musica-manha']),
 entry(6,'06:30','Futebol · F, G e H','Daniel',['G7'],['futebol']),
 entry(6,'08:00','Sala normal · A e B','Nalvinha e Vitória',['G11'],['A','B']),
 entry(6,'08:00','Sala normal · C','Natália',['G15'],['C']),
 entry(0,'','EBD · todas as turmas','Não informado',['H7'],['A','B','C','D','E','F','G','H']),
 entry(3,'14:00','Sala normal · C','Natália',['D19'],['C']),
 entry(3,'14:00','Jiu-jitsu · D e E','Jailson · Nana / Janine (turmas)',['D22','D25'],['jiu-sex']),
 entry(3,'14:00','Letramento','Celiane',['D28'],['portugues-qua']),
 entry(4,'14:00','Sala normal · F','Vitória',['E19'],['F']),
 entry(4,'14:00','Sala normal · G','Janini',['E24'],['G']),
 entry(4,'14:00','Sala normal · H','Nana',['E29'],['H']),
 entry(5,'14:00','Letramento','Celiane',['F19'],['portugues-sex']),
 entry(5,'14:00','Oficina de música','Daniel',['F22'],['musica-tarde']),
 entry(5,'15:30','Oficina de inglês','Daniel',['F25'],['ingles-qua']),
 entry(6,'14:00','Sala normal · D','Nana',['G19'],['D']),
 entry(6,'14:00','Sala normal · E','Janini',['G22'],['E']),
 entry(6,'14:00','Jiu-jitsu · F e G','Neto',['G25'],['jiu-sab14']),
 entry(6,'15:00','Jiu-jitsu · H','Cauê',['G28'],['jiu-sab1530']),
 entry(2,'18:00','Inglês · adolescentes e jovens','Daniel',['C34'],['ingles-ter']),
 entry(3,'18:00','Jiu-jitsu · adolescentes e jovens','Albenis',['D34'],['jiu-qua'])
];
const make=(id:string,name:string,type:string,teacher:string,teacherId:string,program='BR')=>{const items=sessions.filter(s=>s.classIds.includes(id)&&s.activity.indexOf('EBD')<0);return {id,name,type,teacher,teacherId,program,capacity:0,schedule:items.map(s=>['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'][s.day]+' · '+s.time.replace(':','h')+' · '+s.teacher).join(' / '),sessions:items,scheduleSource:source.sha256,scheduleReceived:source.received,capacityUnspecified:true}};
export const scheduledClasses=[
 make('A','Turma A','regular','Nalvinha e Vitória','elinalva'),make('B','Turma B','regular','Nalvinha e Vitória','elinalva'),make('C','Turma C','regular','Natália','nataliapinheiro'),make('D','Turma D','regular','Nana','mariaanatalia'),make('E','Turma E','regular','Janini','janini'),make('F','Turma F','regular','Vitória','vitoria'),make('G','Turma G','regular','Janini','janini'),make('H','Turma H','regular','Nana','mariaanatalia'),
 make('informatica-qui8','Informática','oficina','Jorge','jorge','VPS'),make('musica-manha','Música · manhã','oficina','Daniel','daniel','VPS'),make('musica-tarde','Música · tarde','oficina','Daniel','daniel','VPS'),make('portugues-qua','Letramento · quarta','oficina','Celiane','celiane','VPS'),make('portugues-sex','Letramento · sexta','oficina','Celiane','celiane','VPS'),make('ingles-qua','Inglês · sexta à tarde','oficina','Daniel','daniel','VPS'),make('ingles-ter','Inglês · adolescentes e jovens','oficina','Daniel','daniel','VPS'),make('jiu-qua','Jiu-jitsu · adolescentes e jovens','oficina','Albenis','albenis','VPS'),make('futebol','Futebol · F, G e H','oficina','Daniel','daniel'),make('jiu-sex','Jiu-jitsu · D e E','regular_jiu','Jailson','jailson'),make('jiu-sab14','Jiu-jitsu · F e G','regular_jiu','Neto','neto'),make('jiu-sab1530','Jiu-jitsu · H','regular_jiu','Cauê','caue')
];
export const staff=source.cells.filter(c=>Number(c.cell.match(/\d+/)?.[0])>=45);
