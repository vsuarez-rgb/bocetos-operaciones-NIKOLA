// Muro de equipos: catálogo, emplazamientos de los planos, perspectiva, dibujo, arrastre y cubicación.
// Portado de «Levantamiento-solar.html» (motor MURO). Medidas, distancias y dibujo son los de ese archivo;
// solo cambian el alto de la batería y el fondo del SmartGuard monofásico, que son los de la ficha técnica.
// Unidades: cm sobre el muro, con (x, y) en la esquina superior izquierda de cada equipo.
//
// crearMuro recibe lo que en el HTML eran variables globales:
//   proyecto()     objeto con .muro (ver MURO_NUEVO)
//   herramienta()  herramienta activa: { t: 'sel' | 'mcal' | 'mtodo' | 'mcan:<circuito>', … }
//   img(id)        imagen o lienzo ya cargado, o undefined
//   invSel()       inversores elegidos: [{ modelo, anchoCm, altoCm, profCm?, cl? }]; cl = holgura de su ficha [izq, der, arriba, abajo]
//   placa(titulo, px) lienzo de la placa de datos del tablero FV (placa.js), o null
//   colorEq(i)     color de un equipo en los planos, para verlo como dibujo (lay.dib)
//   marcados()     ids elegidos en grupo (el editor los guarda junto con textos, cotas y líneas)
//   aviso(texto, malo), visor { d, pintar() }, COND.tri.de(), tiene('bat' | 'tri' | 'dos' | 'esq')

import{unir,enLinea}from'../uniones.js';
import{colorPlot,logoHuawei}from'../equipo-dibujo.js';

export const MATERIALES={emt:'Acero galvanizado',pvc:'PVC gris',bco:'PVC blanco'};
export const MURO_NUEVO=()=>({foto:null,quad:null,cal:false,cw:300,ch:230,tone:.55,mat:'emt',items:[],cond:[],lay:{col:false,lin:false,clr:false},id:1});

/* ---------- Homografía (la usan también hoja.js y puente.js) ---------- */
function solve(A,b){const n=b.length;for(let i=0;i<n;i++){let p=i;for(let r=i+1;r<n;r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;[A[i],A[p]]=[A[p],A[i]];[b[i],b[p]]=[b[p],b[i]];if(Math.abs(A[i][i])<1e-12)return null;for(let r=0;r<n;r++)if(r!==i){const k=A[r][i]/A[i][i];for(let c=i;c<n;c++)A[r][c]-=k*A[i][c];b[r]-=k*b[i]}}return b.map((v,i)=>v/A[i][i])}
export function homog(src,dst){const A=[],b=[];src.forEach(([x,y],i)=>{const[u,v]=dst[i];A.push([x,y,1,0,0,0,-u*x,-u*y],[0,0,0,x,y,1,-v*x,-v*y]);b.push(u,v)});const h=solve(A,b);return h&&[...h,1]}
export const ap=(h,x,y)=>{const w=h[6]*x+h[7]*y+h[8];return[(h[0]*x+h[1]*y+h[2])/w,(h[3]*x+h[4]*y+h[5])/w,w]};
export const inv3=m=>{const[a,b,c,d,e,f,g,h,i]=m,A=e*i-f*h,B=f*g-d*i,C=d*h-e*g,D=a*A+b*B+c*C;return[A,c*h-b*i,b*f-c*e,B,a*i-c*g,c*d-a*f,C,b*g-a*h,a*e-b*d].map(v=>v/D)};
export const muroAFoto=m=>m.quad&&homog([[0,0],[m.cw,0],[m.cw,m.ch],[0,m.ch]],calzados(m)[0]);
/* ---------- Dos muros en L ----------
   m.L = { lado:'der'|'izq', cw, q:[arriba, abajo] }: un segundo muro que comparte con el primero la arista de ese lado (q = sus esquinas del otro extremo).
   Las medidas siguen de corrido, como si la L estuviera desplegada: a la derecha el segundo muro va de x = cw a cw + L.cw; a la izquierda, de -L.cw a 0. */
export const aristaDe=m=>m.L?(m.L.lado==='izq'?0:m.cw):null;
export const quadL=m=>!m.L?null:m.L.lado==='izq'?[m.L.q[0],m.quad[0],m.quad[3],m.L.q[1]]:[m.quad[1],m.L.q[0],m.L.q[1],m.quad[2]];
/* Los dos muros con sus esquinas corregidas para que calcen en toda la arista. Marcadas a mano, las verticales no fugan justo al mismo punto y la misma
   altura caería en lugares distintos de la arista según el muro: se usa un punto de fuga común y los bordes de afuera se inclinan lo mínimo, girando en su centro. */
function calzados(m){
 if(!m.L)return[m.quad];const izq=m.L.lado==='izq',q=m.quad,L=m.L.q,[A,B]=izq?[q[0],q[3]]:[q[1],q[2]],F=[izq?[q[1],q[2]]:[q[0],q[3]],L],cr=(a,b)=>a[0]*b[1]-a[1]*b[0],r=(a,b)=>[b[0]-a[0],b[1]-a[1]],v=r(A,B);
 let n=0,d=0;F.forEach(([c,e])=>{const u=r(c,e),c0=cr(r(c,A),u),c1=cr(v,u),t=-c0-.5*c1,p=Math.abs(cr(v,r(A,[(c[0]+e[0])/2,(c[1]+e[1])/2])))**2;if(Math.abs(t)>1e-9){n+=p*c1/t;d+=p}});
 const k=d?n/d:0; // inverso de la distancia al punto de fuga, medida sobre la arista desde su centro (0 = verticales paralelas)
 const G=F.map(([c,e])=>{const M=[(c[0]+e[0])/2,(c[1]+e[1])/2],O=[(A[0]+B[0])/2,(A[1]+B[1])/2],u=[v[0]+k*(O[0]-M[0]),v[1]+k*(O[1]-M[1])],corta=(a,b)=>{const w=r(a,b),t=cr(r(a,M),u)/cr(w,u);return[a[0]+w[0]*t,a[1]+w[1]*t]},z=[corta(A,c),corta(B,e)];return z.flat().every(Number.isFinite)?z:[c,e]});
 const[[a,b],[c,e]]=G;return izq?[[A,a,b,B],[c,A,B,e]]:[[a,A,B,b],[A,c,e,B]]}
const origenL=m=>{const a=m.L.lado==='izq'?-m.L.cw:0,b=a+m.L.cw;return[[a,0],[b,0],[b,m.ch],[a,m.ch]]}; // x del segundo muro, contada desde la arista
/* Paso entre cm del muro y px de la foto, con uno o dos muros. null si no hay escala */
export function proyMuro(m){const h=muroAFoto(m);if(!h)return null;const k=aristaDe(m),h2=k===null?null:homog(origenL(m),calzados(m)[1]),i=inv3(h);
 if(!h2)return{aFoto:(x,y)=>ap(h,x,y).slice(0,2),aMuro:(x,y)=>ap(i,x,y).slice(0,2)};
 const izq=m.L.lado==='izq',otro=x=>izq?x<k:x>k,i2=inv3(h2);
 return{aFoto:(x,y)=>(otro(x)?ap(h2,x-k,y):ap(h,x,y)).slice(0,2),
  aMuro:(x,y)=>{const r=ap(i,x,y);if(h[6]*r[0]+h[7]*r[1]+1>0&&!otro(r[0]))return[r[0],r[1]];const s=ap(i2,x,y);return[izq?Math.min(k,s[0]+k):Math.max(k,s[0]+k),s[1]]}}}
/* Nivel de piso en cm del muro, o null si no se marcó. m.piso = [x, y] punto de la foto, o 'base' = borde de abajo del rectángulo */
export function pisoDe(m){if(m?.piso==null)return null;if(m.piso==='base')return m.ch;const h=proyMuro(m);if(!h)return null;const y=h.aMuro(...m.piso)[1];return Number.isFinite(y)?y:null}

export function crearMuro({proyecto,herramienta,img,invSel,aviso,visor,COND,tiene,placa=()=>null,colorEq=()=>'#FFFFFF',marcados=()=>[]}){
const f1=n=>(Math.round(n*10)/10).toString().replace('.',','),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));

/* ---------- Catálogo (cm). Ancho y alto según planos AutoCAD; d = profundidad ----------
   Batería según ficha de Huawei: hd = convertidor DC/DC (parte de arriba de la torre), mh = cada módulo, bs = base (no se suma).
   Fondo del SmartGuard monofásico según ficha: 15 cm. */
const CAT={
 lc0:{n:'Inversor SUN2000-8/10K-LC0',k:'inv',w:42.5,h:37.7,d:15,cl:[35,35,30,40]},
 map0:{n:'Inversor SUN2000-MAP0',k:'inv',w:49,h:46,d:13,cl:[35,35,30,40]},
 s1:{n:'Batería LUNA2000-S1',k:'bat',w:59,d:25.5,mod:2,hd:15,mh:36,bs:0},
 s0:{n:'Batería LUNA2000-S0',k:'bat',w:67,d:15,mod:2,hd:24,mh:36,bs:0},
 sgs:{n:'Smart Guard monofásico',k:'sg',w:35.5,h:48.5,d:15},
 sgt:{n:'Smart Guard trifásico',k:'sg',w:49,h:60,d:17},
 tg:{n:'Tablero TG y FV',k:'tab',w:40,h:50,d:20},
 tfv:{n:'Tablero FV',k:'tfv',w:20,h:11.5,d:9},
 tfv8:{n:'Tablero FV grande',k:'tfv',w:25.5,h:19.8,d:10},
 bpc:{n:'BPC ranurada',k:'bpc',w:130,h:15,d:8},
 cdc:{n:'Caja DC',k:'caja',w:15,h:15,d:8},
 cac:{n:'Caja AC',k:'caja',w:15,h:15,d:8},
 ev:{n:'Cargador EV',k:'ev',w:18,h:33.5,d:14.5},
 tev:{n:'Tablero de electromovilidad',k:'tev',w:30,h:30,d:15},
 med:{n:'Medidor',k:'med',w:30,h:40,d:20},
 cp:{n:'Caja de paso',k:'caja',w:15,h:15,d:7.5},
 dcdc:{n:'Módulo DC/DC',k:'dcdc',w:67,h:24,d:15},
 sm:{n:'Smart Power Sensor',k:'sm',w:7.2,h:10,d:6.6},
 bc:{n:'Bomba de calor',k:'bc',w:100,h:80,d:40},
 gen:{n:'Otro equipo',k:'gen',w:40,h:40,d:15},
 lib:{n:'Equipo libre con texto',k:'lib',w:40,h:30,d:0},
 zona:{n:'Zona a evitar',k:'zona',w:40,h:60,d:0}};
const MAIN={inv:1,bat:1,sg:1,tab:1,tfv:1,ev:1,tev:1,med:1,dcdc:1,bc:1,gen:1};
const CIR={dc:['DC paneles','#2F7BFF'],ac:['AC','#FAB704'],int:['Interconexión','#1FB36B'],bat:['Batería','#E5484D'],com:['Comunicación','#9A74FF']};
const batH=i=>{const c=CAT[i.c];return c.hd+c.mh*i.mod+c.bs};


/* ---------- Estado: vive en el proyecto (P.muro) ---------- */
let S={items:[],cond:[],id:1,lay:{}},photo=null,wallMean=[205,205,205],clave='',sel=null,guides=[],drag=null,D=1,GL=1;
const alfa=new Map(),imgs=new Proxy({},{get:(_,id)=>{const c=img(id);if(!c)return;if(!alfa.has(id))alfa.set(id,hasA(c));return{el:c,alpha:alfa.get(id)}}});
const it=id=>S.items.find(i=>i.id===id);
const mk=(c,x,y,o={})=>{const t=CAT[c],i={id:S.id++,c,k:t.k,n:t.n,x,y,w:t.w,h:t.h,d:t.d,cl:[...(t.cl||[0,0,0,0])],...o};if(t.k==='bat'){i.mod=o.mod||t.mod;i.h=batH(i)}if(t.k==='caja'||t.k==='lib'){i.etq={oculta:true};i.verMed=false}S.items.push(i);return i};
const mc=(ty,a,b,o={})=>{const c={id:S.id++,ty,a,b,dia:32,mat:S.mat||'emt',m:0,...o};S.cond.push(c);return c};
const at=(i,s,t=null)=>({i:i.id,s,t}),fr=(x,y)=>({x,y});

/* ---------- Emplazamientos de los planos ---------- */
const PISO=230; // nivel de piso de los planos (cm)
const torre=(c,x)=>{const b=mk(c,x,0);b.y=PISO-b.h;return b}; // batería apoyada en el piso
const DUP=[.23,.42,.58,.775];
function unit(c,x,y,o){ // inversor + cajas + cables + bajadas DC
 return cajas(mk(c,x,y),o)}
function cajas(inv,o){const x=inv.x,by=inv.y+inv.h+(inv.c==='lc0'?14.3:11),dc=mk('cdc',x,by,{par:inv.id});
 let ac=null;if(o.ac)ac=mk('cac',x+inv.w-15,by,{par:inv.id});
 if(!o.sinTubos){mc('dc',at(dc,'l',.23),fr(o.dx?o.dx[0]:x-15.9,0));mc('dc',at(dc,'l',.78),fr(o.dx?o.dx[1]:x-23.9,0))}
 const W=(cols,t,b,tb)=>mc('cab',at(inv,'b',t),at(b,b===o.bpc?'t':'t',tb),{cols});
 W('rk',.1,dc,.22);W('rk',.2,dc,.5);if(o.bat)W('rk',.3,dc,.8);
 if(ac){W('c',.7,ac,.27);W('a',.8,ac,.5);W('g',.92,ac,.75);mc('int',at(dc,'r',.5),at(ac,'l'))}
 return{inv,dc,ac};
}
function bpcTubes(bpc,tg,sg,med){
 DUP.forEach(t=>mc('ac',at(tg,'b',t),at(bpc,'t')));[.19,.41,.59,.81].forEach(t=>mc('ac',at(sg,'b',t),at(bpc,'t')));
 med.forEach(m=>[.28,.72].forEach(t=>{mc('ac',at(m,'t',t),at(bpc,'b'));mc('ac',at(m,'b',t),fr(m.x+15*t,230))}));
}
const cabBat=(u,b)=>mc('cab',at(u.dc,'b',.25),at(b,'l',.05),{cols:'rk'});
const noAc=(u,bpc)=>[['c',.68],['a',.78],['g',.92]].forEach(([c,t])=>mc('cab',at(u.inv,'b',t),at(bpc,'t'),{cols:c}));
const PRE=[
 ['1 × LC0, tablero FV',167,()=>{const u=unit('lc0',35,30,{ac:1}),t=mk('tfv',112.6,62.4);mc('ac',at(u.ac,'r',.5),at(t,'b',.24));mc('ac',at(t,'b',.76),fr(0,207))}],
 ['2 × LC0, en línea',300,()=>{[[35,112.5,207],[167.6,245,214]].forEach(([x,tx,y])=>{const u=unit('lc0',x,30,{ac:1}),t=mk('tfv',tx,62.4);mc('ac',at(u.ac,'r',.5),at(t,'b',.24));mc('ac',at(t,'b',.76),fr(0,y))})}],
 ['2 × LC0, triangular',175,()=>{const a=unit('lc0',35,30,{ac:1,dx:[28.3,20.3]}),b=unit('lc0',97.5,117.7,{ac:1,dx:[13.9,5.8]});[a,b].forEach(u=>mc('ac',at(u.ac,'r',.5),fr(175,u.ac.y+7.5)))}],
 ['LC0, batería, Smart Guard',260,()=>{const u=unit('lc0',35,30,{ac:1,bat:1}),b=torre('s1',26.7),t=mk('tg',112.5,30),s=mk('sgs',189.4,30),p=mk('bpc',112.5,85.1),m=mk('cac',164,200);cabBat(u,b);mc('ac',at(u.ac,'r',.4),at(p,'l'));bpcTubes(p,t,s,[m])}],
 ['2 × LC0, batería, Smart Guard',335,()=>{const u=unit('lc0',35,30,{bat:1}),v=unit('lc0',112.4,30,{bat:0}),b=torre('s1',26.7),t=mk('tg',189.9,30),s=mk('sgs',264.9,30),p=mk('bpc',57.5,100,{w:277.5}),m=mk('cac',166.6,200);cabBat(u,b);noAc(u,p);noAc(v,p);mc('int',at(u.dc,'b',.7),at(p,'l'));mc('int',at(v.dc,'b',.5),at(p,'t'));bpcTubes(p,t,s,[m])}],
 ['MAP0, batería, Smart Guard',293,()=>{const u=unit('map0',35,30,{ac:1,bat:1}),b=torre('s1',30),t=mk('tg',118.9,30),s=mk('sgt',208.9,30),p=mk('bpc',101.5,106.8,{w:174}),m=mk('cac',178.2,200);cabBat(u,b);mc('ac',at(u.ac,'b',.8),at(p,'l',.34));bpcTubes(p,t,s,[m])}],
 ['2 × MAP0, batería, Smart Guard',377,()=>{const u=unit('map0',35,30,{bat:1}),v=unit('map0',119,30,{}),b=torre('s1',30),t=mk('tg',203,30),s=mk('sgt',292.9,30),p=mk('bpc',57.5,105,{w:298.7}),m=mk('cac',177.7,200),q=mk('cac',257.3,200);cabBat(u,b);noAc(u,p);noAc(v,p);mc('int',at(u.dc,'b',.7),at(p,'l'));mc('int',at(v.dc,'b',.5),at(p,'t'));bpcTubes(p,t,s,[m,q])}],
 ['Esquina, muro del inversor',112.5,()=>{const u=unit('lc0',35,30,{ac:1,bat:1}),b=torre('s1',26.7);cabBat(u,b);mc('ac',at(u.ac,'r',.5),fr(112.5,u.ac.y+7.5))}],
 ['Esquina, muro del tablero',147,()=>{const t=mk('tg',0,30),s=mk('sgs',76.9,30),p=mk('bpc',0,85.1),m=mk('cac',51.5,200);bpcTubes(p,t,s,[m])}]];

