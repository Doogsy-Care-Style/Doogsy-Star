/* Doogsy · cálculo de lo que le toca a cada Cliente Star (pienso, desparasitación, Seresto, vacuna, baños, cumpleaños).
   Lo usan el programa de gestión (Tareas) y la app de clientes (retrasar el pienso). Es el mismo cálculo que tenía la app Star:
   las claves (pienso_e0_3, desp_2027-01-10…) y los datos guardados en la suscripción (post, sent, done) son compatibles. */
(function(){
const DEF_P={dewormYear:4,serestoMonths:8,autoN:4,avisoDias:5,feedDisc:10,dewormDisc:0,vetDisc:20,cutDisc:50,groomDisc:20,pesoDias:21};
const addM=(d,m)=>{const x=new Date(d);x.setMonth(x.getMonth()+m);return x};
const addD=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const dt=s=>new Date(String(s).slice(0,10)+'T12:00:00');
const day0=()=>{const d=new Date();d.setHours(12,0,0,0);return d};
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fmtD=d=>d.toLocaleDateString('es-ES',{day:'numeric',month:'short'});
const fmtDL=d=>d.toLocaleDateString('es-ES',{weekday:'long',day:'numeric',month:'long'});
const num=v=>parseFloat(String(v).replace(',','.'));
let CFG={p:{}};
const P=k=>{const v=num((CFG.p||{})[k]);return isFinite(v)?v:DEF_P[k]};
const hasFeed=s=>!!(s&&(s.varId||s.brand)&&+s.days>0);
const hasCut=c=>!!c&&c!=='corto';
const isBaja=s=>s.status==='baja'||s.status==='cancelada';
const feedEp=s=>s.ep||0;
function feedShift(s,k){return (s.post||[]).filter(x=>x.k<=k&&(x.ep||0)===feedEp(s)).reduce((a,x)=>a+(+x.d||0),0)}
function feedDate(s,k){return addD(dt(s.start),k*s.days+feedShift(s,k))}
// próxima entrega = la primera desde hoy que la tienda aún no ha marcado como enviada/entregada (data.done), igual que en la app de clientes
function nextFeed(s,f){f=f||day0();for(let k=1;k<800;k++){const d=feedDate(s,k);const done=(s.done||{})['pienso_e'+feedEp(s)+'_'+k];if(d>=f&&!(done&&done.at))return {k,d}}return {k:1,d:feedDate(s,1)}}
const feedUnit=s=>(+s.bagPrice||0)*(1-P('feedDisc')/100);
const dwBase=s=>s.lastDw?dt(s.lastDw):addM(dt(s.created?iso(new Date(s.created)):s.start),-Math.round(12/P('dewormYear')));
const seBase=s=>dt(s.serDate||s.start);
const dwFree=()=>P('dewormDisc')>=100;
// lead = días de antelación del aviso (null = el general, avisoDias)
function events(s,from,to){
  if(!s||!s.start||isBaja(s))return [];
  const ev=[],st=dt(s.start);
  if(s.pay==='impago')ev.push({t:'impago',d:s.payFailAt?new Date(s.payFailAt):day0(),lead:0,key:'impago_'+(s.payFailAt||'x')});
  if(hasFeed(s)){const cr=s.created?new Date(s.created):null;if(cr){cr.setHours(0,0,0,0);if(st>cr&&st<=to)ev.push({t:'pienso',d:st,k:0,key:'pienso_e'+feedEp(s)+'_0'})}
    for(let k=1;k<400;k++){const d=feedDate(s,k);if(d>to)break;ev.push({t:'pienso',d,k,key:'pienso_e'+feedEp(s)+'_'+k})}}
  const m=Math.round(12/P('dewormYear'));const db1=dwBase(s);for(let k=1;k<200;k++){const d=addM(db1,k*m);if(d>to)break;ev.push({t:'desp',d})}
  const sb1=seBase(s);for(let k=0;k<80;k++){const d=addM(sb1,P('serestoMonths')*k);if(d>to)break;ev.push({t:'seresto',d})}
  if(s.vacDate){const vb=dt(s.vacDate);for(let k=1;k<60;k++){const d=addM(vb,12*k);if(d>to)break;ev.push({t:'vacuna',d})}}
  const nb=+s.baths||0;if(nb){const mm=12/nb;for(let k=1;k<300;k++){const d=addM(st,Math.round(k*mm));if(d>to)break;ev.push({t:'bano',d})}}
  if(s.birthday){const b=dt(s.birthday);for(let y=from.getFullYear();y<=to.getFullYear();y++)ev.push({t:'cumple',d:new Date(y,b.getMonth(),b.getDate(),12),lead:3})}
  const pz=s.status==='pausa'&&s.pause?[dt(s.pause.from),s.pause.to?dt(s.pause.to):addD(day0(),3650)]:null;
  const L=P('avisoDias');
  return ev.map(e=>({...e,lead:e.lead??L})).filter(e=>addD(e.d,-e.lead)<=to&&e.d>=from&&!(pz&&e.t!=='impago'&&e.d>=pz[0]&&e.d<=pz[1])).map(e=>({...e,key:e.key||(e.t+'_'+iso(e.d))}));
}
const T={impago:'Cobro fallido',pienso:'Pienso',desp:'Desparasitación',seresto:'Seresto',vacuna:'Vacuna de la rabia',bano:'Baño',cumple:'Cumpleaños'};
function msg(s,e,o){o=o||{};const n=o.nombre||(s.owner||{}).name||'',dg=s.dog||o.mascota||'tu peludito',f=fmtDL(e.d);
  if(e.t==='pienso'&&e.k===0)return `¡Hola ${n}! Somos Doogsy. El ${f} empieza el primer saco de ${dg} de su suscripción Cliente Star (${s.brand||''} ${s.variety||''}) y ya lo tenemos listo con su regalo. ¿Prefieres que te lo enviemos a casa o pasar a recogerlo por la tienda? Contéstanos CASA o TIENDA. ¡Gracias por ser Cliente Star!`;
  if(e.t==='pienso')return `¡Hola ${n}! Somos Doogsy. Hacia el ${f} a ${dg} se le acaba el pienso ${s.brand||''} ${s.variety||''} y ya tenemos listo su saco nuevo con su regalo. ¿Prefieres que te lo enviemos a casa o pasar a recogerlo por la tienda? Contéstanos CASA o TIENDA. Si aún le queda, puedes retrasarlo desde la app de Doogsy. ¡Gracias por ser Cliente Star!`;
  if(e.t==='desp')return `¡Hola ${n}! El ${f} le toca a ${dg} su desparasitación interna, ${dwFree()?'de regalo con':'incluida en'} su plan Cliente Star. ¿Te damos cita? Contéstanos con el día que te venga mejor o reserva en la app de Doogsy.`;
  if(e.t==='seresto')return `¡Hola ${n}! El ${f} a ${dg} le toca renovar su collar Seresto, incluido en su plan Cliente Star. Te lo tenemos preparado en la tienda.`;
  if(e.t==='vacuna')return `¡Hola ${n}! Hacia el ${f} le toca a ${dg} su vacuna ${s.vacInc?'de la rabia, que va incluida en su plan Star':`anual. Como Cliente Star tiene un ${P('vetDisc')} % de descuento en vacunas y consultas veterinarias`}. ¿Te reservamos cita? Contéstanos con el día que te venga mejor o reserva en la app de Doogsy.`;
  if(e.t==='impago')return `¡Hola ${n}! Te escribimos de Doogsy: no hemos podido cobrar la cuota Cliente Star de ${dg} en tu tarjeta. ¿Puedes revisarla? ${o.portal?`Puedes cambiar tu tarjeta aquí, entrando con tu email: ${o.portal} . `:''}Mientras tanto los servicios del plan quedan en pausa. ¡Gracias!`;
  if(e.t==='cumple')return `¡Hola ${n}! El ${f} es el cumpleaños de ${dg}. Desde Doogsy queremos celebrarlo con ${o.regalo||'un regalo sorpresa en su próxima visita'}. ¡Te esperamos!`;
  return `¡Hola ${n}! A ${dg} le toca su baño incluido en su plan ${s.planName||'Star'} hacia el ${f}.${hasCut(s.coat)?` Si quieres, aprovechamos para cortarle el pelo con tu ${P('cutDisc')} % de descuento Cliente Star.`:''} ¿Te reservamos hora? Contéstanos con el día que te venga mejor o reserva en la app de Doogsy.`}
window.StarCalc={setCfg:c=>{CFG={p:{...((c&&c.p)||{})},portal:c&&c.portal,bday:c&&c.bday}},cfg:()=>CFG,P,events,msg,nextFeed,feedDate,feedEp,hasFeed,addD,addM,dt,iso,day0,fmtD,fmtDL,T};
})();
