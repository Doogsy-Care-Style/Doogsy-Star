/* Doogsy Gestión · modo prueba.
   Imita la base de datos de Supabase dentro del navegador (localStorage) para probar todo
   el programa con datos de ejemplo antes de conectarlo a la base de datos real. */
(function(){
const KEY='doogsy-demo-v4';
const BASE=(document.currentScript&&document.currentScript.src||location.href).replace(/[^/]*$/,'');
const uid=()=>crypto.randomUUID();
const iso=d=>new Date(d).toISOString();
let D=null;
let LAST='';
const save=()=>{try{LAST=JSON.stringify(D);localStorage.setItem(KEY,LAST)}catch(e){}};
// si otra pestaña (la app de clientes o Gestión) ha cambiado los datos de prueba, se recogen antes de cada consulta
const sync=()=>{try{const raw=localStorage.getItem(KEY);if(raw&&raw!==LAST){D=JSON.parse(raw);LAST=raw}}catch(e){}};
async function sha256(s){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('').toUpperCase()}
const pad=n=>String(n).padStart(2,'0');
function madrid(d){const s=d.toLocaleString('sv-SE',{timeZone:'Europe/Madrid'}).replace(' ','T');const off=-Math.round((new Date(d.toLocaleString('en-US',{timeZone:'UTC'}))-new Date(d.toLocaleString('en-US',{timeZone:'Europe/Madrid'})))/60000);const sg=off>=0?'+':'-',a=Math.abs(off);return s+sg+pad(Math.floor(a/60))+':'+pad(a%60)}
const f2=n=>(Math.round(n*100)/100).toFixed(2);

let ME_ID='st-admin';
async function emitir(p,when){
  const me=D.staff.find(s=>s.id===ME_ID);const e=D.empresa[0];
  if(!e.nif||!e.razon)throw new Error('Faltan la razón social y el NIF de la empresa (Ajustes)');
  if(!(p.lineas||[]).length)throw new Error('El ticket no tiene líneas');
  let signo=1,tipo,serie;const now=when?new Date(when):new Date(),Y=now.getFullYear();
  if(p.rectifica_id){const o=D.facturas.find(f=>f.id===p.rectifica_id);if(!o)throw new Error('Factura original no encontrada');signo=-1;tipo=['F1','R1'].includes(o.tipo)?'R1':'R5';serie='R'+Y}
  else if(p.completa){if(!p.cliente_nif||!p.cliente_nombre)throw new Error('La factura completa necesita nombre y NIF del cliente');tipo='F1';serie='F'+Y}
  else{tipo='F2';serie='T'+Y}
  let tot=0,tb=0;const des={},ln=[];
  for(const l of p.lineas){const imp=Math.round(signo*Math.abs(+l.cantidad)*(+l.precio)*(1-(+l.dto||0)/100)*100)/100,base=Math.round(imp/(1+(+l.iva)/100)*100)/100,k=String(+l.iva);
    des[k]={iva:+l.iva,base:(des[k]?.base||0)+base,cuota:(des[k]?.cuota||0)+(imp-base)};
    ln.push({tipo:l.tipo,ref_id:l.ref_id||null,nombre:l.nombre,cantidad:signo*Math.abs(+l.cantidad),precio:+l.precio,iva:+l.iva,dto:+l.dto||0,importe:imp,star:l.star||null});tot+=imp;tb+=base}
  tot=Math.round(tot*100)/100;tb=Math.round(tb*100)/100;
  const pag=(p.pagos||[]).reduce((a,x)=>a+(+x.importe),0);if(Math.round(pag*100)!==Math.round(tot*100))throw new Error(`Los pagos (${f2(pag)}) no suman el total (${f2(tot)})`);
  const num=Math.max(0,...D.facturas.filter(f=>f.serie===serie).map(f=>f.numero))+1,numc=serie+'-'+String(num).padStart(6,'0');
  const prev=D.facturas.length?D.facturas[D.facturas.length-1].huella:'';
  const fh=madrid(now),fexp=`${pad(now.getDate())}-${pad(now.getMonth()+1)}-${Y}`;
  const cad=`IDEmisorFactura=${e.nif.toUpperCase()}&NumSerieFactura=${numc}&FechaExpedicionFactura=${fexp}&TipoFactura=${tipo}&CuotaTotal=${f2(tot-tb)}&ImporteTotal=${f2(tot)}&Huella=${prev}&FechaHoraHusoGenRegistro=${fh}`;
  const f={id:uid(),serie,numero:num,num_completo:numc,tipo,fecha:iso(now),cliente_id:p.cliente_id||null,cliente_nombre:p.cliente_nombre||'',cliente_nif:(p.cliente_nif||'').toUpperCase(),cliente_dir:p.cliente_dir||'',lineas:ln,desglose:des,base_total:tb,cuota_total:Math.round((tot-tb)*100)/100,total:tot,pagos:p.pagos||[],staff_id:me?me.id:null,cita_id:p.cita_id||null,rectifica_id:p.rectifica_id||null,emisor_nif:e.nif.toUpperCase(),emisor_razon:e.razon,fecha_hora_huso:fh,huella_anterior:prev,huella:await sha256(cad),cadena:cad,qr_url:`https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR?nif=${e.nif.toUpperCase()}&numserie=${numc.replace('-','%2D')}&fecha=${fexp}&importe=${f2(tot)}`,estado_aeat:'no_enviado',created_at:iso(now)};
  D.facturas.push(f);
  for(const l of ln)if(l.tipo==='producto'&&l.ref_id){const pr=D.productos.find(x=>x.id===l.ref_id);if(pr&&pr.controla_stock)pr.stock=Math.round((pr.stock-l.cantidad)*1000)/1000;D.stock_movs.push({id:uid(),producto_id:l.ref_id,cantidad:-l.cantidad,motivo:signo<0?'devolucion':'venta',ref:numc,staff_id:f.staff_id,created_at:iso(now)})}
  if(f.cita_id){const c=D.citas.find(x=>x.id===f.cita_id);if(c){c.factura_id=f.id;if(['pendiente','confirmada','en_curso'].includes(c.estado))c.estado='terminada'}}
  save();return f}

class Q{
  constructor(t){this.t=t;this.f=[];this.op='select';this.os=[];this.lim=null;this.one=0;this.ret=false;this.cnt=null}
  select(c,o){if(this.op!=='select')this.ret=true;if(o&&o.count)this.cnt=1;if(o&&o.head)this.head=1;return this}
  eq(k,v){this.f.push(r=>String(r[k])===String(v));return this}
  neq(k,v){this.f.push(r=>String(r[k])!==String(v));return this}
  gte(k,v){this.f.push(r=>r[k]!=null&&String(r[k])>=String(v));return this}
  lte(k,v){this.f.push(r=>r[k]!=null&&String(r[k])<=String(v));return this}
  gt(k,v){this.f.push(r=>r[k]!=null&&String(r[k])>String(v));return this}
  lt(k,v){this.f.push(r=>r[k]!=null&&String(r[k])<String(v));return this}
  in(k,a){this.f.push(r=>a.map(String).includes(String(r[k])));return this}
  is(k,v){this.f.push(r=>v===null?r[k]==null:r[k]===v);return this}
  not(k,op,v){if(op==='in'){const a=String(v).replace(/[()"]/g,'').split(',');this.f.push(r=>!a.includes(String(r[k])))}else if(op==='is')this.f.push(r=>r[k]!=null);return this}
  order(k,o){this.os.push([k,!(o&&o.ascending===false)]);return this}
  limit(n){this.lim=n;return this}
  maybeSingle(){this.one=1;return this}
  single(){this.one=2;return this}
  insert(x){this.op='insert';this.rows=[].concat(x);return this}
  upsert(x){this.op='upsert';this.rows=[].concat(x);return this}
  update(x){this.op='update';this.patch=x;return this}
  delete(){this.op='delete';return this}
  then(a,b){return Promise.resolve().then(()=>this.run()).then(a,b)}
  run(){sync();
    const T=D[this.t]||(D[this.t]=[]);const m=r=>this.f.every(fn=>fn(r));let out;
    if(this.t==='facturas'&&(this.op==='update'||this.op==='delete'))return {data:null,error:{message:'Las facturas no se pueden modificar ni borrar. Haz una factura rectificativa.'}};
    if(this.op==='select'){out=T.filter(m);for(const [k,asc] of [...this.os].reverse())out.sort((x,y)=>{const a=x[k],b=y[k];if(a==null&&b==null)return 0;if(a==null)return 1;if(b==null)return -1;return (typeof a==='number'&&typeof b==='number'?a-b:String(a).localeCompare(String(b),'es'))*(asc?1:-1)});
      const count=out.length;if(this.lim!=null)out=out.slice(0,this.lim);out=out.map(r=>JSON.parse(JSON.stringify(r)));
      if(this.one){if(!out.length)return this.one===2?{data:null,error:{message:'No encontrado'}}:{data:null,error:null};return {data:out[0],error:null}}
      return {data:this.head?null:out,error:null,count,status:200}}
    if(this.op==='insert'||this.op==='upsert'){out=[];for(const r0 of this.rows){const r={id:uid(),created_at:iso(new Date()),...r0};if(this.op==='upsert'){const i=T.findIndex(x=>r0.clave!=null?x.clave===r0.clave:x.id===r.id);if(i>=0){Object.assign(T[i],r0);out.push(T[i]);continue}}T.push(r);out.push(r)}save();
      const o=JSON.parse(JSON.stringify(out));return {data:this.ret?(this.one?o[0]:o):null,error:null}}
    if(this.op==='update'){out=T.filter(m);out.forEach(r=>Object.assign(r,this.patch));save();return {data:this.ret?JSON.parse(JSON.stringify(this.one?out[0]:out)):null,error:null}}
    if(this.op==='delete'){D[this.t]=T.filter(r=>!m(r));save();return {data:null,error:null}}
  }
}

function seed(){
  const today=new Date();today.setHours(0,0,0,0);const at=(dd,h,mi=0)=>{const d=new Date(today);d.setDate(d.getDate()+dd);d.setHours(h,mi,0,0);return d};
  const staff=[{id:'st-admin',user_id:'u-admin',email:'compras@doogsy.com',nombre:'David',rol:'admin',color:'#3F6A63',agenda:false,activo:true,orden:0},
    {id:'st-laura',user_id:'u-laura',email:'laura@doogsy.com',nombre:'Laura',rol:'peluqueria',color:'#B9733F',agenda:true,activo:true,orden:1},
    {id:'st-marta',user_id:'u-marta',email:'marta@doogsy.com',nombre:'Marta',rol:'peluqueria',color:'#7C6BB0',agenda:true,activo:true,orden:2},
    {id:'st-vet',user_id:'u-vet',email:'veterinario@doogsy.com',nombre:'Dr. Pablo',rol:'veterinario',color:'#3E8E7E',agenda:true,activo:true,orden:3},
    {id:'st-most',user_id:'u-most',email:'tienda@doogsy.com',nombre:'Carmen',rol:'mostrador',color:'#C0587A',agenda:false,activo:true,orden:4}];
  const S=(n,c,d,p,o)=>({id:uid(),nombre:n,categoria:c,duracion:d,precio:p,iva:21,activo:true,orden:o});
  const servicios=[S('Baño · pequeño (hasta 10 kg)','peluqueria',60,20,1),S('Baño · mediano (10-25 kg)','peluqueria',75,25,2),S('Baño · grande (25-40 kg)','peluqueria',90,30,3),S('Baño · gigante (+40 kg)','peluqueria',120,35,4),
    S('Baño + corte · pequeño','peluqueria',90,45,5),S('Baño + corte · mediano','peluqueria',120,55,6),S('Baño + corte · grande','peluqueria',150,65,7),S('Baño + corte · gigante','peluqueria',180,75,8),
    S('Deslanado','peluqueria',60,15,9),S('Corte de uñas','peluqueria',15,8,10),S('Limpieza de oídos','peluqueria',15,6,11),
    S('Consulta veterinaria','veterinaria',30,35,20),S('Vacuna de la rabia','veterinaria',15,35,21),S('Vacuna polivalente','veterinaria',15,40,22),S('Revisión','veterinaria',20,25,23),S('Desparasitación interna','veterinaria',10,12,24)];
  const N=[['Ana','Pérez','600111222','Perri','Caniche',5,'rizado'],['Luis','García','611222333','Toby','Golden Retriever',30,'largo'],['Marta','López','622333444','Luna','Shih Tzu',6,'largo'],['Javier','Martínez','633444555','Rocky','Bulldog francés',12,'corto'],
    ['Lucía','Sánchez','644555666','Nala','Yorkshire',3,'largo'],['Pedro','Romero','655666777','Max','Pastor alemán',35,'largo'],['Elena','Navarro','666777888','Coco','Bichón maltés',4,'rizado'],['Carlos','Ruiz','677888999','Thor','Husky',25,'especial'],
    ['Sara','Díaz','688999000','Kira','Border Collie',18,'largo'],['Pablo','Moreno','699000111','Bruno','Labrador',32,'corto'],['Isabel','Jiménez','610101010','Lola','Cocker',13,'largo'],['Andrés','Hernández','620202020','Simba','Gato común',4.5,'corto']];
  const clientes=[],mascotas=[];
  N.forEach((n,i)=>{const c={id:uid(),nombre:n[0],apellidos:n[1],tel:n[2],email:n[0].toLowerCase()+'@ejemplo.com',dni:'',direccion:'',cp:'30500',ciudad:'Molina de Segura',notas:'',whatsapp:true,star_sub:i<3?'demo-star-'+i:null,origen:'demo',created_at:iso(at(-40+i*3,10))};clientes.push(c);
    mascotas.push({id:uid(),cliente_id:c.id,nombre:n[3],especie:n[4]==='Gato común'?'gato':'perro',raza:n[4],sexo:i%2?'macho':'hembra',nacimiento:`${2016+i%8}-0${1+i%9}-1${i%9}`,peso:n[5],pelo:n[6],chip:'',esterilizado:i%3===0,alergias:i===2?'Pollo':'',comportamiento:i===3?'Nervioso con el secador':'',notas:'',activo:true,created_at:c.created_at})});
  const sv=n=>servicios.find(s=>s.nombre.startsWith(n)),mk=(dd,h,mi,pi,st,svs,estado)=>{const p=mascotas[pi],ss=svs.map(sv);const ini=at(dd,h,mi);const dur=ss.reduce((a,s)=>a+s.duracion,0);
    return {id:uid(),cliente_id:p.cliente_id,mascota_id:p.id,staff_id:st,inicio:iso(ini),fin:iso(new Date(ini.getTime()+dur*60000)),servicios:ss.map(s=>({id:s.id,nombre:s.nombre,precio:s.precio,duracion:s.duracion,categoria:s.categoria})),precio:ss.reduce((a,s)=>a+s.precio,0),estado,notas:'',star:pi<3&&ss[0].categoria==='peluqueria',created_at:iso(at(dd-3,10))}};
  const citas=[mk(0,9,0,0,'st-laura',['Baño + corte · pequeño'],'terminada'),mk(0,10,30,2,'st-laura',['Baño · pequeño','Corte de uñas'],'en_curso'),mk(0,13,0,6,'st-laura',['Baño + corte · pequeño'],'confirmada'),
    mk(0,9,30,1,'st-marta',['Baño · grande','Deslanado'],'terminada'),mk(0,12,0,5,'st-marta',['Baño · grande'],'pendiente'),mk(0,16,30,7,'st-marta',['Baño · mediano','Deslanado'],'pendiente'),
    mk(0,10,0,3,'st-vet',['Consulta veterinaria'],'terminada'),mk(0,11,0,9,'st-vet',['Vacuna de la rabia'],'confirmada'),mk(0,17,0,11,'st-vet',['Revisión'],'pendiente'),
    mk(1,10,0,4,'st-laura',['Baño + corte · pequeño'],'pendiente'),mk(1,11,0,8,'st-marta',['Baño · mediano'],'pendiente'),mk(1,12,0,10,'st-vet',['Consulta veterinaria'],'pendiente')];
  return {staff,clientes,mascotas,servicios,citas,productos:[],stock_movs:[],facturas:[],caja_cierres:[],vet_registros:[],pedidos:[],
    empresa:[{id:1,razon:'Doogsy Care Style (datos de prueba)',nif:'B00000000',direccion:'Molina de Segura, Murcia',cp:'30500',ciudad:'Molina de Segura',tel:'',email:'compras@doogsy.com',pie_ticket:'Gracias por cuidar de tu peludito con Doogsy',verifactu:false}],
    subs:[0,1,2].map(i=>({id:'demo-star-'+i,data:{dog:N[i][3],planName:['Star Plus','Star','Star Premium'][i],cuota:[29.9,24.9,52.9][i],pay:'activo',status:'activa',baths:[6,4,7][i],cuts:[1,0,2][i],autowash:[2,1,4][i],vacInc:true,brand:['Gosbi Grain Free','Amity','Gosbi Grain Free'][i],variety:['Adult Mini Fish with Lamb','Premium Lamb & Rice','Adult Mini Light'][i],kg:[7,15,2][i],bagDays:[87,40,22][i],start:iso(at(-[120,75,200][i],10)).slice(0,10)}}))};
}

// completa las suscripciones de prueba con lo que necesita el cálculo de avisos (pienso cada X días, vacuna, desparasitación, Seresto)
function enrichSubs(){const t=new Date();t.setHours(12,0,0,0);const day=n=>{const x=new Date(t);x.setDate(x.getDate()+n);return `${x.getFullYear()}-${pad(x.getMonth()+1)}-${pad(x.getDate())}`};
  (D.subs||[]).forEach((r,i)=>{const d=r.data;if(d.days&&d.owner)return;const c=D.clientes.find(x=>x.star_sub===r.id)||{};
    const days=+d.bagDays||[87,40,22][i%3];
    const pet=D.mascotas.find(m=>m.cliente_id===c.id),pr=D.productos.find(p=>p.categoria==='Pienso'&&d.brand&&p.nombre.startsWith(d.brand)&&p.nombre.includes(d.variety||'')&&p.nombre.includes(' '+String(d.bag||d.kg).replace('.',',')+' kg'));
    Object.assign(d,{owner:{name:c.nombre||'',last:c.apellidos||'',tel:c.tel||''},days,bagDays:days,bag:d.bag||d.kg,kg:pet?+pet.peso:d.kg,varId:d.varId||'demo-'+i,bagPrice:pr?+pr.precio:[64.9,58.5,24.9][i%3],
      start:day(-(days-[4,1,-2][i%3])),created:new Date(t.getTime()-[200,120,90][i%3]*864e5).toISOString(),
      vacDate:day([-361,-200,-330][i%3]),lastDw:day([-88,-30,-60][i%3]),serDate:day([-238,-100,-20][i%3]),coat:['rizado','largo','largo'][i%3],birthday:i===2?day(2).replace(/^\d{4}/,'2019'):'',post:d.post||[],sent:d.sent||{},done:d.done||{},saldo:d.saldo||0})});save()}
async function seedAsync(){
  D=seed();
  try{const feeds=await (await fetch(BASE+'catalogo-piensos.json')).json();
    feeds.forEach(([brand,name,kg,price],i)=>D.productos.push({id:uid(),nombre:`${brand} ${name} ${String(kg).replace('.',',')} kg`,categoria:'Pienso',marca:brand,ean:'84'+String(1000000000+i*7919).slice(0,11),precio:price,iva:10,coste:Math.round(price*0.62*100)/100,stock:[0,2,4,6,8][i%5],stock_min:2,controla_stock:true,activo:true,ref:'',created_at:iso(new Date())}))}catch(e){}
  [['Champú hipoalergénico 250 ml',12.9,'Higiene'],['Collar Seresto perro grande',39.9,'Antiparasitarios'],['Collar Seresto perro pequeño',34.9,'Antiparasitarios'],['Snack dental (7 uds)',5.5,'Snacks'],['Pelota de goma',4.9,'Juguetes'],['Correa de nylon 1,2 m',14.9,'Accesorios'],['Cepillo carda',11.5,'Higiene'],['Comedero acero 750 ml',8.9,'Accesorios']]
    .forEach(([n,p,c],i)=>D.productos.push({id:uid(),nombre:n,categoria:c,marca:'',ean:'843'+String(100000000+i*137).slice(0,10),precio:p,iva:21,coste:Math.round(p*0.5*100)/100,stock:[12,3,1,20,15,6,0,9][i],stock_min:3,controla_stock:true,activo:true,ref:'',created_at:iso(new Date())}));
  // historial de ventas de los últimos 30 días para los informes
  const svs=D.servicios,prods=D.productos;let k=0;
  for(let dd=30;dd>=1;dd--){const n=3+((dd*7)%5);for(let j=0;j<n;j++){k++;const when=new Date();when.setDate(when.getDate()-dd);when.setHours(9+j*1.4|0,(j*17)%60,0,0);
    const lines=[];const SP={26:[0,'Gosbi Grain Free Adult Mini Fish with Lamb 7'],18:[3,'Bravery Adult Lamb Small-Mini 7'],9:[1,'Amity Premium Lamb & Rice 15'],22:[2,'Gosbi Grain Free Adult Mini Light 2']}[dd];
    if(SP&&j===0){const p=prods.find(x=>x.nombre.startsWith(SP[1]))||prods[0];lines.push({tipo:'producto',ref_id:p.id,nombre:p.nombre,cantidad:1,precio:p.precio,iva:p.iva,dto:0});const tot=p.precio;ME_ID='st-most';try{await emitir({lineas:lines,pagos:[{metodo:'tarjeta',importe:tot}],cliente_id:D.clientes[SP[0]].id,cliente_nombre:''},when)}catch(e){}continue}
    const s=svs[(k*3)%svs.length];lines.push({tipo:'servicio',ref_id:s.id,nombre:s.nombre,cantidad:1,precio:s.precio,iva:21,dto:0,categoria:s.categoria});
    if(k%2){const p=prods[(k*11)%prods.length];lines.push({tipo:'producto',ref_id:p.id,nombre:p.nombre,cantidad:1,precio:p.precio,iva:p.iva,dto:0})}
    const tot=lines.reduce((a,l)=>a+l.precio,0);ME_ID=['st-most','st-laura','st-marta','st-vet'][k%4];
    try{await emitir({lineas:lines,pagos:[{metodo:['tarjeta','efectivo','bizum'][k%3],importe:Math.round(tot*100)/100}],cliente_id:D.clientes[k%D.clientes.length].id,cliente_nombre:''},when)}catch(e){console.warn(e)}}}
  // devolver el stock vendido para que el inventario de prueba sea coherente
  D.stock_movs=[];prods.forEach((p,i)=>p.stock=[0,2,4,6,8][i%5]+(p.iva===21?[12,3,1,20,15,6,0,9][i%8]:0));
  ME_ID='st-admin';enrichSubs();
  const P=D.mascotas;const vr=(pi,dd,tipo,o)=>D.vet_registros.push({id:uid(),mascota_id:P[pi].id,staff_id:'st-vet',fecha:iso(new Date(Date.now()+dd*864e5)),tipo,motivo:'',anamnesis:'',exploracion:'',diagnostico:'',tratamiento:'',peso:P[pi].peso,temperatura:null,producto:'',lote:'',proxima:null,proxima_que:'',medicamentos:[],created_at:iso(new Date()),...o});
  const ymd=d=>{const x=new Date(Date.now()+d*864e5);return `${x.getFullYear()}-${pad(x.getMonth()+1)}-${pad(x.getDate())}`};
  vr(0,-350,'vacuna',{producto:'Rabisin',lote:'L2311A',proxima:ymd(15),proxima_que:'Vacuna de la rabia'});
  vr(1,-370,'vacuna',{producto:'Rabisin',lote:'L2309C',proxima:ymd(-5),proxima_que:'Vacuna de la rabia'});
  vr(2,-80,'desparasitacion',{producto:'Milbemax',proxima:ymd(10),proxima_que:'Desparasitación interna'});
  vr(3,-20,'consulta',{motivo:'Picor en orejas',anamnesis:'Se rasca desde hace una semana',exploracion:'Otitis externa leve oído izquierdo',diagnostico:'Otitis externa',tratamiento:'Limpieza y gotas óticas 7 días',temperatura:38.6,proxima:ymd(2),proxima_que:'Revisión otitis'});
  vr(0,-75,'desparasitacion',{producto:'Milbemax',proxima:ymd(15),proxima_que:'Desparasitación interna'});
  vr(3,-95,'desparasitacion',{producto:'Drontal',proxima:ymd(-3),proxima_que:'Desparasitación interna'});
  vr(5,-200,'vacuna',{producto:'Nobivac DHPPi',lote:'A118',proxima:ymd(25),proxima_que:'Vacuna polivalente'});
  save();
}

window.makeDemoDb=async function(){
  try{D=JSON.parse(localStorage.getItem(KEY)||'null')}catch(e){D=null}
  if(!D)await seedAsync();
  if((D.subs||[]).some(r=>!r.data.days||!r.data.owner))enrichSubs();
  if(!D.servicios.some(s=>/autolavado/i.test(s.nombre))){D.servicios.push({id:uid(),nombre:'Autolavado (ficha)',categoria:'peluqueria',duracion:15,precio:6,iva:21,activo:true,orden:30});save()}
  // suscripciones de prueba con los mismos campos que la app Star: days (un saco cada X días), bag (kg del saco), kg (peso del perro), varId, bagPrice
  let ch=0;(D.subs||[]).forEach((s,i)=>{const d=s.data;if(!d||d.days||!d.bagDays)return;const cli=D.clientes.find(c=>c.star_sub===s.id),pet=cli&&D.mascotas.find(m=>m.cliente_id===cli.id);
    const pr=D.productos.find(p=>p.categoria==='Pienso'&&p.nombre.startsWith(d.brand)&&p.nombre.includes(d.variety)&&p.nombre.includes(' '+String(d.kg).replace('.',',')+' kg'));
    Object.assign(d,{days:d.bagDays,bag:d.kg,kg:pet?+pet.peso:d.kg,varId:'demo-'+i,bagPrice:pr?+pr.precio:45});ch=1});if(ch)save();
  return {
    demo:true,
    from:t=>new Q(t),
    rpc:async(n,a)=>{sync();try{if(n==='emitir_factura')return {data:await emitir(a.p),error:null};
      if(n==='star_mover_pienso'){const r=D.subs.find(x=>x.id===a.p_sub);if(!r)throw new Error('Suscripción no encontrada');const d=r.data,dias=+a.p_dias,k=+a.p_k,ep=d.ep||0;
        if(!(k>=1)||!dias||dias>30||dias<-14)throw new Error('Se puede retrasar hasta 30 días o adelantar hasta 14');if(((d.done||{})['pienso_e'+ep+'_'+k]||{}).at)throw new Error('Esa entrega ya está enviada');
        const by=/\/app\//.test(location.pathname)?'app':'tienda',at=new Date().toISOString();let cr=0;
        if(dias>0){cr=Math.round(dias/d.days*(+d.bagPrice||0)*0.9*100)/100;d.post=[...(d.post||[]),{k,d:dias,ep,at,cr,by}];d.saldo=Math.round(((+d.saldo||0)+cr)*100)/100}
        else d.post=[...(d.post||[]),{k,d:dias,ep,at,cr:0,by},{k:k+1,d:-dias,ep,at,cr:0,by}];save();return {data:{ok:true,by,cr},error:null}}
      if(n==='star_marcar'){const r=D.subs.find(x=>x.id===a.p_sub);if(!r)throw new Error('Suscripción no encontrada');const d=r.data,f=a.p_campo;if(!['sent','done'].includes(f))throw new Error('Campo no válido');
        d[f]={...(d[f]||{}),[a.p_clave]:{...((d[f]||{})[a.p_clave]||{}),at:new Date().toISOString(),staff:ME_ID,...(a.p_eleccion?{choice:a.p_eleccion}:{})}};save();return {data:{ok:true},error:null}}
      if(n==='star_desmarcar'){const r=D.subs.find(x=>x.id===a.p_sub);if(!r)throw new Error('Suscripción no encontrada');const d=r.data;if(d[a.p_campo])delete d[a.p_campo][a.p_clave];save();return {data:{ok:true},error:null}}
      return {data:null,error:{message:'Función desconocida'}}}catch(e){return {data:null,error:{message:e.message}}}},
    functions:{invoke:async(n,{body})=>{if(n==='albaran-ia'){
        // simulación: en modo prueba no se llama a la IA; devuelve un albarán de ejemplo con productos que ya existen y dos nuevos
        await new Promise(r=>setTimeout(r,1800));const P=D.productos.filter(p=>p.activo),pick=t=>P.find(p=>p.nombre.startsWith(t))||null;
        const L=[['Gosbi Grain Free Adult Mini Fish',6],['Bravery Adult Lamb',4],['Champú hipoalergénico',12],['Snack dental',24]].map(([t,q])=>{const p=pick(t);return {leido:p?p.nombre.toUpperCase():t,cantidad:q,producto_id:p?p.id:null}});
        L.push({leido:'Arnés acolchado talla M rojo',cantidad:3,producto_id:null},{leido:'Spray desenredante 500 ml',cantidad:6,producto_id:null});
        return {data:{proveedor:'Distribuciones Ejemplo S.L. (prueba)',numero:'A-'+(1000+Math.floor(Math.random()*9000)),lineas:L},error:null}}
      if(n==='staff-admin'&&body.action==='create'){D.staff.push({id:uid(),user_id:uid(),email:body.email,nombre:body.nombre,rol:body.rol,color:body.color,agenda:body.agenda,activo:true,orden:D.staff.length});save();return {data:{ok:true},error:null}}return {data:{ok:true},error:null}}},
    auth:{getSession:async()=>({data:{session:{user:{id:D.staff.find(s=>s.id===ME_ID).user_id}}}}),signInWithPassword:async()=>({error:null}),signOut:async()=>({})},
    setMe:id=>{ME_ID=id},
    reset:async()=>{localStorage.removeItem(KEY);await seedAsync()}
  };
};
})();