/* Pasa un emplazamiento recién puesto (I = sus equipos, en cm del plano) al inversor del proyecto: cambia el cuerpo y corre lo que va
   al lado y abajo, para conservar las distancias del plano. Si la ficha del inversor pide más espacio que el plano, se agrega. Devuelve el ancho nuevo */
function adapta(I,w,v){
 const N=I.filter(i=>i.k==='inv').sort((a,b)=>a.x-b.x);if(!v?.anchoCm||!N.length)return w;N.forEach(i=>{i.elegido=true});if(N.every(i=>tipoDe(v)===i.c))return w;
 const cl=v.cl||CAT[N[0].c].cl,mas=CAT[N[0].c].cl.map((q,j)=>Math.max(0,cl[j]-q)),O=N.map(i=>({x:i.x,y:i.y,w:i.w,h:i.h})),dw=v.anchoCm-O[0].w,dh=v.altoCm-O[0].h,Y0=new Map(I.map(i=>[i.id,i.y]));
 const X=x=>O.reduce((s,o)=>s+(x>=o.x-.01?mas[0]:0)+dw*clamp((x-o.x)/o.w,0,1)+(x>=o.x+o.w-.01?mas[1]:0),x),bajo=j=>O.some(o=>O[j].y>=o.y+o.h);
 I.forEach(i=>{if(i.k==='inv'||i.par||i.k==='bat')return;const x=X(i.x);if(i.k==='bpc')i.w=X(i.x+i.w)-x;i.x=x;if(i.y<190)i.y+=mas[2]+(i.k==='bpc'?dh:0)}); // bajo 190 cm van las cajas del medidor: no se mueven
 N.forEach((i,j)=>{const x=X(O[j].x)-i.x,y=mas[2]+(bajo(j)?dh+Math.max(0,cl[2]-50,cl[3]-50):0);[i,...I.filter(k=>k.par===i.id)].forEach(k=>{k.x+=x;k.y+=y});cuerpo(i,v)}); // el segundo del triangular va 50 cm más abajo que el primero
 I.filter(i=>i.k==='bat').forEach(b=>{b.x=Math.max(0,N[0].x+N[0].w/2-b.w/2)}); // centrada bajo el inversor y en el piso
 S.cond.forEach(c=>[[c.a,c.b],[c.b,c.a]].forEach(([e,o])=>{if(e.x===undefined)return;e.x=X(e.x);if(e.y>0&&e.y<190&&o.i!==undefined)e.y+=it(o.i).y-Y0.get(o.i)}));
 return X(w)}
/* Medidas, fondo y holgura del inversor v. Sus cajas lo siguen: la DC al borde izquierdo y la AC al derecho */
function cuerpo(i,v){
 const dw=v.anchoCm-i.w,dh=v.altoCm-i.h,K=S.items.filter(k=>k.par===i.id&&k.k==='caja');
 K.forEach(k=>{if(k.c==='cac')k.x+=dw;k.y+=dh});Object.assign(i,{w:v.anchoCm,h:v.altoCm,cl:[...(v.cl||CAT[i.c].cl)],...(v.profCm?{d:v.profCm}:{})})}

/* ---------- Geometría: homografía + profundidad ---------- */
const convex=q=>{let s=0;for(let i=0;i<4;i++){const a=q[i],b=q[(i+1)%4],c=q[(i+2)%4],z=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);if(z<=50)return false;s+=z}return s>0};
let H=null,Z=[0,0,0],H2=null,Z2=[0,0,0],K=null,izq=false,rincon=1,giro=Math.PI/2,LADO=null; // K: x de la arista entre los dos muros; rincon: 1 = hacia adentro, -1 = esquina saliente; LADO: muro obligado al dibujar un equipo
function calib(){
 if(!(S.cw>0&&S.ch>0))return false;const q1=[[0,0],[S.cw,0],[S.cw,S.ch],[0,S.ch]],Q=calzados(S),a=plano(q1,Q[0]);if(!a)return false;
 if(!S.L){H=a.h;Z=a.z;H2=K=null;return true}
 const b=S.L.cw>0&&plano(origenL(S),Q[1]);if(!b)return false;
 H=a.h;Z=a.z;H2=b.h;Z2=b.z;K=aristaDe(S);izq=S.L.lado==='izq';
 // Rincón o esquina saliente: el que deja la cara de los muros hacia la cámara
 rincon=(izq?-1:1)*(H2[0]*(H[3]*H[7]-H[6]*H[4])+H2[3]*(H[6]*H[1]-H[0]*H[7])+H2[6]*(H[0]*H[4]-H[3]*H[1]))<0?1:-1;giro=rincon*Math.PI/2;
 // Muros a escuadra: separarse de uno es avanzar por el otro. La profundidad sale de la misma foto y los dos muros calzan en la arista
 const W=y=>(H[6]*K+H[7]*y+1)/(H2[7]*y+1),mu=(W(0)+W(S.ch))/2,s=(izq?-1:1)*rincon;Z=[0,3,6].map(j=>s*mu*H2[j]);Z2=[0,3,6].map(j=>-s*H[j]/mu);return true}
function plano(cm,quad){
 if(!convex(quad))return null;const h=homog(cm,quad);if(!h)return null;
 // normal del muro con focal típica de celular
 const cx=photo.width/2,cy=photo.height/2,f=.8*Math.max(photo.width,photo.height);
 const col=j=>[(h[j]-cx*h[6+j])/f,(h[3+j]-cy*h[6+j])/f,h[6+j]],a=col(0),b=col(1);
 const l=(Math.hypot(...a)+Math.hypot(...b))/2,n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]].map(v=>-v/l);
 return{h,z:[f*n[0]+cx*n[2],f*n[1]+cy*n[2],n[2]]};
}
const esquinasOk=()=>{S=proyecto().muro;return convex(S.quad)&&(!S.L||convex(quadL(S)))};
let V={s:1,x:0,y:0};
const otroMuro=x=>K!==null&&(izq?x<K:x>K),muroDe=x=>otroMuro(x)?2:1;
const P=(x,y,z=0,l=LADO)=>{const s=(l||muroDe(x))===2,H_=s?H2:H,Z_=s?Z2:Z;if(s)x-=K;const w=Math.max(1e-6,H_[6]*x+H_[7]*y+1+Z_[2]*z);return[(H_[0]*x+H_[1]*y+H_[2]+Z_[0]*z)/w*V.s+V.x,(H_[3]*x+H_[4]*y+H_[5]+Z_[1]*z)/w*V.s+V.y]};
const unP=(px,py,z=0)=>{const de=(h,n)=>ap(inv3([h[0],h[1],h[2]+n[0]*z,h[3],h[4],h[5]+n[1]*z,h[6],h[7],1+n[2]*z]),(px-V.x)/V.s,(py-V.y)/V.s),r=de(H,Z);
 if(K===null||(H[6]*r[0]+H[7]*r[1]+1+Z[2]*z>0&&!otroMuro(r[0])))return[r[0],r[1]];const q=de(H2,Z2)[0]+K;return[izq?Math.min(K,q):Math.max(K,q),de(H2,Z2)[1]]};
/* Proyecta una línea o figura. Si cruza la arista se dobla ahí, a inglete (muros a 90°) */
function dobla(p,z,cierra){
 const a=p.map(q=>[q[0],q[1],q[2]??z]);if(K===null||LADO)return a.map(q=>P(...q));
 const men=a.some(q=>q[0]<K-1e-6),may=a.some(q=>q[0]>K+1e-6);if(!men||!may){const l=(izq?men:may)?2:1;return a.map(q=>P(...q,l))}
 const o=[],tg=Math.tan(giro/2),lado=s=>(s<0)===izq?2:1,pon=(x,y,z,s)=>o.push(P(x,y,z,lado(s)));
 a.forEach((q,j)=>{const s=Math.sign(q[0]-K)||1;pon(rincon>0&&Math.abs(q[0]-K)<q[2]*tg?K+s*q[2]*tg:q[0],q[1],q[2],s);const r=a[j+1]||(cierra?a[0]:null);if(!r||(q[0]-K)*(r[0]-K)>=0)return;
  const t=(K-q[0])/(r[0]-q[0]),y=q[1]+(r[1]-q[1])*t,h=q[2]+(r[2]-q[2])*t;pon(K+s*tg*h,y,h,s);pon(K-s*tg*h,y,h,-s)});return o}
/* Un equipo se dibuja entero en su muro, con la luz de ese muro */
let medias=[[205,205,205]];
const cruza=i=>K!==null&&i.x<K-.01&&i.x+i.w>K+.01;
const en=(i,fn)=>{const l=LADO,m=wallMean,s=muroDe(i.x+i.w/2);LADO=K===null||cruza(i)?null:s;wallMean=medias[s-1]||medias[0];try{return fn()}finally{LADO=l;wallMean=m}};
/* Como dibujo, los equipos van planos sobre el muro */
const plano2=i=>!!S.lay.dib||i.k==='lib',prof=i=>plano2(i)?0:i.d;
/* La bandeja puede doblar la esquina: son dos tramos que se topan */
const partes=i=>{if(!cruza(i))return[i];const b=i.x+i.w,c1=!izq,f=prof(i),a={...i,w:K-i.x+(rincon<0&&c1?f:rincon>0&&!c1?-f:0)},x=K+(rincon>0&&c1?f:rincon<0&&!c1?-f:0);return[{...a,lado:izq?2:1},{...i,x,w:b-x,lado:izq?1:2}].filter(q=>q.w>.5)};
const enParte=(q,fn)=>{if(!q.lado)return en(q,fn);const l=LADO,m=wallMean;LADO=q.lado;wallMean=medias[q.lado-1]||medias[0];try{return fn()}finally{LADO=l;wallMean=m}};
const kAt=(x,y,z=0)=>{const a=P(x,y,z),b=P(x+1,y,z),c=P(x,y+1,z);return(Math.hypot(a[0]-b[0],a[1]-b[1])+Math.hypot(a[0]-c[0],a[1]-c[1]))/2};

