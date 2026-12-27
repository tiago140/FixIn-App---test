// Sistema (login e tabelas), Meta e arquivos de mentira. Só dados fictícios.
const http=require('http');const ped=[];const arq=new Map();let n=0;
const dia=(d,h='')=>new Date(Date.now()-3*36e5+d*864e5).toISOString().slice(0,10)+(h&&`T${h}:00-03:00`);
const prest={numero:'OS-0101',endereco:'Rua das Acácias, 45, Sorocaba'};
const T={
 profiles:(q)=>({id:'u',role:'master',subrole:null,nome_completo:'Adm Exemplo',email:'adm@exemplo.com',ativo:true,dono:!/semdono/.test(q),cliente_id:null}),
 clientes:[{id:'i1',nome_empresa:'Imobiliária Exemplo'},{id:'i2',nome_empresa:'Casa Modelo Imóveis'}],
 chamados:[{id:'c1',numero:'CH-0021',titulo:'Vazamento na cozinha',status:'aberto',telefone_digitos:'15988880001'}],
 leads_site:[],
 orcamentos:[{id:'o1',numero:'ORC-0342',endereco:'Rua das Acácias, 45, Sorocaba',status:'enviado',acompanhamentos:null},{id:'o2',numero:'ORC-0338',endereco:'Av. Central, 900, ap. 12, Sorocaba',status:'em_execucao',acompanhamentos:{etapa:'em_execucao'}}],
 cobrancas:[{id:'b1',valor:1850,vencimento:dia(-2),status:'vencida',lancamentos:{descricao:'Entrada ORC-0338'}}],
 prestadores:[{id:'p1',nome:'Diego Ramos',telefone:'(15) 98888-0077'}],
 visitas:[{id:'v1',endereco:'Rua das Acácias, 45, Sorocaba',data_hora:dia(1,'09:00'),status:'confirmada'},{id:'v2',endereco:'Rua do Porto, 210, Votorantim',data_hora:dia(1,'14:30'),status:'pendente'}],
 ordens_servico:[{id:'s1',...prest,status:'em_execucao',prazo_em:dia(3),token_fotos:'tkexemplo',token_expira:null},{id:'s2',numero:'OS-0104',endereco:'Av. Central, 900, ap. 12, Sorocaba',status:'enviada',prazo_em:null,token_fotos:null}],
 pagamentos_prestador:[{id:'g1',valor:780,data_pagamento:dia(-5),status:'confirmado',ordens_servico:{numero:'OS-0098',endereco:'Rua X'}}],
 orcamento_itens:[[320,110],[280,90],[420,150],[350,120],[390,160],[300,100]].map(([mo,ma])=>({servico:'Pintura de parede',descricao:'',mo,ma,orcamentos:{status:'aprovado'}})),
};
http.createServer((q,r)=>{const cs=[];q.on('data',d=>cs.push(d));q.on('end',()=>{const b=Buffer.concat(cs),u=q.url;
 const j=(x,s=200,t='application/json')=>{r.writeHead(s,{'content-type':t,'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'});r.end(Buffer.isBuffer(x)?x:JSON.stringify(x))};
 const quem=()=>{try{return JSON.parse(Buffer.from((q.headers.authorization||'').slice(7).split('.')[1],'base64url'))}catch{return null}};
 if(q.method==='OPTIONS')return j({});
 if(u==='/_pedidos')return j(ped);
 if(u.includes('/rpc/is_master')){const t=quem();return t?j(t.master===true):j({},401)}
 if(u.includes('/auth/v1/user')){const t=quem();return t?.email?j({id:'u',aud:'authenticated',email:t.email,app_metadata:{},factors:t.duas?[{id:'f',factor_type:'totp',status:'verified'}]:[]}):j({},401)}
 if(u.startsWith('/graph/')){ if(u.endsWith('/messages')){ped.push(JSON.parse(b));return j({messages:[{id:'wamid.e'+(++n)}]})} if(u.endsWith('/media')){ped.push({media:b.length});return j({id:'M1'})} if(u.endsWith('/message_templates')){ped.push(JSON.parse(b));return j({id:'1'})} return j({url:'http://127.0.0.1:5301/midia',mime_type:'image/png',file_size:100})}
 if(u==='/midia')return j(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'),200,'image/png');
 if(u.startsWith('/storage/v1/object/sign/')){const c=u.replace('/storage/v1/object/sign/','');if(q.method==='POST')return j({signedURL:'/object/sign/'+c+'?token=x'});return j(arq.get(c.split('?')[0])||{},200,'image/png')}
 if(u.startsWith('/storage/v1/object/')){const c=u.replace('/storage/v1/object/','');if(q.method==='POST'){arq.set(c,b);return j({})}return arq.has(c)?j(arq.get(c),200,'application/octet-stream'):j({},404)}
 const t=T[u.split('/rest/v1/')[1]?.split('?')[0]];j(typeof t==='function'?t(u):t||[])})}).listen(5301);