/* ---------- Dibujo proyectado ---------- */
let g=null;
const hex=c=>[1,3,5].map(i=>parseInt(c.substr(i,2),16));
const C=(c,m=1,a=1)=>{const r=typeof c==='string'?hex(c):c;return`rgba(${r.map((v,i)=>{const t=clamp(wallMean[i]/205,.4,1.06);return Math.round(clamp(v*m*(1+(t-1)*S.tone),0,255))}).join()},${a})`};
const path=(p,z)=>{g.beginPath();dobla(p,z,true).forEach((r,i)=>i?g.lineTo(r[0],r[1]):g.moveTo(r[0],r[1]));g.closePath()};
const fill=(p,z,c)=>{path(p,z);g.fillStyle=c;g.fill()};
const line=(p,z,c,w,close=true)=>{g.beginPath();dobla(p,z,close).forEach((r,i)=>i?g.lineTo(...r):g.moveTo(...r));if(close)g.closePath();g.strokeStyle=c;g.lineWidth=w;g.stroke()};
const grad=(x0,y0,x1,y1,z,st)=>{const l=g.createLinearGradient(...P(x0,y0,z),...P(x1,y1,z));st.forEach(([o,c])=>l.addColorStop(o,c));return l};
const rr=(x,y,w,h,r)=>{r=Math.min(r,w/2,h/2);if(r<.05)return[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];const o=[],N=r>2?10:5;[[x+w-r,y+r,-90],[x+w-r,y+h-r,0],[x+r,y+h-r,90],[x+r,y+r,180]].forEach(([a,b,s])=>{for(let i=0;i<=N;i++){const t=(s+90*i/N)*Math.PI/180;o.push([a+r*Math.cos(t),b+r*Math.sin(t)])}});return o};
const circ=(x,y,r)=>rr(x-r,y-r,2*r,2*r,r);
function shadow(p,k,dx,dy,bl,a){g.save();g.shadowColor=`rgba(5,12,18,${a})`;g.shadowBlur=bl*k;const O=20000;g.shadowOffsetX=O+dx*k;g.shadowOffsetY=dy*k;g.translate(-O,0);path(p,0);g.fillStyle='#000';g.fill();g.restore()}
function body(i,r,c){ // caras laterales de la caja
 const o=rr(i.x,i.y,i.w,i.h,r),n=o.length;
 for(let j=0;j<n;j++){const a=o[j],b=o[(j+1)%n],nx=b[1]-a[1],ny=a[0]-b[0],l=Math.hypot(nx,ny);if(l<1e-6)continue;
  const pa=P(a[0],a[1],i.d),pb=P(b[0],b[1],i.d),pc=P(b[0],b[1],0);if((pb[0]-pa[0])*(pc[1]-pa[1])-(pb[1]-pa[1])*(pc[0]-pa[0])>=0)continue;
  const s=.74-.14*nx/l-.24*ny/l,col=C(c,s);path([[a[0],a[1],0],[b[0],b[1],0],[b[0],b[1],i.d],[a[0],a[1],i.d]]);g.fillStyle=g.strokeStyle=col;g.lineWidth=.6;g.fill();g.stroke()}
 return o;
}
const face=(i,o,c,lo=.93)=>fill(o,i.d,grad(i.x,i.y,i.x+i.w*.35,i.y+i.h,i.d,[[0,C(c,1.03)],[1,C(c,lo)]]));
/* Señaléticas (placas y triángulos): se ven o no en todos los equipos de la hoja. lay.sinSen = ocultas */
function warn(x,y,s,z){if(S.lay.sinSen)return;const t=[[x,y-s*.55],[x+s*.6,y+s*.5],[x-s*.6,y+s*.5]];fill(t,z,C('#F2C200'));line(t,z,C('#1b1b1b'),Math.max(.6,s*.09*kAt(x,y,z)));fill([[x+.08*s,y-.2*s],[x-.17*s,y+.17*s],[x-.01*s,y+.15*s],[x-.08*s,y+.4*s],[x+.17*s,y+.05*s],[x+.01*s,y+.06*s]],z,C('#1b1b1b'))}
/* Placa de datos pegada en la tapa (130 × 80 mm) */
function letrero(i,titulo,x,y,w){if(S.lay.sinSen)return;const h=w*8/13,c=placa(titulo,w*kAt(x+w/2,y+h/2,i.d));if(c)drawImg(c,{x,y,w,h,d:i.d+.03},rr(x,y,w,h,.15))}
function screw(x,y,z,r=.45){fill(circ(x,y,r),z,C('#8d959b'));line([[x-r*.6,y-r*.4],[x+r*.6,y+r*.4]],z,C('#4c5358'),Math.max(.4,r*.3*kAt(x,y,z)),false)}
function pill(x,y,w,h,z,leds){fill(rr(x-w/2,y-h/2,w,h,h/2),z,grad(x,y-h/2,x,y+h/2,z,[[0,C('#23272b')],[1,C('#0b0d0f')]]));leds.forEach(([dx,r,c])=>fill(circ(x+dx*w,y,r*h),z,c))}
function drawImg(im,i,o){ // foto en perspectiva por malla
 g.save();path(o,i.d);g.clip();const N=8,iw=im.width,ih=im.height;
 const tri=(s,d)=>{const[x0,y0,x1,y1,x2,y2]=s,D=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0);const cx=(d[0][0]+d[1][0]+d[2][0])/3,cy=(d[0][1]+d[1][1]+d[2][1])/3;
  g.save();g.beginPath();d.forEach((p,q)=>{const l=Math.hypot(p[0]-cx,p[1]-cy)||1,e=1+.8/l;const X=cx+(p[0]-cx)*e,Y=cy+(p[1]-cy)*e;q?g.lineTo(X,Y):g.moveTo(X,Y)});g.closePath();g.clip();
  const sv=q=>{const a=d[0][q],b=d[1][q],c=d[2][q],m=((b-a)*(y2-y0)-(c-a)*(y1-y0))/D,n=((c-a)*(x1-x0)-(b-a)*(x2-x0))/D;return[m,n,a-m*x0-n*y0]};const[a,c,e]=sv(0),[b,dd,f]=sv(1);g.transform(a,b,c,dd,e,f);g.drawImage(im,0,0);g.restore()};
 for(let a=0;a<N;a++)for(let b=0;b<N;b++){const q=(u,v)=>P(i.x+i.w*u/N,i.y+i.h*v/N,i.d),x=a*iw/N,y=b*ih/N,X=(a+1)*iw/N,Y=(b+1)*ih/N,p=q(a,b),r=q(a+1,b),s=q(a+1,b+1),t=q(a,b+1);tri([x,y,X,y,X,Y],[p,r,s]);tri([x,y,X,Y,x,Y],[p,s,t])}
 const m=1-S.tone*(1-clamp((wallMean[0]+wallMean[1]+wallMean[2])/615,.4,1));if(m<.99){g.globalCompositeOperation='source-atop';path(o,i.d);g.fillStyle=`rgba(0,0,0,${1-m})`;g.fill()}
 g.restore();
}
const radOf=i=>i.rad??({inv:i.w*.16,sg:i.w*.13,bat:1.2,tab:.6,tev:.6,ev:i.w*.2,med:.8,dcdc:1.2,sm:.3,bc:1.5,tfv:1,caja:.9,bpc:.3,gen:1}[i.k]||0);
const hov={};
function item(i){
 const{x,y,w,h,d}=i,k=kAt(x+w/2,y+h/2,d),R=radOf(i),im=i.fotoId&&imgs[i.fotoId];
 if(i.k==='zona')return;
 if(plano2(i)){dibujo(i);return}
 if(im&&im.alpha){drawImg(im.el,i,rr(x,y,w,h,0));return}
 const base={inv:'#F4F6F7',bat:'#F1F2F2',sg:'#F4F6F7',tab:'#D9DCDB',tev:'#D9DCDB',ev:'#F4F6F7',med:'#D3D7D9',dcdc:'#F1F2F2',sm:'#F4F6F7',bc:'#ECEEEE',tfv:'#ECEEEE',caja:'#D3D7D9',bpc:'#C9CED1',gen:'#E8EBED'}[i.k],o=body(i,R,base);
 if(im){drawImg(im.el,i,o);line(o,d,C('#ffffff',1,.35),Math.max(.6,.15*k));return}
 face(i,o,base,i.k==='bpc'?.97:.91);
 const ed=Math.max(.6,.12*k),q=d+.02;
 line(o,d,C('#ffffff',1,.75),ed);
 if(i.k==='inv'){
  line(rr(x+w*.03,y+h*.035,w*.94,h*.93,R*.86),d,C('#b9c1c7',1,.55),ed);
  pill(x+w/2,y+h*.5,w*.3,h*.125,q,[[-.12,.1,C('#59E08B')],[0,.1,C('#59E08B')],[.12,.1,C('#7e8890')]]);
 }else if(i.k==='bat'){
  const t=CAT[i.c],hs=t.hd*(h/batH(i)),ms=t.mh*(h/batH(i));
  if(t.bs)fill([[x,y+h-(h-hs-ms*i.mod)],[x+w,y+h-(h-hs-ms*i.mod)],[x+w,y+h-.6],[x+w-.6,y+h],[x+.6,y+h],[x,y+h-.6]],d,C('#cfd3d5'));
  for(let j=0;j<i.mod+(t.bs?1:0);j++){const Y=y+hs+ms*j;fill([[x,Y-.25],[x+w,Y-.25],[x+w,Y+.25],[x,Y+.25]],d,C('#8f979c'));fill([[x,Y+.25],[x+w,Y+.25],[x+w,Y+.6],[x,Y+.6]],d,C('#ffffff',1,.7))}
  pill(x+w/2,y+hs/2,w*.27,hs*.46,q,[[-.3,.1,C('#59E08B')],[.3,.24,C('#3ddc84')]]);fill(circ(x+w/2+.3*w*.27,y+hs/2,hs*.46*.15),q,C('#0b0d0f'));
 }else if(i.k==='sg'){
  line(rr(x+w*.035,y+h*.03,w*.93,h*.94,R*.86),d,C('#b9c1c7',1,.55),ed);
  pill(x+w/2,y+h*.36,w*.2,h*.045,q,[[0,.18,C('#59E08B')]]);
  line([[x+w*.04,y+h*.8],[x+w*.96,y+h*.8]],d,C('#aab3b9',1,.8),ed,false);
 }else if(i.k==='tab'||i.k==='tev'){
  const p=rr(x+1.3,y+1.3,w-2.6,h-2.6,.5);line(p,d,C('#7d8587'),ed*1.6);line(rr(x+1.6,y+1.6,w-3.2,h-3.2,.4),d,C('#ffffff',1,.7),ed);
  [.16,.84].forEach(t=>{fill(circ(x+w*.9,y+h*t,1.15),q,C('#9aa2a5'));fill(circ(x+w*.9,y+h*t,.8),q,C('#4a5154'));line([[x+w*.9-.5,y+h*t],[x+w*.9+.5,y+h*t]],q,C('#c9cfd1'),ed,false)});
  if(i.k==='tab'){const W=Math.min(13,w*.86);letrero(i,'TABLERO GENERAL Y FOTOVOLTAICO',x+w*.47-W/2,y+h*.24,W)}else warn(x+w*.5,y+h*.4,w*.17,q);
  fill([[x+w*.09,y+h*.85],[x+w*.45,y+h*.85],[x+w*.45,y+h*.93],[x+w*.09,y+h*.93]],q,C('#f7f8f8'));for(let j=0;j<3;j++)line([[x+w*.11,y+h*(.868+j*.021)],[x+w*(.42-j*.05),y+h*(.868+j*.021)]],q,C('#7a8488'),ed*.7,false);
 }else if(i.k==='ev'){
  line(rr(x+w*.06,y+h*.035,w*.88,h*.93,R*.8),d,C('#b9c1c7',1,.55),ed);
  pill(x+w/2,y+h*.2,w*.5,h*.06,q,[[0,.2,C('#59E08B')]]);
  fill(circ(x+w/2,y+h*.62,w*.29),q,C('#23292d'));fill(circ(x+w/2,y+h*.62,w*.21),q,C('#3a434a'));[[-.09,-.05],[.09,-.05],[0,.08]].forEach(([a,b])=>fill(circ(x+w*(.5+a),y+h*.62+w*b,w*.035),q,C('#0b0d0f')));
 }else if(i.k==='dcdc'){
  pill(x+w/2,y+h/2,w*.27,h*.4,q,[[-.3,.1,C('#59E08B')],[.3,.24,C('#3ddc84')]]);
 }else if(i.k==='sm'){
  fill(rr(x+w*.12,y+h*.24,w*.76,h*.3,.2),q,C('#39444b'));fill(rr(x+w*.2,y+h*.29,w*.6,h*.2,.1),q,C('#c9d6c2'));fill(circ(x+w*.3,y+h*.68,w*.05),q,C('#59E08B'));[.08,.92].forEach(t=>line([[x+w*.1,y+h*t],[x+w*.9,y+h*t]],q,C('#7d8587'),ed,false));
 }else if(i.k==='bc'){
  const R0=Math.min(w*.32,h*.4),X=x+w*.38,Y=y+h*.5;fill(circ(X,Y,R0),q,C('#39444b'));[.95,.75,.55,.35].forEach(r=>line(circ(X,Y,R0*r),q,C('#8d979d'),ed));for(let j=0;j<8;j++){const a=j*Math.PI/4;line([[X,Y],[X+R0*.95*Math.cos(a),Y+R0*.95*Math.sin(a)]],q,C('#8d979d'),ed,false)}fill(circ(X,Y,R0*.16),q,C('#c9ced1'));
  line([[x+w*.77,y+h*.04],[x+w*.77,y+h*.96]],d,C('#aab3b9',1,.8),ed,false);for(let j=0;j<6;j++)line([[x+w*.82,y+h*(.2+j*.05)],[x+w*.95,y+h*(.2+j*.05)]],q,C('#8f979c'),ed,false);
 }else if(i.k==='med'){
  line(rr(x+1.1,y+1.1,w-2.2,h-2.2,.7),d,C('#949da2'),ed);
  fill(rr(x+w*.18,y+h*.16,w*.64,h*.42,1),q,C('#39444b'));fill(rr(x+w*.27,y+h*.23,w*.46,h*.13,.4),q,C('#c9d6c2'));fill(circ(x+w*.5,y+h*.47,w*.045),q,C('#E5484D'));line(rr(x+w*.18,y+h*.16,w*.64,h*.42,1),q,C('#9aa4aa'),ed);
  warn(x+w*.5,y+h*.78,w*.17,q);
 }else if(i.k==='tfv'){
  const con=!S.lay.sinSen,alto=h>=17,PW=Math.min(13,w*.9,h*(alto?.5:.88)*13/8);if(con)letrero(i,'TABLERO FOTOVOLTAICO',x+(w-PW)/2,alto?y+h*.47:y+(h-PW*8/13)/2,PW);if(con&&!alto)return; // en el chico la placa ocupa la tapa
  const X=x+w*.1,Y=y+h*(con?.07:.2),W=w*.8,B=h*(con?.34:.62);fill(rr(X,Y,W,B,.7),q,C('#39444b'));
  const n=Math.max(4,Math.round(W/2.2));for(let j=0;j<n;j++){const a=X+.5+(W-1)*j/n,b=(W-1)/n;fill([[a+.1,Y+B*.14],[a+b-.1,Y+B*.14],[a+b-.1,Y+B*.86],[a+.1,Y+B*.86]],q,C('#dfe3e5'));fill([[a+b*.3,Y+B*.36],[a+b*.7,Y+B*.36],[a+b*.7,Y+B*.6],[a+b*.3,Y+B*.6]],q,C(j%4===3?'#2F7BFF':'#23292d'))}
  fill([[X+W*.08,Y],[X+W*.4,Y],[X+W*.22,Y+B],[X,Y+B],[X,Y+B*.3]],q,'rgba(255,255,255,.16)');line(rr(X,Y,W,B,.7),q,C('#9aa4aa'),ed);
 }else if(i.k==='caja'){
  line(rr(x+.9,y+.9,w-1.8,h-1.8,.7),d,C('#949da2'),ed);line(rr(x+1.15,y+1.15,w-2.3,h-2.3,.6),d,C('#ffffff',1,.6),ed);
  [[2,2],[w-2,2],[2,h-2],[w-2,h-2]].forEach(([a,b])=>screw(x+a,y+b,q));warn(x+w/2,y+h/2,Math.min(w,h)*.32,q);
 }else if(i.k==='bpc'){
  const e=h*.2;[y,y+h-e].forEach((Y,u)=>{fill([[x,Y],[x+w,Y],[x+w,Y+e],[x,Y+e]],d,C('#aeb5b9'));const n=Math.round(w/2.5);for(let j=0;j<n;j++){const a=x+(j+.32)*w/n,b=w/n*.36;fill([[a,Y+(u?e*.2:0)],[a+b,Y+(u?e*.2:0)],[a+b,Y+(u?e:e*.8)],[a,Y+(u?e:e*.8)]],d,C('#59636a'))}});
  line([[x,y+e],[x+w,y+e]],d,C('#ffffff',1,.8),ed,false);line([[x,y+h-e],[x+w,y+h-e]],d,C('#7f888d'),ed,false);
  for(let X=200;X<w-20;X+=200)line([[x+X,y+e],[x+X,y+h-e]],d,C('#8b9499'),ed,false);
 }
}

/* ---------- Equipos como dibujo ----------
   El mismo trazo que tienen en las hojas de siempre (equipoFrente en render.js), aquí con la perspectiva del muro */
const TITULO={tab:'TABLERO|GENERAL|FOTOVOLTAICO',tfv:'TABLERO|FOTOVOLTAICO',tev:'TABLERO|ELECTROMOVILIDAD',sm:'SM'};
/* Dibuja con fn en mm, con el origen en el punto (x, y) del muro y sus ejes: para textos y logos */
function enSitio(x,y,fn){const o=P(x,y),a=P(x+1,y),b=P(x,y+1);g.save();g.transform((a[0]-o[0])/10,(a[1]-o[1])/10,(b[0]-o[0])/10,(b[1]-o[1])/10,...o);fn();g.restore()}
function textoEn(t,x,y,w,h,col){const L=String(t||'').split(/\||\n/).filter(q=>q.trim());if(!L.length)return;
 enSitio(x+w/2,y+h/2,()=>{let s=Math.min(h*10/(L.length+1.5),60);const f=()=>{g.font=`italic 400 ${s}px "Archivo Narrow","Arial Narrow",Arial,sans-serif`};f();const m=Math.max(...L.map(q=>g.measureText(q).width));if(m>w*9)s*=w*9/m;f();g.textAlign='center';g.textBaseline='middle';g.fillStyle=col;L.forEach((q,j)=>g.fillText(q,0,(j-(L.length-1)/2)*s*1.2))})}
function dibujo(i){
 const{x,y,w,h}=i,c0=i.k==='lib'?i.col||'#FFFFFF':colorEq(i),col=visor.plot?colorPlot(c0):c0,lw=(visor.plot?1.6:1.5)*GL,fondo=visor.plot?'rgba(255,255,255,.55)':'rgba(255,255,255,.1)',mm=Math.min(w,h);
 const caja=(r=0,f=fondo)=>{const o=rr(x,y,w,h,r);fill(o,0,f);line(o,0,col,lw)},ln=(a,b)=>line([a,b],0,col,lw,false),dr=()=>10*lw/kAt(x+w/2,y+h/2); // dr: grosor en mm del muro
 const pastilla=(Y,H)=>{const pw=Math.min(w*.42,H*2.6),ph=pw*.3;line(rr(x+w/2-pw/2,Y-ph/2,pw,ph,ph/2),0,col,lw);enSitio(x+w/2,Y,()=>logoHuawei(g,0,-ph*1.2,ph*4.2,col,dr()*.7))};
 g.lineJoin='round';
 switch(i.k){
  case'inv':caja(mm*.12);pastilla(y+h*.38,h);line(rr(x+w*.41,y+h,w*.18,Math.max(.8,h*.035),0),0,col,lw);break;
  case'sg':caja(mm*.14);enSitio(x+w/2,y+h*.4,()=>logoHuawei(g,0,0,mm*.9,col,dr()*.7));break;
  case'bat':{const t=CAT[i.c],hs=t.hd*(h/batH(i)),ms=(h-hs)/i.mod;caja();for(let j=0;j<i.mod;j++)ln([x,y+hs+j*ms],[x+w,y+hs+j*ms]);[.03,.97].forEach(q=>ln([x+w*q,y],[x+w*q,y+h]));pastilla(y+hs/2,hs);break}
  case'dcdc':caja();pastilla(y+h/2,h);break;
  case'tab':case'tfv':case'tev':case'sm':caja();textoEn(TITULO[i.k],x,y,w,h,col);break;
  case'med':caja(0,visor.plot?'rgba(150,145,140,.35)':'rgba(140,135,130,.78)');enSitio(x+w/2,y+h/2,()=>{g.font=`400 ${mm*6.2}px "Times New Roman",Georgia,serif`;g.textAlign='center';g.textBaseline='middle';g.lineWidth=dr()*.7;g.strokeStyle='#111';g.strokeText('M',0,0)});break;
  case'ev':caja(mm*.25);line(circ(x+w/2,y+h*.35,w*.28),0,col,lw);textoEn('EV',x+w*.25,y+h*.35-w*.25,w*.5,w*.5,col);break;
  case'bc':{caja();const X=x+w*.65,Y=y+h/2,r=h*.35;line(circ(X,Y,r),0,col,lw);[[1,0],[0,1]].forEach(([a,b])=>ln([X-a*r*.86,Y-b*r*.86],[X+a*r*.86,Y+b*r*.86]));break}
  case'caja':caja(0,col+(visor.plot?'33':'4d'));break;
  case'lib':caja();textoEn(i.txt,x,y,w,h,col);break;
  case'gen':caja();textoEn(i.n,x,y,w,h,col);break;
  default:caja();
 }
}

/* ---------- Canalizaciones ---------- */
const DIR={l:[-1,0],r:[1,0],t:[0,-1],b:[0,1]};
/* Un extremo puede estar unido a otra canalización: { x, y, c: su id }, a mitad de camino, o con f: 'a' | 'b' si sigue desde ese extremo suelto.
   (x, y) es el último lugar conocido: si la otra se mueve, la unión la sigue; si se borra, el extremo queda ahí */
const afin=(a,b)=>a===b||(a==='ac'&&b==='int')||(a==='int'&&b==='ac'),enCurso=new Set();
function union(e,o){
 const h=S.cond.find(c=>c.id===e.c);if(!h||h.ty==='cab'||enCurso.has(h.id))return null;enCurso.add(h.id);let r;try{r=route(h)}finally{enCurso.delete(h.id)}if(!r)return null;const L=r.pts,sg=v=>v<0?-1:1;
 if(e.f){const p=e.f==='a'?L[0]:L[L.length-1],q=e.f==='a'?L[1]:L[L.length-2],v=vertical(p,q),k=v?1:0;return{p:[...p],d:(o[k]-p[k])*(q[k]-p[k])>.5?v?[sg(o[0]-p[0]),0]:[0,sg(o[1]-p[1])]:null}} // no se devuelve por encima del otro tubo
 const{p,j}=enLinea(L,[e.x,e.y]);return{p,d:vertical(L[j],L[j+1])?[sg(o[0]-p[0]),0]:[0,sg(o[1]-p[1])]}}
function endp(e,o){ // o: otro extremo, para alinear t=null
 if(e.c!==undefined){const u=union(e,o);if(u)return u}
 if(e.i===undefined)return{p:[e.x,e.y],d:null};
 const i=it(e.i);if(!i)return null;const v=e.s==='t'||e.s==='b',m=Math.min(2,(v?i.w:i.h)/3);let t=e.t;
 if(t==null){const q=v?o[0]:o[1];t=v?(clamp(q,i.x+m,i.x+i.w-m)-i.x)/i.w:(clamp(q,i.y+m,i.y+i.h-m)-i.y)/i.h}
 return{p:v?[i.x+i.w*t,e.s==='t'?i.y:i.y+i.h]:[e.s==='l'?i.x:i.x+i.w,i.y+i.h*t],d:DIR[e.s]};
}
const mid0=e=>{const i=e.i!==undefined&&it(e.i);return i?[i.x+i.w/2,i.y+i.h/2]:[e.x,e.y]};
const vertical=(a,b)=>Math.abs(a[0]-b[0])<Math.abs(a[1]-b[1]);
const limpia=p=>{const o=[...p],J=.6;for(let i=1;i<o.length-1;){const[a,b,c]=[o[i-1],o[i],o[i+1]],r=k=>Math.abs(a[k]-b[k])<J&&Math.abs(b[k]-c[k])<J;if(r(0)||r(1)){o.splice(i,1);i=Math.max(1,i-1)}else i++}return o};
/* Recorrido con esquinas puestas a mano (c.w). Los extremos se alinean solos: al mover un equipo, el tubo sigue a escuadra */
function conEsquinas(p,da,w,q,db){const n=w.length,f=w[0],l=w[n-1],av=da?!!da[1]:null,bv=db?!!db[1]:null,sale=av??(n>1?!vertical(f,w[1]):bv!==null?!bv:vertical(p,f)),llega=bv??(n>1?!vertical(w[n-2],l):!sale);
 return limpia([p,sale?[p[0],f[1]]:[f[0],p[1]],...w,llega?[q[0],l[1]]:[l[0],q[1]],q])}
/* Guarda las esquinas tal como se ven; si el recorrido automático da lo mismo, no hace falta guardarlas */
function fijar(c){const r=route(c);if(!r)return;const w=r.pts.slice(1,-1).map(q=>[...q]);delete c.m;if(!w.length||(w.length===1&&(c.a.i!==undefined||c.b.i!==undefined)))delete c.w;else c.w=w}
/* Deja (x, y) de cada unión donde está ahora y suelta las que perdieron su tubo */
const suelto=e=>{delete e.c;delete e.f};
function asienta(){S.cond.forEach(c=>[c.a,c.b].forEach(e=>{if(e.c===undefined)return;const u=union(e,[e.x,e.y]);if(u)[e.x,e.y]=u.p;else suelto(e)}))}
/* ¿La canalización h cuelga de c, directa o indirectamente? Entonces c no se puede unir a ella */
const cuelga=(h,c,n=0)=>h.id===c.id||n<50&&[h.a,h.b].some(e=>{const q=e.c!==undefined&&S.cond.find(x=>x.id===e.c);return!!q&&cuelga(q,c,n+1)});
/* Canalización del mismo circuito bajo el punto w (cm): un extremo suelto cerca, o un punto del tubo */
function iman(w,ty,cd){
 let b=null;const pon=(d,e)=>{if(!b||d<b.d)b={d,e}};
 S.cond.forEach(h=>{if(h.ty==='cab'||!afin(h.ty,ty)||(cd&&cuelga(h,cd)))return;const L=route(h)?.pts;if(!L)return;
  const f=[['a',h.a,L[0]],['b',h.b,L[L.length-1]]].map(([k,e,p])=>({k,p,d:e.i===undefined&&e.c===undefined?Math.hypot(p[0]-w[0],p[1]-w[1]):1e9})).sort((m,n)=>m.d-n.d)[0];
  if(f.d<6){pon(Math.max(0,f.d-6),{x:f.p[0],y:f.p[1],c:h.id,f:f.k});return}
  const q=enLinea(L,w),R=h.dia/20;if(q.d<R+2.5)pon(Math.max(0,q.d-R),{x:q.p[0],y:q.p[1],c:h.id})});return b}
/* Corre la unión hasta quedar a escuadra con el punto u, si está casi enfrente */
function alinea(e,u){if(e.c===undefined||e.f)return e;const k=endp(e,u).d?.[1]?0:1,n={...e};if(Math.abs(u[k]-(k?e.y:e.x))>4)return e;n[k?'y':'x']=u[k];const p=endp(n,u).p;return Math.abs(p[k]-u[k])<.1?{...n,x:p[0],y:p[1]}:e}
/* Tubos de la hoja con sus uniones resueltas: { C: canalizaciones, pts: recorridos recortados, piezas } */
function empalmes(){const C=S.cond.filter(c=>c.ty!=='cab'),T=C.map(c=>({pts:route(c)?.pts||[],R:c.dia/20})),J=[];
 C.forEach((c,b)=>['a','b'].forEach(kb=>{const e=c[kb],h=e.c===undefined?-1:C.findIndex(x=>x.id===e.c);if(h>=0)J.push({b,kb,h,kh:e.f})}));return{C,...unir(T,J)}}
const correr=(c,dx,dy)=>{[c.a,c.b].forEach(e=>{if(e.x!==undefined){e.x+=dx;e.y+=dy}});if(c.w)c.w=c.w.map(q=>[q[0]+dx,q[1]+dy])};
function route(c){
 if(c.w?.length&&c.ty!=='cab'){const A=endp(c.a,c.w[0]),B=endp(c.b,c.w[c.w.length-1]);return A&&B?{pts:conEsquinas(A.p,A.d,c.w,B.p,B.d),mid:-1}:null}
 let A=endp(c.a,mid0(c.b)),B;if(!A)return null;B=endp(c.b,A.p);if(!B)return null;if(c.a.t==null&&c.a.i!==undefined)A=endp(c.a,B.p);
 const p=A.p,q=B.p,dx=Math.abs(p[0]-q[0]),dy=Math.abs(p[1]-q[1]);
 if(c.ty==='cab'){const da=A.d||c.a.d||[0,1],db=B.d||c.b.d||[0,-1],L=Math.max(5,Math.hypot(dx,dy)*.5),o=[];for(let i=0;i<=28;i++){const t=i/28,u=1-t,w=(j)=>u*u*u*p[j]+3*u*u*t*(p[j]+da[j]*L)+3*u*t*t*(q[j]+db[j]*L)+t*t*t*q[j];o.push([w(0)+Math.sin(t*Math.PI*2)*(da[1]&&db[1]?-1.6:0),w(1)])}return{pts:o,mid:-1}}
 if(dx<.6||dy<.6)return{pts:[p,q],mid:-1};
 const av=A.d?!!A.d[1]:B.d?!B.d[1]:false,bv=B.d?!!B.d[1]:!av;
 if(av!==bv)return{pts:[p,av?[p[0],q[1]]:[q[0],p[1]],q],mid:-1};
 const j=av?1:0,sa=A.d?A.d[j]:0,sb=B.d?B.d[j]:0;let m=(p[j]+q[j])/2;if(sa&&sa===sb)m=sa>0?Math.max(p[j],q[j])+12:Math.min(p[j],q[j])-12;m+=c.m||0;
 return{pts:av?[p,[p[0],m],[q[0],m],q]:[p,[m,p[1]],[m,q[1]],q],mid:1};
}
function fillet(p,R){const o=[p[0]];for(let i=1;i<p.length-1;i++){const a=p[i-1],b=p[i],c=p[i+1],la=Math.hypot(a[0]-b[0],a[1]-b[1]),lc=Math.hypot(c[0]-b[0],c[1]-b[1]),r=Math.min(R,la*.5,lc*.5),s=[b[0]+(a[0]-b[0])/la*r,b[1]+(a[1]-b[1])/la*r],e=[b[0]+(c[0]-b[0])/lc*r,b[1]+(c[1]-b[1])/lc*r],m=[s[0]+e[0]-b[0],s[1]+e[1]-b[1]];
 for(let t=0;t<=10;t++){const h=t/10*Math.PI/2;o.push([m[0]+(s[0]-m[0])*Math.cos(h)+(e[0]-m[0])*Math.sin(h),m[1]+(s[1]-m[1])*Math.cos(h)+(e[1]-m[1])*Math.sin(h)])}}o.push(p[p.length-1]);return o.filter((q,i)=>!i||Math.hypot(q[0]-o[i-1][0],q[1]-o[i-1][1])>1e-4)}
function ribbon(p,w,sx=0,sy=0){const L=[],R=[];for(let i=0;i<p.length;i++){const a=p[Math.max(0,i-1)],b=p[Math.min(p.length-1,i+1)],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1,n=[-(b[1]-a[1])/l*w,(b[0]-a[0])/l*w];L.push([p[i][0]+n[0]+sx,p[i][1]+n[1]+sy]);R.push([p[i][0]-n[0]+sx,p[i][1]-n[1]+sy])}return L.concat(R.reverse())}
function tube(p,r,z,c){ // cilindro con luz desde arriba a la izquierda
 [[1,0,.6],[.86,.06,.8],[.62,.17,.98],[.34,.3,1.13],[.12,.38,1.32]].forEach(([w,o,m])=>fill(ribbon(p,r*w,-r*o,-r*o),z,C(c,m)));
}
/* ---------- Tubo con dos muros: una sola pieza en 3D ----------
   Eje [u, v, y]: u a lo largo del primer muro (0 en la arista, negativo hacia adentro del muro), v separación del muro, y altura.
   En la arista lleva un codo de verdad; cada punto se proyecta con su muro y cerca de la arista se mezclan los dos, así nunca queda cortado. */
function tubo3(pts,z,r,R){
 const sg=izq?-1:1,c=Math.cos(giro),s=Math.sin(giro),d=z*Math.tan(giro/2),V=[-d,z],en3=(x,y)=>{let u=sg*(x-K);if(u<=0){if(d>0)u=Math.min(u,-d);return[u,z,y]}if(d>0)u=Math.max(u,d);return[u*c-z*s,u*s+z*c,y]};
 const E=[],pon=(q,a)=>{const l=E[E.length-1];if(!l||Math.hypot(q[0]-l[0],q[1]-l[1],q[2]-l[2])>.05)E.push(Object.assign(q,{ar:a}))};
 pts.forEach((q,j)=>{const a=pts[j-1];if(a&&(a[0]-K)*(q[0]-K)<0)pon([...V,a[1]+(q[1]-a[1])*(K-a[0])/(q[0]-a[0])],true);pon(en3(...q))});
 const pro=p=>{const a=p[0]+d,b=p[1]-z,q2=a*c+b*s,w=clamp(.5+(q2+a)/20,0,1),u2=p[0]*c+p[1]*s,v2=p[1]*c-p[0]*s,pr=(l,y)=>l===1?P(K+sg*p[0],y,p[1],1):P(K+sg*u2,y,v2,2);
  const de=y=>{if(w<=0)return pr(1,y);if(w>=1)return pr(2,y);const A=pr(1,y),B=pr(2,y);return[A[0]+(B[0]-A[0])*w,A[1]+(B[1]-A[1])*w]},m=de(p[2]),t=de(p[2]+1);return{x:m[0],y:m[1],k:Math.hypot(t[0]-m[0],t[1]-m[1]),l:w<.5?1:2,mx:K+sg*(w<.5?p[0]:u2),w}};
 const mez=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),largo=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
 if(!r)return{eje:E.map(pro),rectos:[],pro}; // cable: ya viene curvo
 const eje=[E[0]],rectos=[];let ini=E[0],codo=false;
 for(let j=1;j<E.length;j++){const a=E[j-1],b=E[j],n=E[j+1];if(!n){rectos.push([ini,b,codo,false]);eje.push(b);break}
  const la=largo(a,b),lb=largo(b,n),cs=clamp(((b[0]-a[0])*(n[0]-b[0])+(b[1]-a[1])*(n[1]-b[1])+(b[2]-a[2])*(n[2]-b[2]))/(la*lb),-.99,1),an=Math.acos(cs);if(an<.02)continue;
  const rad=b.ar&&giro<0?Math.max(R*1.2,Math.min(r,(z*1.414-R)/.414)):r,T=Math.min(rad*Math.tan(an/2),la/2,lb/2),A=mez(b,a,T/la),B=mez(b,n,T/lb),w=Math.cos(an/2);
  rectos.push([ini,A,codo,true]);for(let i=0;i<=12;i++){const t=i/12,p=(1-t)*(1-t),q=2*t*(1-t)*w,o=t*t,D=p+q+o;eje.push(A.map((v,i)=>(p*v+q*b[i]+o*B[i])/D))}ini=B;codo=true}
 return{eje:eje.map(pro),rectos,pro}}
/* Franja de ancho w (en radios), corrida o radios hacia la luz */
function franja(e,R,w,o,col){const L=[],D=[];e.forEach((q,i)=>{const a=e[Math.max(0,i-1)],b=e[Math.min(e.length-1,i+1)],l=Math.hypot(b.x-a.x,b.y-a.y)||1,r=R*q.k,n=[-(b.y-a.y)/l,(b.x-a.x)/l],h=-(n[0]+n[1])*o*r;L.push([q.x+n[0]*(h+r*w),q.y+n[1]*(h+r*w)]);D.push([q.x+n[0]*(h-r*w),q.y+n[1]*(h-r*w)])});
 g.beginPath();L.concat(D.reverse()).forEach((q,i)=>i?g.lineTo(...q):g.moveTo(...q));g.closePath();g.fillStyle=col;g.fill()}
const LUZ=[[1,0,.6],[.86,.06,.8],[.62,.17,.98],[.34,.3,1.13],[.12,.38,1.32]];
function tuboL(c,pts,R,z,base){
 const t=tubo3(pts,z,R*4.2,R),e=t.eje.filter((q,i,a)=>!i||Math.hypot(q.x-a[i-1].x,q.y-a[i-1].y)>.01);if(e.length<2)return;LUZ.forEach(([w,o,m])=>franja(e,R,w,o,C(base,m)));
 t.rectos.forEach(([a,b,c0,c1],j)=>{const l=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);if(l<2.5)return;const u=b.map((v,i)=>(v-a[i])/l),en=s=>a.map((v,i)=>v+u[i]*s),anillo=(s,h,w,m)=>{const q=[t.pro(en(s-h)),t.pro(en(s+h))];[[1,0,.55],[.86,.06,.78],[.6,.18,.97],[.3,.32,1.14]].forEach(([x,o,k])=>franja(q,R*w,x,o,C(base,k*m)))};
  if(c0)anillo(1,1,1.14,.96);if(c1)anillo(l-1,1,1.14,.96);if(!j&&c.a.i!==undefined)anillo(.9,.9,1.3,.86);if(j===t.rectos.length-1&&c.b.i!==undefined)anillo(l-.9,.9,1.3,.86);
  if(l>28){const n=Math.max(1,Math.round(l/70));for(let i=0;i<n;i++){const s=l*(i+.5)/n,p=en(s),q=t.pro(p),v=Math.abs(u[2])>.5,m=v?[1,0]:[0,1];if(q.w>0&&q.w<1)continue; // la abrazadera va pegada a su muro
   const L0=LADO;LADO=q.l;fill(ribbon([[q.mx-m[0]*R*2,p[2]-m[1]*R*2],[q.mx+m[0]*R*2,p[2]+m[1]*R*2]],.75),.4,C('#A9B1B5',.95));[-1,1].forEach(k=>fill(circ(q.mx+m[0]*R*1.62*k,p[2]+m[1]*R*1.62*k,.32),.5,C('#5b6469')));LADO=L0;anillo(s,.75,1.12,S.lay.col?.8:1.04)}}})}
const MAT={emt:'#B9C0C4',pvc:'#9BA3A8',bco:'#EDEFEF'},WIRE={r:'#D5252B',k:'#24282B',a:'#4A5055',c:'#6E7E8A',g:'#4FA83D'};
const colorOf=c=>S.lay.col?CIR[c.ty][1]:MAT[c.mat]||MAT.emt;
let REC=new Map(); // recorridos recortados donde va un codo, solo mientras se dibuja
/* T, codo o copla de una unión */
function pieza(u,C_,sh){
 const c=C_[u.b],z=Math.max(c.dia,C_[u.h].dia)/20+.7;wallMean=medias[muroDe(u.p[0])-1]||medias[0];
 if(S.lay.lin){if(!sh){const q=P(...u.p,2);g.beginPath();g.arc(q[0],q[1],(u.tipo==='te'?3.4:1.1)*GL,0,7);g.fillStyle=CIR[c.ty][1];g.fill()}return}
 const base=colorOf(c);u.tubos.forEach(({pts,R})=>{const p=fillet(pts,R*4.2);if(sh)shadow(ribbon(p,R),kAt(...p[0]),1.1,1.7,2.4,.3);
  else if(K!==null){const e=tubo3(pts,z,R*4.2,R).eje.filter((q,i,a)=>!i||Math.hypot(q.x-a[i-1].x,q.y-a[i-1].y)>.01);if(e.length>1)LUZ.forEach(([w,o,m])=>franja(e,R,w,o,C(base,m)))}else tube(p,R,z,base)})}
function cond(c,sh){
 const r=route(c);if(!r)return;if(!S.lay.lin&&REC.has(c.id))r.pts=REC.get(c.id);wallMean=medias[muroDe(r.pts[0][0])-1]||medias[0];
 if(c.ty==='cab'){[...c.cols].forEach((w,j)=>{const o=(j-(c.cols.length-1)/2)*1.25,p=r.pts.map(q=>[q[0]+o,q[1]+(c.b.s==='l'||c.b.s==='r'||c.b.d?.[0]?o:0)]),R=w==='a'?.75:.45;if(S.lay.lin){if(!sh)line(p,4,WIRE[w],1.3*GL,false)}else if(sh)shadow(ribbon(p,R),kAt(...p[0]),.7,1.1,1.3,.35);else if(K!==null){const e=tubo3(p,4,0,R).eje;LUZ.forEach(([a,o,m])=>franja(e,R,a,o,C(WIRE[w],m)))}else tube(p,R,4,WIRE[w])});return}
 if(S.lay.lin){if(!sh){g.lineJoin='round';line(r.pts,2,CIR[c.ty][1],2.2*GL,false)}return} // como líneas: del color del circuito
 const R=c.dia/20,z=R+.6,p=fillet(r.pts,R*4.2),k=kAt(...p[0]);
 if(sh){shadow(ribbon(p,R),k,1.1,1.7,2.4,.42);return}
 const base=colorOf(c);if(K!==null){tuboL(c,r.pts,R,z,base);return}
 tube(p,R,z,base);
 const P0=r.pts,ring=(x,y,ux,uy,l,w,m)=>{const s=[[x-ux*l,y-uy*l],[x+ux*l,y+uy*l]];[[1,0,.55*m],[.86,.06,.78*m],[.6,.18,.97*m],[.3,.32,1.14*m]].forEach(([a,o,t])=>fill(ribbon(s,w*a,-w*o*Math.abs(uy),-w*o*Math.abs(ux)),z+.1,C(base,t)))};
 for(let i=0;i<P0.length-1;i++){const a=P0[i],b=P0[i+1],l=Math.hypot(b[0]-a[0],b[1]-a[1]);if(l<1)continue;const u=[(b[0]-a[0])/l,(b[1]-a[1])/l],b0=i?Math.min(R*4.2,l/2):0,b1=i<P0.length-2?Math.min(R*4.2,l/2):0;
  if(b0)ring(a[0]+u[0]*b0,a[1]+u[1]*b0,...u,1.1,R*1.14,.96);if(b1)ring(b[0]-u[0]*b1,b[1]-u[1]*b1,...u,1.1,R*1.14,.96);
  if(!i&&c.a.i!==undefined)ring(a[0]+u[0]*.9,a[1]+u[1]*.9,...u,.9,R*1.3,.86);if(i===P0.length-2&&c.b.i!==undefined)ring(b[0]-u[0]*.9,b[1]-u[1]*.9,...u,.9,R*1.3,.86);
  const f=l-b0-b1;if(f>28){const n=Math.max(1,Math.round(f/70));for(let j=0;j<n;j++){const t=b0+f*(j+.5)/n,x=a[0]+u[0]*t,y=a[1]+u[1]*t,m=[-u[1],u[0]];
   const e=ribbon([[x-m[0]*R*2,y-m[1]*R*2],[x+m[0]*R*2,y+m[1]*R*2]],.75);fill(e,.4,C('#A9B1B5',.95));[-1,1].forEach(s=>fill(circ(x+m[0]*R*1.62*s,y+m[1]*R*1.62*s,.32),.5,C('#5b6469')));ring(x,y,...u,.75,R*1.12,S.lay.col?.8:1.04)}}}
}

/* ---------- Escena ---------- */
const box=i=>[i.x,i.y,i.x+i.w,i.y+i.h],hit2=(a,b,e=.5)=>a[0]<b[2]-e&&a[2]>b[0]+e&&a[1]<b[3]-e&&a[3]>b[1]+e;
const zoneOf=i=>[i.x-i.cl[0],i.y-i.cl[2],i.x+i.w+i.cl[1],i.y+i.h+i.cl[3]];
function conflicts(){const o=[];S.items.forEach(a=>{if(!MAIN[a.k]&&a.k!=='zona')return;S.items.forEach(b=>{if(a===b)return;const zb=a.k==='zona';if(!MAIN[b.k]&&!(zb&&b.k!=='zona'))return;if(hit2(zoneOf(a),box(b)))o.push([a,b])})});return o}
function chip(x,y,t,k,bg='rgba(255,255,255,.94)',fg='#082537'){g.font=`600 ${12*k}px Montserrat,Arial,sans-serif`;g.textAlign='center';g.textBaseline='middle';const w=g.measureText(t).width+12*k,h=20*k;g.fillStyle=bg;g.beginPath();g.roundRect(x-w/2,y-h/2,w,h,5*k);g.fill();g.fillStyle=fg;g.fillText(t,x,y+.5*k)}
function hatch(i,c,k){const b=zoneOf(i),o=[[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]]];g.save();fill(o,0,c+'2e');path(o,0);g.clip();g.beginPath();for(let s=b[0]-(b[3]-b[1]);s<b[2];s+=9){dobla([[s,b[3]],[s+b[3]-b[1],b[1]]],0,false).forEach((q,j)=>j?g.lineTo(...q):g.moveTo(...q))}g.strokeStyle=c+'88';g.lineWidth=1*k;g.stroke();g.restore();g.setLineDash([7*k,5*k]);line(o,0,c,1.8*k);g.setLineDash([])}
function lineaPiso(k){const y=pisoDe(S);if(y===null)return;const X=S.items.flatMap(i=>[i.x,i.x+i.w]),a=Math.min(K!==null&&izq?-S.L.cw:0,...X)-10,b=Math.max(S.cw+(K!==null&&!izq?S.L.cw:0),...X)+10,F=dobla([[a,y],[b,y]],0,false),p=F[0],q=F[1],t=()=>{g.beginPath();F.forEach((r,j)=>j?g.lineTo(...r):g.moveTo(...r));g.stroke()};
 g.strokeStyle='rgba(8,37,55,.6)';g.lineWidth=3.4*k;t();g.setLineDash([10*k,5*k]);g.strokeStyle='#fff';g.lineWidth=1.6*k;t();g.setLineDash([]);
 const x=Math.max(p[0],0)+12*k,u=(x-p[0])/((q[0]-p[0])||1);g.font=`600 ${12*k}px Montserrat,Arial,sans-serif`;const w=g.measureText('NIVEL DE PISO ±0,00').width+12*k;chip(x+w/2,p[1]+(q[1]-p[1])*u-13*k,'NIVEL DE PISO ±0,00',k)}
function leyenda(k,W,A){ // qué circuito es cada color: en el muro el rojo es batería y en los planos, subterránea
 const T=Object.keys(CIR).filter(t=>S.cond.some(c=>c.ty===t));if(!T.length)return;g.font=`600 ${12*k}px Montserrat,Arial,sans-serif`;
 const f=19*k,w=Math.max(...T.map(t=>g.measureText(CIR[t][0]).width))+46*k,h=f*T.length+12*k,x=W-w-12*k,y=A-h-12*k;
 g.fillStyle='rgba(255,255,255,.94)';g.beginPath();g.roundRect(x,y,w,h,5*k);g.fill();g.textAlign='left';g.textBaseline='middle';
 T.forEach((t,j)=>{const Y=y+6*k+f*(j+.5);g.fillStyle=CIR[t][1];g.fillRect(x+9*k,Y-2.5*k,20*k,5*k);g.fillStyle='#082537';g.fillText(CIR[t][0],x+36*k,Y+.5*k)})}
function scene(k,edit){
 if(!H)return;const cf=conflicts(),bad=new Set(cf.flatMap(c=>[c[0].id]));
 S.items.forEach(i=>{const z=i.k==='zona';if(z?edit:(S.lay.clr&&i.cl.some(v=>v)))hatch(i,z||bad.has(i.id)?'#E5484D':'#FAB704',k)});
 lineaPiso(k);const vis=S.items.filter(i=>i.k!=='zona');
 const U=empalmes();REC=new Map(U.C.map((c,j)=>[c.id,U.pts[j]]).filter(q=>q[1].length>1));S.cond.forEach(c=>cond(c,true));U.piezas.forEach(u=>pieza(u,U.C,true));
 vis.forEach(i=>{if(plano2(i)||i.fotoId&&imgs[i.fotoId]&&imgs[i.fotoId].alpha)return;partes(i).forEach(i=>enParte(i,()=>{const o=rr(i.x,i.y,i.w,i.h,radOf(i)),q=kAt(i.x+i.w/2,i.y+i.h/2),d=i.d;shadow(o,q,d*.22,d*.42,d*.9,.36);shadow(o,q,.4,.9,1.8,.5)}))});
 S.cond.filter(c=>c.ty!=='cab').forEach(c=>cond(c));U.piezas.forEach(u=>pieza(u,U.C));REC=new Map();S.cond.filter(c=>c.ty==='cab').forEach(c=>cond(c));
 [...vis].sort((a,b)=>(a.k==='bpc'?0:1)-(b.k==='bpc'?0:1)).forEach(i=>partes(i).forEach(q=>enParte(q,()=>item(q))));
 return cf;
}
const small=(el,m=1800)=>{const k=Math.min(1,m/Math.max(el.width,el.height)),c=document.createElement('canvas');c.width=el.width*k;c.height=el.height*k;c.getContext('2d').drawImage(el,0,0,c.width,c.height);return c};
const hasA=c=>{const s=small(c,60),d=s.getContext('2d').getImageData(0,0,s.width,s.height).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i]<40)n++;return n>d.length/4*.02};
function measure(){medias=[S.quad,...(S.L?[quadL(S)]:[])].map(medir);wallMean=medias[0]}
function medir(Q){const s=small(photo,120),x=s.getContext('2d'),d=x.getImageData(0,0,s.width,s.height).data,k=s.width/photo.width,q=Q.map(p=>[p[0]*k,p[1]*k]),px=[[],[],[]];
 const ins=(X,Y)=>{for(let i=0;i<4;i++){const a=q[i],b=q[(i+1)%4];if((b[0]-a[0])*(Y-a[1])-(b[1]-a[1])*(X-a[0])<0)return false}return true};
 for(let y=0;y<s.height;y++)for(let X=0;X<s.width;X++)if(ins(X,y)){const o=(y*s.width+X)*4;for(let c=0;c<3;c++)px[c].push(d[o+c])}
 return px[0].length>9?px.map(a=>a.sort((m,n)=>m-n)[Math.floor(a.length*.6)]):medias[0]}

const kids=i=>S.items.filter(k=>k.par===i.id);
/* Ningún equipo queda a caballo de la arista (la bandeja y las zonas sí pueden): pasa al muro donde está su centro, o al que indique dir. Devuelve cuánto se corrió */
function encaja(i,dir=0){const k=aristaDe(S);if(k===null||i.k==='bpc'||i.k==='zona'||i.x>=k||i.x+i.w<=k)return 0;const d=((dir?dir>0:i.x+i.w/2>=k)?k:k-i.w)-i.x;i.x+=d;return d}
const encajar=(i,dir)=>{const d=encaja(i,dir);if(d)kids(i).forEach(k=>{k.x+=d})};
function encajarTodo(){S=proyecto().muro;S.items.filter(i=>!i.par).forEach(i=>encajar(i));S.items.filter(i=>i.par).forEach(i=>encaja(i))}
/* Cambia el ancho del primer muro: lo que está en el segundo se corre con la arista */
function ancho(n){S=proyecto().muro;const k=aristaDe(S),d=n-S.cw;S.cw=n;if(k===null||S.L.lado==='izq')return;S.items.forEach(i=>{if(i.x+i.w/2>k)i.x+=d});S.cond.forEach(c=>{[c.a,c.b].forEach(e=>{if(e.x>k)e.x+=d});c.w?.forEach(q=>{if(q[0]>k)q[0]+=d})});encajarTodo()}
function snapMove(i,x,y){
 guides=[];const T=1.6,o=S.items.filter(b=>b!==i&&b.par!==i.id&&b.k!=='zona');let bx=null,by=null;
 o.forEach(b=>{[[b.x,x],[b.x+b.w,x+i.w],[b.x+b.w/2,x+i.w/2],[b.x+b.w,x],[b.x,x+i.w]].forEach(([t,s])=>{const d=t-s;if(Math.abs(d)<T&&(!bx||Math.abs(d)<Math.abs(bx.d)))bx={d,t,b}});
  [[b.y,y],[b.y+b.h,y+i.h],[b.y+b.h/2,y+i.h/2],[b.y+b.h,y],[b.y,y+i.h]].forEach(([t,s])=>{const d=t-s;if(Math.abs(d)<T&&(!by||Math.abs(d)<Math.abs(by.d)))by={d,t,b}})});
 if(bx)x+=bx.d;if(by)y+=by.d;
 if(bx)guides.push([[bx.t,Math.min(y,bx.b.y)-6],[bx.t,Math.max(y+i.h,bx.b.y+bx.b.h)+6]]);if(by)guides.push([[Math.min(x,by.b.x)-6,by.t],[Math.max(x+i.w,by.b.x+by.b.w)+6,by.t]]);
 let L=null,R=null;o.forEach(b=>{if(!MAIN[b.k]||b.y>y+i.h||b.y+b.h<y)return;if(b.x+b.w<=x&&(!L||b.x+b.w>L.x+L.w))L=b;if(b.x>=x+i.w&&(!R||b.x<R.x))R=b});
 const m=b=>(Math.max(y,b.y)+Math.min(y+i.h,b.y+b.h))/2;if(L)guides.push([[L.x+L.w,m(L)],[x,m(L)],f1(x-L.x-L.w)+' cm']);if(R)guides.push([[x+i.w,m(R)],[R.x,m(R)],f1(R.x-x-i.w)+' cm']);
 return[x,y];
}
const hitItem=p=>{for(let j=S.items.length-1;j>=0;j--){const i=S.items[j],[x,y]=unP(...p,prof(i));if(x>=i.x&&x<=i.x+i.w&&y>=i.y&&y<=i.y+i.h)return i}return null};
const segD=(p,a,b)=>{const l=(b[0]-a[0])**2+(b[1]-a[1])**2,t=l?clamp(((p[0]-a[0])*(b[0]-a[0])+(p[1]-a[1])*(b[1]-a[1]))/l,0,1):0;return Math.hypot(p[0]-a[0]-t*(b[0]-a[0]),p[1]-a[1]-t*(b[1]-a[1]))};
function hitCond(p,r0){let best=null;S.cond.forEach(c=>{const r=route(c);if(!r)return;for(let j=0;j<r.pts.length-1;j++){const q=dobla([r.pts[j],r.pts[j+1]],2,false),d=Math.min(...q.slice(1).map((b,n)=>segD(p,q[n],b)))-(c.ty==='cab'?(c.cols.length-1)*.625:c.dia/20)*kAt(...r.pts[0]);if(d<r0&&(!best||d<best.d))best={d,c,j,r}}});return best}
/* Dónde se engancha un extremo: un equipo, otra canalización del mismo circuito (ty), o el muro. cd: la canalización que se está moviendo */
const anchor=(p,ty,cd)=>engancha(unP(...p,3),ty,cd);
const engancha=(w,ty,cd)=>{const a=ancla(w);if(!ty||ty==='cab')return a;const m=iman(w,ty,cd);if(!m)return a;if(a.i!==undefined){const i=it(a.i),d=Math.hypot(w[0]-clamp(w[0],i.x,i.x+i.w),w[1]-clamp(w[1],i.y,i.y+i.h));if(d<=2||d<m.d)return a}return m.e};
function ancla(w,reach=5){let b=null;S.items.forEach(i=>{if(i.k==='zona')return;const c=[clamp(w[0],i.x,i.x+i.w),clamp(w[1],i.y,i.y+i.h)];if(Math.hypot(c[0]-w[0],c[1]-w[1])>reach)return;
 [['l',Math.abs(w[0]-i.x)],['r',Math.abs(w[0]-i.x-i.w)],['t',Math.abs(w[1]-i.y)],['b',Math.abs(w[1]-i.y-i.h)]].forEach(([s,d])=>{if(!b||d<b.d)b={d,e:{i:i.id,s,t:clamp(s==='l'||s==='r'?(w[1]-i.y)/i.h:(w[0]-i.x)/i.w,.08,.92)}}})});return b?b.e:fr(w[0],w[1])}

/* ---------- Unión con la plataforma ---------- */
const ID={s:1,x:0,y:0};
function prep(){ // toma el muro del proyecto abierto y recalcula la perspectiva si cambió
 S=proyecto().muro;photo=img(S.foto);if(!photo||!S.quad)return false;V=ID;
 const k=JSON.stringify([S.foto,photo.width,S.quad,S.cw,S.ch,S.L]);if(k!==clave){if(!clave.startsWith(JSON.stringify([S.foto]).slice(0,-1)))H=null;clave=k;calib();if(!drag)measure()}
 return!!H}
const nuevo=()=>{const h=herramienta();if(!h.t.startsWith('mcan:'))return null;const[ty,cols]=h.t.slice(5).split('-');return{ty,cols,a:h.a,p:h.p,q:h.q||[]}};
const colorDe=n=>n.ty==='cab'?WIRE[n.cols[0]]:CIR[n.ty][1];
const tipoDe=v=>v?.anchoCm===42.5?'lc0':v?.anchoCm===49?'map0':null;
// Los inversores del muro llevan el modelo elegido en Equipos cuando el cuerpo es el mismo
function nombrar(){S=proyecto().muro;const I=invSel();S.items.filter(i=>i.k==='inv'&&!i.modelo).forEach((i,j)=>{const v=I[j]||I[0];if(!v?.anchoCm||!i.elegido&&tipoDe(v)!==i.c)return;i.n=v.modelo.replace('Huawei ','Inversor ');if(i.elegido&&(Math.abs(i.w-v.anchoCm)>.1||Math.abs(i.h-v.altoCm)>.1))cuerpo(i,v)})}
/* Cambió el inversor del proyecto. Si el emplazamiento sigue tal como se puso, se arma de nuevo con el inversor nuevo; si ya se le movió algo, solo cambia el inversor en su lugar */
const firma=()=>{const t=JSON.stringify([S.items,S.cond.map(c=>({...c,mat:0}))]);let h=0;for(let i=0;i<t.length;i++)h=h*31+t.charCodeAt(i)|0;return h};
const PAR_FASE={lc0:{5:3,6:4},map0:{3:5,4:6}}; // el mismo emplazamiento con el SmartGuard de la otra fase
function actualizar(){S=proyecto().muro;const e=S.empl;if(e&&e.f===firma()&&prep()){const id=S.id;S.id=e.id;usar(PAR_FASE[base()]?.[e.n]??e.n);S.id=Math.max(S.id,id)}else nombrar()}
/* De qué plano parte el inversor del proyecto: por su cuerpo o, si es otra familia, por la fase */
const base=()=>tipoDe(invSel()[0])||(tiene('tri')?'map0':'lc0');
function usar(n){
 if(!prep())return;const[,w0,fn]=PRE[n],id0=S.id;S.items=S.items.filter(i=>i.k==='zona');S.cond=[];const z=new Set(S.items.map(i=>i.id));fn();const w=adapta(S.items.filter(i=>!z.has(i.id)),w0,invSel()[0]);
 const ar=aristaDe(S),L=ar===null?0:corte(S.items.filter(i=>!z.has(i.id)),w),full=S.modoEsc!=='linea'&&S.ch>=190&&S.ch<=320&&(S.cw>=120||ar!==null),c=full?[S.cw/2,0]:unP(photo.width/2,photo.height/2),dx=ar===null?c[0]-w/2:ar-L,piso=pisoDe(S),dy=piso!==null?piso-PISO:full?S.ch-PISO:c[1]-100;
 S.items.forEach(i=>{if(!z.has(i.id)){i.x+=dx;i.y+=dy}});
 S.cond.forEach(k=>[k.a,k.b].forEach(e=>{if(e.x!==undefined){e.x+=dx;e.y+=dy;if(full&&Math.abs(e.y-dy)<.1)e.y=0}}));
 sel=null;nombrar();if(ar!==null){encajarTodo();const[a,b]=S.L.lado==='izq'?[S.L.cw,S.cw]:[S.cw,S.L.cw];if(L>a+.5||w-L>b+.5)aviso(`Este emplazamiento usa ${f1(L)} cm a la izquierda de la esquina y ${f1(w-L)} cm a la derecha; los muros miden ${f1(a)} y ${f1(b)} cm.`,true)}
 else if(w>S.cw&&full)aviso(`Este emplazamiento usa ${f1(w)} cm y el rectángulo mide ${f1(S.cw)} cm.`,true);
 S.empl={n,id:id0,f:firma()}}
/* Por dónde se dobla un emplazamiento en la L: antes del tablero, como en los planos en esquina; si no hay, entre dos equipos */
function corte(I,w){const t=I.find(i=>i.k==='tab');if(t)return t.x;const J=I.filter(i=>i.k!=='bpc'),x=J.map(i=>i.x).filter(v=>v>1&&!J.some(i=>i.x<v-.1&&i.x+i.w>v+.1)&&J.some(i=>i.x<v));return x.sort((a,b)=>Math.abs(a-w/2)-Math.abs(b-w/2))[0]??w}
function agregar(c,q,o={}){if(!prep())return;const p=unP(q.x,q.y);let i;if(c==='elegido'){const v=invSel()[0],k=tipoDe(v)||'map0';i=mk(k,0,0,{n:v.modelo.replace('Huawei ','Inversor '),w:v.anchoCm,h:v.altoCm,...(v.profCm?{d:v.profCm}:{}),elegido:true,...(v.cl?{cl:[...v.cl]}:{})})}else i=mk(c,0,0,o);i.x=p[0]-i.w/2;i.y=p[1]-i.h/2;if(i.k==='bat'&&pisoDe(S)!==null)i.y=pisoDe(S)-i.h;encaja(i);sel=i.id;return i}
// Caja DC, caja AC y sus cables, a la misma distancia que en los planos. false si el inversor ya tiene cajas
function conCajas(id){S=proyecto().muro;const i=it(id);if(i?.k!=='inv'||kids(i).some(k=>k.k==='caja'))return false;cajas(i,{ac:1,bat:tiene('bat'),sinTubos:true});return true}
/* Extremos de un cable a la vista: sale por abajo de un equipo y entra por arriba del otro, o por los lados si están a la misma altura */
function ladosCable(a,b,wa,wb){const A=it(a.i),B=it(b.i),pon=(e,i,s,w)=>{e.s=s;e.t=clamp(s==='l'||s==='r'?(w[1]-i.y)/i.h:(w[0]-i.x)/i.w,.08,.92)};if(!A||!B)return;const s=B.y>=A.y+A.h-1?'bt':A.y>=B.y+B.h-1?'tb':A.x<B.x?'rl':'lr';pon(a,A,s[0],wa);pon(b,B,s[1],wb)}
const borrar=()=>quitar([sel]);
function quitar(ids){S=proyecto().muro;asienta();const Q=new Set(ids);S.items=S.items.filter(i=>!Q.has(i.id));S.items.forEach(i=>{if(Q.has(i.par))delete i.par});S.cond=S.cond.filter(c=>!Q.has(c.id)&&!Q.has(c.a.i)&&!Q.has(c.b.i));asienta();sel=null}
/* ---------- Varios a la vez ---------- */
/* Equipo o canalización bajo el punto, con la misma prioridad que al arrastrar */
function en1(p0,r){if(!prep())return null;const p=[p0.x,p0.y],i=hitItem(p);if(i&&i.k!=='zona')return i.id;const c=hitCond(p,r*.65);return c?c.c.id:i?i.id:null}
/* Contorno de cada uno en px de la foto: [{ id, pts, cierra }] */
function contornos(){if(!prep())return[];return[...S.items.map(i=>({id:i.id,cierra:true,pts:[[i.x,i.y],[i.x+i.w,i.y],[i.x+i.w,i.y+i.h],[i.x,i.y+i.h]].map(q=>cruza(i)?P(...q,prof(i)):en(i,()=>P(...q,prof(i))))})),...S.cond.map(c=>({id:c.id,pts:dobla(route(c)?.pts||[],2,false)}))].filter(q=>q.pts.length>1)}
/* Lleva completo un cable o una canalización. Se calcula siempre desde donde partió: un extremo sigue unido mientras queda junto
   a un equipo (se corre por su borde) y se suelta al alejarlo; si llega a otro, se une a ese */
const partida=c=>{const r=route(c)?.pts;return r&&{R:r.map(q=>[...q]),i:[c.a.i,c.b.i],d:[c.a,c.b].map(e=>e.i!==undefined?DIR[e.s]:e.d)}};
function lleva(c,b,dx,dy){const R=b.R,n=R.length;['a','b'].forEach((k,j)=>{const q=R[j?n-1:0],w=[q[0]+dx,q[1]+dy];let e=engancha(w,c.ty,c);if(j&&e.i!==undefined&&e.i===c.a.i&&b.i[0]!==b.i[1])e=fr(...w);
  if(c.ty==='cab'&&e.i===undefined&&b.d[j])e.d=b.d[j];c[k]=e});
 if(c.ty==='cab')return;delete c.m;delete c.w;if(n>2){const w=R.slice(1,-1).map(q=>[q[0]+dx,q[1]+dy]);[[c.a,0,R[0],R[1]],[c.b,n-3,R[n-1],R[n-2]]].forEach(([e,j,p,q])=>{if(e.i===undefined&&e.c===undefined)return;const x=vertical(p,q)?0:1;w[j][x]=endp(e,w[j]).p[x]});c.w=w}}
let viaje=null; // canalizaciones que van solas (sin los equipos a los que están unidas) y cuánto se han movido
/* Mueve juntos los ids, de un punto de la foto a otro. Los tubos unidos por los dos lados a lo que se mueve van completos */
function moverVarios(ids,p0,p1){if(!prep())return;const a=unP(p0.x,p0.y),b=unP(p1.x,p1.y),dx=b[0]-a[0],dy=b[1]-a[1],Q=new Set(ids);S.items.forEach(i=>{if(Q.has(i.par))Q.add(i.id)});
 const va=e=>Q.has(e.i)||Q.has(e.c);viaje||={x:0,y:0,m:new Map(S.cond.filter(c=>Q.has(c.id)&&!va(c.a)&&!va(c.b)).map(c=>[c.id,partida(c)]).filter(q=>q[1]))};viaje.x+=dx;viaje.y+=dy;
 S.items.forEach(i=>{if(Q.has(i.id)){i.x+=dx;i.y+=dy}});S.cond.forEach(c=>{const b=viaje.m.get(c.id);if(b)lleva(c,b,viaje.x,viaje.y);else if(Q.has(c.id)||(c.w&&va(c.a)&&va(c.b)))correr(c,dx,dy)});asienta()}
const acomoda=()=>{viaje=null;encajarTodo();asienta()};
/* Copia los ids; o = punto de la foto que se toma como base, en cm. Un extremo que iba a algo no copiado queda suelto donde estaba */
function copiar(ids,p0){if(!prep())return null;const Q=new Set(ids),cl=v=>JSON.parse(JSON.stringify(v)),items=cl(S.items.filter(i=>Q.has(i.id)));items.forEach(i=>{if(!Q.has(i.par))delete i.par});
 const cond=S.cond.filter(c=>Q.has(c.id)).map(c=>{const n=cl(c),R=route(c)?.pts;let corta=false;['a','b'].forEach(k=>{const e=c[k];if(!R||(e.i!==undefined?Q.has(e.i):e.c===undefined||Q.has(e.c)))return;n[k]=fr(...R[k==='a'?0:R.length-1]);corta=true});
  if(corta&&c.ty!=='cab'){delete n.m;delete n.w;if(R.length>2)n.w=R.slice(1,-1).map(q=>[...q])}return n});
 return items.length+cond.length?{items,cond,o:unP(p0.x,p0.y)}:null}
/* Pega una copia con su base en el punto. Devuelve los ids nuevos */
function pegar(v,p0){if(!prep())return[];const q=unP(p0.x,p0.y),dx=q[0]-v.o[0],dy=q[1]-v.o[1],N=new Map(),n=JSON.parse(JSON.stringify(v));[...n.items,...n.cond].forEach(x=>{N.set(x.id,S.id++)});
 n.items.forEach(i=>{i.id=N.get(i.id);if(i.par!==undefined)i.par=N.get(i.par);i.x+=dx;i.y+=dy});if(n.items.length===1&&n.items[0].k==='bat'&&pisoDe(S)!==null)n.items[0].y=pisoDe(S)-n.items[0].h;
 n.cond.forEach(c=>{c.id=N.get(c.id);correr(c,dx,dy);[c.a,c.b].forEach(e=>{if(e.i!==undefined)e.i=N.get(e.i);if(e.c!==undefined)e.c=N.get(e.c)})});S.items.push(...n.items);S.cond.push(...n.cond);acomoda();return[...N.values()]}
const elegir=id=>{viaje=null;sel=id;drag=null;guides=[]};
function duplicar(){S=proyecto().muro;const i=it(sel),c=S.cond.find(c=>c.id===sel);if(!i&&!c)return;const n=JSON.parse(JSON.stringify(i||c));n.id=S.id++;
 if(i){n.x+=8;n.y+=8;delete n.par;encaja(n);S.items.push(n)}else{const s=c.dia/10*2;[n.a,n.b].forEach(q=>{if(q.f)suelto(q);if(q.i===undefined){q.x+=s;q.y+=s}else if(q.t!=null){const j=it(q.i);q.t=clamp(q.t+s/(q.s==='t'||q.s==='b'?j.w:j.h),.05,.95)}});if(n.w)n.w=n.w.map(q=>[q[0]+s,q[1]+s]);else n.m=(n.m||0)+s;S.cond.push(n);asienta()}sel=n.id}
function modulos(id,n){S=proyecto().muro;const i=it(id),b=i.y+i.h;i.mod=n;i.h=batH(i);i.y=b-i.h}
function mover(dx,dy){S=proyecto().muro;const i=it(sel);if(!i)return false;[i,...kids(i)].forEach(k=>{k.x+=dx;k.y+=dy});encajar(i,Math.sign(dx));asienta();return true}
function agarra(p0,r){
 const p=[p0.x,p0.y],h=herramienta();S=proyecto().muro;drag=null;if(!S.quad)return false;const ok=prep();
 if(h.t==='mcal'){let b=0,m=1e9;const Q=puntosCal();Q.forEach((q,j)=>{const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<m){m=d;b=j}});if(m>r*4)return false;drag={c:b,o:[Q[b][0]-p[0],Q[b][1]-p[1]]};return true}
 if(!ok||h.t.startsWith('mcan:')||h.t.startsWith('mpon:'))return false;
 if(h.t==='mtodo'){drag={all:unP(...p)};return true}
 const sc=S.cond.find(c=>c.id===sel);if(sc){const q=route(sc);if(q)for(const[k,e]of[['a',q.pts[0]],['b',q.pts[q.pts.length-1]]]){const s=P(...e,2);if(Math.hypot(s[0]-p[0],s[1]-p[1])<r*1.4){drag={end:k,cd:sc};return true}}
  if(q&&sc.ty!=='cab')for(let j=1;j<q.pts.length-1;j++){const s=P(...q.pts[j],2);if(Math.hypot(s[0]-p[0],s[1]-p[1])<r){const w=unP(...p);drag={esq:j,cd:sc,o:[q.pts[j][0]-w[0],q.pts[j][1]-w[1]]};return true}}}
 const i=hitItem(p),c=hitCond(p,r*.65);
 if(i&&i.k!=='zona'||i&&!c){sel=i.id;const w=unP(...p,prof(i));drag={it:i,o:[w[0]-i.x,w[1]-i.y],k:kids(i).map(k=>[k,k.x-i.x,k.y-i.y])};return true}
 if(c){sel=c.c.id;const a=c.r.pts[c.j],b=c.r.pts[c.j+1];drag=c.c.ty==='cab'?{cab:c.c,b:partida(c.c),w:unP(...p)}:{cd:c.c,j:c.j,mid:c.r.mid,n:c.r.pts.length,v:Math.abs(a[0]-b[0])<Math.abs(a[1]-b[1]),w:unP(...p)};return true}
 return false}
const puntosCal=()=>S.L?[...S.quad,...S.L.q]:S.quad;
 const mueveExt=(q,eje,d)=>{if(q.i===undefined){q[eje?'y':'x']+=d;return}const i=it(q.i),sv=q.s==='t'||q.s==='b';if(sv===!eje&&q.t!=null)q.t=clamp(q.t+d/(eje?i.h:i.w),.05,.95)};
/* Lleva un extremo a la coordenada v y devuelve hasta dónde llegó (un equipo solo deja correrlo por su borde) */
const extA=(q,eje,v)=>{const o=eje?[0,v]:[v,0];mueveExt(q,eje,v-endp(q,o).p[eje]);return endp(q,o).p[eje]};
function mueveEsquina(c,j,x,y){const R=drag.base,n=R.length,vp=vertical(R[j-1],R[j]),t=[x,y];
 [[j-1,vp?0:1,c.a,0],[j+1,vp?1:0,c.b,n-1]].forEach(([m,eje,ext,fin])=>{if(m!==fin)[j-2,j+2].forEach(s=>{if(R[s]&&(s<j)===(m<j)&&Math.abs(t[eje]-R[s][eje])<1.5)t[eje]=R[s][eje]});if(m===fin)t[eje]=extA(ext,eje,t[eje]);else c.w[m-1][eje]=t[eje]});c.w[j-1]=t}
function mueveTramo(c,j,eje,v){const R=drag.base,n=R.length;if(j>0&&j<n-2)[R[j-1],R[j+2]].forEach(q=>{if(Math.abs(q[eje]-v)<1.5)v=q[eje]});
 if(j===0)v=extA(c.a,eje,v);if(j===n-2)v=extA(c.b,eje,v);if(j>0)c.w[j-1][eje]=v;if(j<n-2)c.w[j][eje]=v}
let raf=0;const pinta=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;visor.pintar()})};
function arrastra(p0){
 const p=[p0.x,p0.y];if(!drag)return;S=proyecto().muro;V=ID;
 if(drag.c!==undefined)(drag.c>3?S.L.q:S.quad)[drag.c%4]=[clamp(p[0]+drag.o[0],-photo.width*.5,photo.width*1.5),clamp(p[1]+drag.o[1],-photo.height*.5,photo.height*1.5)];
 else if(drag.all){const w=unP(...p),d=[w[0]-drag.all[0],w[1]-drag.all[1]];drag.all=w;S.items.forEach(i=>{if(i.k!=='zona'){i.x+=d[0];i.y+=d[1]}});S.cond.forEach(c=>correr(c,...d))}
 else if(drag.cab){const w=unP(...p);lleva(drag.cab,drag.b,w[0]-drag.w[0],w[1]-drag.w[1])}
 else if(drag.it){const i=drag.it,w=unP(...p,prof(i)),[x,y]=snapMove(i,w[0]-drag.o[0],w[1]-drag.o[1]);i.x=x;i.y=y;if(encaja(i))guides=[];drag.k.forEach(([k,a,b])=>{k.x=i.x+a;k.y=y+b})}
 else if(drag.end){const o=drag.end==='a'?'b':'a',n=anchor(p,drag.cd.ty,drag.cd);if(n.i===undefined||n.i!==drag.cd[o].i)drag.cd[drag.end]=n}
 else if(drag.esq||drag.cd?.w){const c=drag.cd,w=unP(...p);if(!drag.base){drag.base=route(c).pts.map(q=>[...q]);c.w=drag.base.slice(1,-1).map(q=>[...q]);delete c.m}
  if(drag.esq)mueveEsquina(c,drag.esq,w[0]+drag.o[0],w[1]+drag.o[1]);else{const a=drag.v?0:1;mueveTramo(c,drag.j,a,drag.base[drag.j][a]+w[a]-drag.w[a])}}
 else if(drag.cd){const c=drag.cd,w=unP(...p),a=drag.v?0:1,d=w[a]-drag.w[a];drag.w=w;const mv=q=>mueveExt(q,a,d);
  if(drag.j===drag.mid)c.m=(c.m||0)+d;else{if(drag.j===0)mv(c.a);if(drag.j===drag.n-2)mv(c.b)}}
 if(drag.c===undefined)asienta();pinta()}
function suelta(){const m=drag&&drag.c!==undefined;if(drag?.all)encajarTodo();if(drag?.cd?.w)fijar(drag.cd);drag=null;guides=[];if(m)clave=clave.replace(/.$/,'')}
// Devuelve true si cambió el diseño
function toca(p0){
 const p=[p0.x,p0.y],h=herramienta(),n=nuevo();guides=[];if(drag){drag=null;return false}if(!prep())return false;
 if(!n){if(h.t==='sel')sel=null;return false}
 const a=anchor(p,n.ty);if(!n.a){h.a=a;h.p=endp(a,[0,0]).p;h.w=unP(...p,3);h.q=[];return false}
 if(a.i!==undefined&&a.i===n.a.i){aviso('Elige un destino distinto del origen.',true);return false}
 if(a.c!==undefined&&a.c===n.a.c&&Math.hypot(a.x-n.a.x,a.y-n.a.y)<5)return false; // segundo clic en el mismo lugar
 if(n.ty!=='cab'&&a.i===undefined&&a.c===undefined){const q=recto(n,unP(...p,3)),u=n.q[n.q.length-1]||n.p;if(Math.hypot(q[0]-u[0],q[1]-u[1])>1)h.q=[...n.q,q];return false} // en el muro: una esquina más
 if(n.ty==='cab')ladosCable(n.a,a,h.w,unP(...p,3));return cerrar(...enfrenta(n,a))}
/* Las uniones de los extremos, a escuadra con lo que tienen al frente */
function enfrenta(n,b){const a=alinea(n.a,n.q[0]||endp(b,n.p).p);return[{...n,a},alinea(b,n.q[n.q.length-1]||endp(a,[b.x??0,b.y??0]).p)]}
function cerrar(n,b){const h=herramienta(),c=mc(n.ty,n.a,b,n.cols?{cols:n.cols}:n.q.length?{w:n.q}:{});if(c.w)fijar(c);sel=c.id;h.t='sel';delete h.a;delete h.p;delete h.q;return true}
/* Mientras se traza: el tramo siguiente va a escuadra desde la última esquina; el primero, según el lado del equipo de donde sale */
function recto(n,w){const u=n.q[n.q.length-1]||n.p,d=!n.q.length&&n.a.c!==undefined&&endp(n.a,w).d,v=d?!!d[1]:!n.q.length&&n.a.i!==undefined?n.a.s==='t'||n.a.s==='b':vertical(u,w);return v?[u[0],w[1]]:[w[0],u[1]]}
const trazando=()=>{const n=nuevo();return!!(n?.a&&n.q.length&&n.ty!=='cab')};
function terminar(){const n=nuevo();S=proyecto().muro;if(!trazando())return false;const u=n.q[n.q.length-1];return cerrar({...n,q:n.q.slice(0,-1)},fr(...u))} // termina en el muro, en la última esquina
/* Lo trazado más el tramo que sigue al cursor, en px de la foto */
function previa(p0){const n=nuevo();if(!n||n.ty==='cab'||!prep())return null;const p=[p0.x,p0.y],b=anchor(p,n.ty),un=b.c!==undefined?P(b.x,b.y,2):null; // un: donde quedaría unida a otra
 if(!n.a)return un&&{pts:[],esq:[],color:colorDe(n),un};const e=un||(b.i!==undefined&&b.i!==n.a.i),w=unP(...p,3);
 const[m,f]=e?enfrenta(n,b):[],pts=e?route({ty:n.ty,a:m.a,b:f,w:n.q})?.pts:[n.p,...n.q,recto(n,w)];return pts&&{pts:dobla(pts,2,false),esq:n.q.map(q=>P(...q,2)),color:colorDe(n),un}}
/* Agrega un escalón (2 esquinas) en el tramo tocado, o en el más largo de la canalización elegida. Un tramo recto entre dos extremos fijos hace un rodeo (4) */
function doblar(p0,r){
 if(!prep())return false;let c,j,w;if(p0){const h=hitCond([p0.x,p0.y],r);if(!h||h.c.ty==='cab')return false;c=h.c;j=h.j;w=unP(p0.x,p0.y)}else{c=S.cond.find(c=>c.id===sel);if(!c||c.ty==='cab')return false}
 const R=route(c)?.pts,l=k=>Math.hypot(R[k+1][0]-R[k][0],R[k+1][1]-R[k][1]);if(!R)return false;if(!p0){j=0;for(let k=1;k<R.length-1;k++)if(l(k)>l(j))j=k;w=[(R[j][0]+R[j+1][0])/2,(R[j][1]+R[j+1][1])/2]}
 const a=R[j],b=R[j+1],n=R.length,L=l(j),e=vertical(a,b)?1:0,o=1-e,D=Math.max(12,c.dia*.35),pt=(x,y)=>e?[y,x]:[x,y];if(L<15){aviso('Ese tramo es muy corto para agregarle esquinas.',true);return false}
 const s=clamp(w[e],Math.min(a[e],b[e])+L*.25,Math.max(a[e],b[e])-L*.25),B=a[o],hacia=v=>{const d=v-B;return B+(Math.abs(d)>2*D?1:-1)*(Math.sign(d)||1)*D};let W;
 if(j+1<n-1){const y=hacia(R[j+2][o]);W=[...R.slice(1,j+1),pt(s,B),pt(s,y),pt(b[e],y),...R.slice(j+2,n-1)]}
 else if(j>0){const y=hacia(R[j-1][o]);W=[...R.slice(1,j),pt(a[e],y),pt(s,y),pt(s,B)]}
 else{const q=Math.min(L*.2,15)*Math.sign(b[e]-a[e]);W=[pt(s-q,B),pt(s-q,B+D),pt(s+q,B+D),pt(s+q,B)]}
 c.w=W.map(q=>[...q]);delete c.m;sel=c.id;return true}
function simple(){S=proyecto().muro;const c=S.cond.find(c=>c.id===sel);if(!c)return;delete c.w;delete c.m;asienta()}
/* Cambia el circuito; lo que está unido a ella cambia también: por un mismo tubo no pasan CC y CA */
function circuito(c,ty){S=proyecto().muro;c.ty=ty;const cola=[c];while(cola.length){const q=cola.pop();S.cond.forEach(x=>{if(x.ty!=='cab'&&!afin(x.ty,ty)&&([x.a,x.b].some(e=>e.c===q.id)||[q.a,q.b].some(e=>e.c===x.id))){x.ty=ty;cola.push(x)}})}}
/* Uniones de la hoja, para las pruebas */
const uniones=()=>{S=proyecto().muro;return empalmes().piezas};
const hay=(p0,r)=>{if(!prep())return false;const p=[p0.x,p0.y],i=hitItem(p);return!!(i&&i.k!=='zona')||!!hitCond(p,r*.65)}; // ¿hay un equipo o una canalización en ese punto?
const ejeTubo=c=>prep()&&K!==null?tubo3(route(c).pts,c.dia/20+.6,c.dia/20*4.2,c.dia/20).eje:null; // para las pruebas
const nEsquinas=c=>{S=proyecto().muro;return Math.max(0,(route(c)?.pts.length||2)-2)};
function dibujar(c,im,edita){
 if(im)c.drawImage(im,0,0);if(!prep()&&herramienta().t!=='mcal')return;const t=c.getTransform(),h=herramienta(),W=c.canvas.width,A=c.canvas.height;
 g=c;D=edita?visor.d||1:1;V={s:t.a,x:t.e,y:t.f};const k=edita?D:Math.max(Math.max(W,A)/1300,visor.k||0);GL=k;let bad='',msg='';g.save();g.setTransform(1,0,0,1,0,0);g.imageSmoothingQuality='high';
 if(edita&&h.t==='mcal'){const q=puntosCal().map(p=>[p[0]*V.s+V.x,p[1]*V.s+V.y]),ok=H&&esquinasOk(),der=S.L&&S.L.lado==='der',M4=[[0,1,2,3],...(S.L?[der?[1,4,5,2]:[4,0,3,5]]:[])].map(r=>r.map(j=>q[j])),marco=()=>M4.forEach(r=>{r.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p));g.closePath()});
  g.fillStyle='rgba(4,24,34,.45)';g.beginPath();g.rect(0,0,W,A);marco();g.fill('evenodd');
  if(ok){g.strokeStyle='rgba(250,183,4,.5)';g.lineWidth=k;g.beginPath();for(let i=1;i<6;i++){g.moveTo(...P(S.cw*i/6,0));g.lineTo(...P(S.cw*i/6,S.ch));g.moveTo(...P(0,S.ch*i/6));g.lineTo(...P(S.cw,S.ch*i/6));if(K!==null&&S.L){const u=izq?-1:1;g.moveTo(...P(K+u*S.L.cw*i/6,0));g.lineTo(...P(K+u*S.L.cw*i/6,S.ch));g.moveTo(...P(K,S.ch*i/6));g.lineTo(...P(K+u*S.L.cw,S.ch*i/6))}}g.stroke()}
  g.beginPath();marco();g.strokeStyle=ok?'#FAB704':'#E5484D';g.lineWidth=2.5*k;g.stroke();
  q.forEach(p=>{g.beginPath();g.arc(p[0],p[1],10*k,0,7);g.fillStyle='rgba(8,37,55,.55)';g.fill();g.strokeStyle='#fff';g.lineWidth=2.5*k;g.stroke();g.beginPath();g.arc(p[0],p[1],2*k,0,7);g.fillStyle='#FAB704';g.fill()});
  const m=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];chip(...m(q[0],q[1]),f1(S.cw)+' cm',k);chip(...m(q[0],q[3]),f1(S.ch)+' cm',k);if(S.L)chip(...m(q[der?1:0],q[4]),f1(S.L.cw)+' cm',k);
  if(drag&&drag.c!==undefined){const c=puntosCal()[drag.c],p=q[drag.c],R=62*k,left=p[0]<W/2,lx=left?W-R-14*k:R+14*k,ly=R+14*k,zs=V.s*3.2;g.save();g.beginPath();g.arc(lx,ly,R,0,7);g.fillStyle='#041822';g.fill();g.clip();g.drawImage(photo,lx-c[0]*zs,ly-c[1]*zs,photo.width*zs,photo.height*zs);g.strokeStyle='#FAB704';g.lineWidth=1.2*k;g.beginPath();[[1,0],[0,1]].forEach(([a,b])=>{g.moveTo(lx-R*a,ly-R*b);g.lineTo(lx+R*a,ly+R*b)});g.stroke();g.restore();g.beginPath();g.arc(lx,ly,R,0,7);g.strokeStyle='#fff';g.lineWidth=3*k;g.stroke()}
  if(!ok)bad='Las esquinas se cruzan. Ordénalas como un rectángulo.';
 }else{const cf=scene(k,edita)||[];
  if(edita){const n=nuevo();
  guides.forEach(q=>{g.setLineDash([6*k,4*k]);line([q[0],q[1]],0,'#FAB704',1.5*k,false);g.setLineDash([]);if(q[2]){const a=P(...q[0]),b=P(...q[1]);chip((a[0]+b[0])/2,(a[1]+b[1])/2,q[2],k)}});
  const o=sel&&it(sel),c=sel&&S.cond.find(c=>c.id===sel);
  marcados().forEach(id=>{const i=it(id),c=!i&&S.cond.find(c=>c.id===id);if(i)en(i,()=>line(rr(i.x-1,i.y-1,i.w+2,i.h+2,Math.min(radOf(i)+1,9)),prof(i),'#FAB704',2.2*k));else if(c){const r=route(c);if(r)line(r.pts,c.ty==='cab'?4:c.dia/20,'#FAB704',3*k,false)}});
  if(o)en(o,()=>line(rr(o.x-1,o.y-1,o.w+2,o.h+2,Math.min(radOf(o)+1,9)),prof(o),'#FAB704',2.2*k));
  if(c){const r=route(c);if(r){line(r.pts,c.ty==='cab'?4:c.dia/20,'#FAB704',2*k,false);if(c.ty!=='cab')r.pts.slice(1,-1).forEach(p=>{const q=P(...p,2);g.fillStyle='#FAB704';g.strokeStyle='#082537';g.lineWidth=1.2*k;g.beginPath();g.rect(q[0]-4.5*k,q[1]-4.5*k,9*k,9*k);g.fill();g.stroke()});[r.pts[0],r.pts[r.pts.length-1]].forEach(p=>{const q=P(...p,2);g.beginPath();g.arc(q[0],q[1],7*k,0,7);g.fillStyle='#fff';g.fill();g.strokeStyle='#FAB704';g.lineWidth=3*k;g.stroke()})}}
  if(n&&n.p){const q=P(...n.p,2);g.beginPath();g.arc(q[0],q[1],7*k,0,7);g.fillStyle=colorDe(n);g.fill();g.strokeStyle='#fff';g.lineWidth=2*k;g.stroke()}
  if(cf.length)bad=textoConflicto(cf[0]);msg=n?(!n.a?'Toca el origen':n.ty==='cab'?'Toca el destino':n.q.length?'Otra esquina, el equipo de destino o Enter para terminar':'Toca el destino, o el muro para poner una esquina'):h.t==='mtodo'?'Arrastra un punto para mover todo el conjunto':''}
 }
 if((S.lay.col||S.lay.lin)&&visor.leyenda!==false&&h.t!=='mcal')leyenda(k,W,A);
 if(edita&&(msg||bad))chip(W/2,24*D,msg||bad,D,msg?'#FAB704':'#B42318',msg?'#082537':'#fff');
 g.restore()}
const textoConflicto=([a,b])=>a.k==='zona'?`${b.n} invade ${a.n.toLowerCase()}`:hit2(box(a),box(b))?`${a.n} y ${b.n} se superponen`:`${b.n} invade la holgura de ${a.n}`;
function imagen(im){ // foto a tamaño completo, con los equipos dibujados en alta resolución
 const L=Math.max(im.width,im.height);let s=clamp(2800/L,1,3);s=Math.min(s,Math.sqrt(16e6/(im.width*im.height)));const c=document.createElement('canvas');c.width=Math.round(im.width*s);c.height=Math.round(im.height*s);const x=c.getContext('2d');x.imageSmoothingQuality='high';x.setTransform(s,0,0,s,0,0);dibujar(x,im,false);return c}
function cubicacion(){S=proyecto().muro;const r={};S.cond.forEach(c=>{if(c.ty==='cab')return;const p=route(c);if(!p)return;const k=c.ty+c.dia,o=r[k]||(r[k]={ty:c.ty,dia:+c.dia,l:0,b:0,t:0});for(let j=1;j<p.pts.length;j++)o.l+=Math.hypot(p.pts[j][0]-p.pts[j-1][0],p.pts[j][1]-p.pts[j-1][1]);o.b+=p.pts.length-2;const ar=aristaDe(S);if(ar!==null)for(let j=1;j<p.pts.length;j++)if((p.pts[j][0]-ar)*(p.pts[j-1][0]-ar)<0)o.b++});const U=empalmes();U.piezas.forEach(u=>{const o=r[U.C[u.b].ty+U.C[u.b].dia];if(o&&u.tipo==='te')o.t++;if(o&&u.tipo==='codo')o.b++});return Object.values(r)} // doblar la esquina de la L también es una curva
// Frente de cada equipo en px de la foto (arriba izq., arriba der., abajo der., abajo izq.): ahí van su nombre y sus medidas (render.js)
function frentes(){if(!prep())return[];return S.items.filter(i=>i.k!=='zona').map(i=>({i,q:[[i.x,i.y],[i.x+i.w,i.y],[i.x+i.w,i.y+i.h],[i.x,i.y+i.h]].map(r=>en(i,()=>P(...r,prof(i))))}))}
// Largo de cada cable a la vista que llega a un inversor, en cm
function colas(){S=proyecto().muro;const inv=e=>it(e.i)?.k==='inv';return S.cond.filter(c=>c.ty==='cab'&&(inv(c.a)||inv(c.b))).map(c=>({c,pts:route(c)?.pts})).filter(r=>r.pts)}
// Recorrido de cada canalización (sin los cables a la vista), en cm
function rutas(){S=proyecto().muro;return S.cond.filter(c=>c.ty!=='cab').map(c=>({c,pts:route(c)?.pts})).filter(r=>r.pts)}
/* Canalización que venía dibujada como línea de varios puntos (cm): se une a los equipos que toca en sus extremos */
function tender(ty,pts,o={}){S=proyecto().muro;const a=ancla(pts[0]);let b=ancla(pts[pts.length-1]);if(a.i!==undefined&&a.i===b.i)b=fr(...pts[pts.length-1]);const c=mc(ty,a,b,o),r=route(c);
 if(r?.mid===1&&pts.length===4){const j=Math.abs(r.pts[1][0]-r.pts[0][0])<.01?1:0;c.m=pts[1][j]-r.pts[1][j]}
 return{c,pts:route(c)?.pts||[]}}
let minis=null,minisDe='';
function emplazamientos(){ // miniaturas de los planos y si corresponden a los equipos elegidos
 const v=invSel()[0],cl=JSON.stringify([v,v&&base()]);if(!minis||minisDe!==cl){minisDe=cl;const S0=S,corto=v?.anchoCm&&v.modelo.replace(/^Huawei (SUN2000-)?/,'');minis=PRE.map(([n0,w0,fn])=>{S={items:[],cond:[],id:1};fn();const c0=S.items.find(i=>i.k==='inv')?.c,w=adapta(S.items,w0,v),n=corto?n0.replace(/LC0|MAP0/,corto)+(c0&&c0!==base()&&/Smart/.test(n0)?c0==='lc0'?' monofásico':' trifásico':''):n0,m=Math.max(w,170),r=S.cond.filter(c=>c.ty!=='cab').map(c=>`<polyline points="${route(c).pts.map(p=>p.map(v=>v.toFixed(1)).join()).join(' ')}" fill="none" stroke="${CIR[c.ty][1]}" stroke-width="3"/>`).join('')+S.items.map(i=>`<rect x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" rx="${i.k==='inv'||i.k==='sg'?7:1}" class="${i.k==='bpc'||i.k==='caja'?'c':'e'}"/>`).join('');
   const I=S.items.filter(i=>i.k==='inv');return{n,w,nInv:I.length,c:c0,bat:S.items.some(i=>i.k==='bat'),svg:`<svg viewBox="${(w-m)/2} 0 ${m} 232" aria-hidden="true">${r}</svg>`}});S=S0}
 const I=invSel(),c=I.length?base():COND.tri.de()===undefined?null:tiene('tri')?'map0':'lc0',n=I.length>1||tiene('dos')?2:1;return minis.map((m,i)=>({...m,i,va:i===8?tiene('esq'):(i===7)===tiene('esq')&&m.nInv===(i===7?1:n)&&m.bat===tiene('bat')&&(!c||m.c===c)})).sort((a,b)=>b.va-a.va||a.i-b.i)}
const elegido=()=>{S=proyecto().muro;return{i:it(sel),c:S.cond.find(c=>c.id===sel)}};
const conflictos=m=>{S=m;return conflicts()};
const esquinas=(w,h)=>[[w*.2,h*.2],[w*.8,h*.2],[w*.8,h*.8],[w*.2,h*.8]];
// Recorte del frente de un equipo: devuelve la imagen enderezada
function enderezar(src,q,i){const M=Math.min(1100,Math.max(src.width,src.height)),k=M/Math.max(i.w,i.h),w=Math.round(i.w*k),h=Math.round(i.h*k),hm=homog([[0,0],[w,0],[w,h],[0,h]],q),sd=src.getContext('2d').getImageData(0,0,src.width,src.height),a=sd.data,W=src.width,o=document.createElement('canvas');o.width=w;o.height=h;const x=o.getContext('2d'),im=x.createImageData(w,h),d=im.data;
 for(let Y=0,n=0;Y<h;Y++)for(let X=0;X<w;X++,n+=4){const s=ap(hm,X+.5,Y+.5),u=clamp(s[0]-.5,0,W-1.001),v=clamp(s[1]-.5,0,src.height-1.001),ix=u|0,iy=v|0,fx=u-ix,fy=v-iy,j=(iy*W+ix)*4,r=iy<src.height-1?W*4:0,t=ix<W-1?4:0;for(let c=0;c<4;c++)d[n+c]=(a[j+c]*(1-fx)+a[j+t+c]*fx)*(1-fy)+(a[j+r+c]*(1-fx)+a[j+r+t+c]*fx)*fy}
 x.putImageData(im,0,0);return{c:o,al:hasA(o)}}
return{CAT,CIR,MAIN,f1,radOf,convex,esquinasOk,encajarTodo,ancho,doblar,simple,circuito,uniones,hay,ejeTubo,nEsquinas,trazando,terminar,previa,usar,agregar,borrar,quitar,en:en1,contornos,moverVarios,acomoda,copiar,pegar,elegir,duplicar,modulos,mover,nombrar,actualizar,agarra,arrastra,suelta,toca,dibujar,imagen,cubicacion,frentes,rutas,colas,conCajas,tender,emplazamientos,elegido,conflictos,textoConflicto,esquinas,enderezar,tipoDe,tieneAlfa:hasA,limpiar:()=>{viaje=null;sel=null;drag=null;guides=[]}};
}
