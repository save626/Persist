

(()=>{
'use strict';
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)').matches;
const host=document.getElementById('hero-diorama');if(!host)return;
function showDioramaFallback(){
 const image=host.querySelector('.diorama-fallback');
 if(image&&!image.getAttribute('src')&&image.dataset.src)image.src=image.dataset.src;
 host.classList.add('is-fallback');
}
if(typeof THREE==='undefined'){showDioramaFallback();return;}
const scene=new THREE.Scene();scene.background=null;scene.fog=new THREE.FogExp2(0x2c3942,.012);
const viewW=Math.max(1,host.clientWidth),viewH=Math.max(1,host.clientHeight),aspect=viewW/viewH,halfH=aspect<1?19/aspect:20;
const camera=new THREE.OrthographicCamera(-halfH*aspect,halfH*aspect,halfH,-halfH,.1,250);
let renderer;
const renderCanvas=document.createElement('canvas');
let gl=null;
try{
 gl=renderCanvas.getContext('webgl2',{antialias:true,alpha:true,powerPreference:'high-performance'})||renderCanvas.getContext('webgl',{antialias:true,alpha:true,powerPreference:'high-performance'});
}catch(error){gl=null;}
if(!gl){showDioramaFallback();return;}
try{
 renderer=new THREE.WebGLRenderer({canvas:renderCanvas,context:gl,antialias:true,alpha:true,powerPreference:'high-performance'});
}catch(error){
 showDioramaFallback();
 return;
}
renderer.setClearColor(0x000000,0);renderer.setPixelRatio(Math.min(devicePixelRatio||1,viewW<520?1.25:1.5));renderer.setSize(viewW,viewH);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.34;renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;host.appendChild(renderer.domElement);renderer.domElement.setAttribute('aria-label','雨夜街角微缩场景，拖动旋转，双指或 Ctrl/Command 加滚轮缩放');
/* 上下文丢失（切换显卡、休眠唤醒）时同样落到静帧，避免长时间黑屏 */
let contextLost=false;
renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();contextLost=true;showDioramaFallback();},false);

// 正交第三视角：单指/鼠标拖动旋转，滚轮或双指缩放，界面不放置任何控件
class Orbit{
 constructor(cam,el){this.camera=cam;this.el=el;this.target=new THREE.Vector3(0,4.2,0);this.theta=.44;this.phi=1.0;this.radius=45;this.goalTheta=this.theta;this.goalPhi=this.phi;this.goalZoom=aspect<.85?1.0:aspect<1.15?1.08:1.14;camera.zoom=this.goalZoom;this.points=new Map();this.pinch=0;
  el.addEventListener('contextmenu',e=>e.preventDefault());
  el.addEventListener('pointerdown',e=>{this.points.set(e.pointerId,{x:e.clientX,y:e.clientY});el.setPointerCapture(e.pointerId);if(this.points.size===2)this.pinch=this.distance();});
  el.addEventListener('pointermove',e=>{if(!this.points.has(e.pointerId))return;const p=this.points.get(e.pointerId),dx=e.clientX-p.x,dy=e.clientY-p.y;this.points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(this.points.size===2){const d=this.distance();if(this.pinch)this.goalZoom=THREE.MathUtils.clamp(this.goalZoom*d/this.pinch,.6,2.8);this.pinch=d;}else{this.goalTheta-=dx*.006;this.goalPhi=THREE.MathUtils.clamp(this.goalPhi-dy*.005,.4,1.42);}});
  const up=e=>{this.points.delete(e.pointerId);this.pinch=0;};el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);
  el.addEventListener('wheel',e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();this.goalZoom=THREE.MathUtils.clamp(this.goalZoom*Math.exp(-e.deltaY*.001),.6,2.8);},{passive:false});
 }
 distance(){const p=[...this.points.values()];return p.length<2?0:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}
 update(dt){const k=reducedMotion?1:1-Math.pow(.0005,dt);this.theta+=(this.goalTheta-this.theta)*k;this.phi+=(this.goalPhi-this.phi)*k;camera.zoom+=(this.goalZoom-camera.zoom)*k;camera.updateProjectionMatrix();camera.position.setFromSpherical(new THREE.Spherical(this.radius,this.phi,this.theta)).add(this.target);camera.lookAt(this.target);}
}
const controls=new Orbit(camera,renderer.domElement);

const gradient=new THREE.DataTexture(new Uint8Array([46,102,170,255]),4,1,THREE.RedFormat);gradient.minFilter=THREE.NearestFilter;gradient.magFilter=THREE.NearestFilter;gradient.needsUpdate=true;
const outlineMat=new THREE.LineBasicMaterial({color:0x15222f,transparent:true,opacity:.8});
function toon(color,o={}){return new THREE.MeshToonMaterial({color,gradientMap:gradient,emissive:o.emissive??0x000000,emissiveIntensity:o.emissiveIntensity??0,transparent:o.transparent??false,opacity:o.opacity??1,side:o.side??THREE.FrontSide,depthWrite:o.depthWrite??true});}
function physical(color,o={}){return new THREE.MeshPhysicalMaterial({color,metalness:o.metalness??.1,roughness:o.roughness??.45,clearcoat:o.clearcoat??.7,clearcoatRoughness:o.clearcoatRoughness??.18,transparent:o.transparent??false,opacity:o.opacity??1,side:o.side??THREE.FrontSide,depthWrite:o.depthWrite??true});}
function basic(color,o={}){return new THREE.MeshBasicMaterial({color,transparent:o.transparent??false,opacity:o.opacity??1,side:o.side??THREE.FrontSide,depthWrite:o.depthWrite??true,blending:o.blending??THREE.NormalBlending,map:o.map??null});}
function add(parent,geo,mat,pos=[0,0,0],rot=[0,0,0],scale=[1,1,1],edge=false,shadow=true){const m=new THREE.Mesh(geo,mat);m.position.set(...pos);m.rotation.set(...rot);m.scale.set(...scale);m.castShadow=shadow;m.receiveShadow=shadow;parent.add(m);if(edge){const lines=new THREE.LineSegments(new THREE.EdgesGeometry(geo,28),outlineMat);lines.scale.setScalar(1.002);m.add(lines);}return m;}
function box(parent,w,h,d,mat,pos,edge=false,rot=[0,0,0]){return add(parent,new THREE.BoxGeometry(w,h,d),mat,pos,rot,[1,1,1],edge);}
function cyl(parent,rt,rb,h,mat,pos,edge=false,rot=[0,0,0],seg=18){return add(parent,new THREE.CylinderGeometry(rt,rb,h,seg),mat,pos,rot,[1,1,1],edge);}
function sphere(parent,r,mat,pos,scale=[1,1,1]){return add(parent,new THREE.SphereGeometry(r,18,12),mat,pos,[0,0,0],scale);}
function tube(parent,points,r,mat,closed=false){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed);return add(parent,new THREE.TubeGeometry(curve,Math.max(12,points.length*9),r,7,closed),mat);}
function bar(parent,a,b,r,mat,seg=10){const va=new THREE.Vector3(...a),vb=new THREE.Vector3(...b),d=vb.clone().sub(va),mid=va.clone().add(vb).multiplyScalar(.5);const m=cyl(parent,r,r,d.length(),mat,mid.toArray(),false,[0,0,0],seg);m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());return m;}
function canvasTex(w,h,draw){const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d');draw(x,w,h);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
/* 画布贴图多为非 2 次幂尺寸：关掉 mipmap 与重复包裹，three 不再强制重采样，避免 "Texture has been resized" 告警 */
t.generateMipmaps=false;t.minFilter=THREE.LinearFilter;t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;}
function picture(parent,w,h,tex,pos,rot=[0,0,0]){return add(parent,new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:tex,transparent:true,side:THREE.DoubleSide,toneMapped:false}),pos,rot,[1,1,1],false,false);}
const glowTex=canvasTex(128,128,(x,w,h)=>{const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,255,.9)');g.addColorStop(.18,'rgba(255,255,255,.42)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,w,h);});
function glow(parent,color,pos,size,opacity=.3){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false}));s.position.set(...pos);s.scale.set(size,size,1);parent.add(s);return s;}

// 色板：旧木、灰泥、靛蓝暖帘、褪色招牌，夜雨环境只留暖灯与少量霓虹
const M={base:toon(0x24384b),baseEdge:toon(0x3a5062),asphalt:physical(0x243b4c,{metalness:.35,roughness:.26,clearcoat:1}),sidewalk:physical(0x6e7d84,{roughness:.48,clearcoat:.55}),curb:toon(0x9aa8aa),plaster:toon(0xc3c6bb),plasterDark:toon(0x9ba49f),wood:toon(0x6b5343),woodDark:toon(0x4a3a30),woodLight:toon(0x8d735c),indigo:toon(0x2c3f57),tile:toon(0x2c3b47),tileDark:toon(0x22303b),frame:toon(0x3d3129),metal:toon(0x647581),dark:toon(0x1a2831),white:toon(0xd9e0d8),paper:toon(0xece5d2),warmWhite:toon(0xe8dfc9),pole:toon(0x4e5b61),wire:toon(0x141d25),pink:toon(0xc77e86),teal:toon(0x4d9b9a),blue:toon(0x638da9),yellow:toon(0xd8b875),orange:toon(0xd88f66),red:toon(0xb96365),green:toon(0x6e8d74),glass:physical(0x8fc5d1,{roughness:.12,metalness:.05,clearcoat:1,transparent:true,opacity:.16,depthWrite:false}),darkGlass:physical(0x9dc8d2,{roughness:.06,metalness:.02,clearcoat:1,transparent:true,opacity:.045,depthWrite:false}),windowGlow:basic(0xffdca0),light:basic(0xffe2a8),roadPaint:physical(0xd3dbd7,{roughness:.3,clearcoat:.8}),plaza:physical(0x49575c,{roughness:.5,clearcoat:.5}),rubber:toon(0x141c22)};
const world=new THREE.Group();scene.add(world);

// 方形收藏底座与 L 形街角
box(world,24,1.25,24,M.base,[0,-.66,0],true);box(world,23.5,.28,23.5,M.baseEdge,[0,-.06,0],true);box(world,23.5,.12,23.5,M.asphalt,[0,.08,0]);
box(world,17.3,.24,16.1,M.sidewalk,[-3.1,.21,-3.65],true);box(world,1.4,.24,8.2,M.sidewalk,[4.65,.21,-7.5],false);
for(let x=-11.3;x<5.5;x+=1.15)box(world,1.08,.25,.28,M.curb,[x,.28,4.32],true);
for(let z=-11.2;z<4.2;z+=1.15)box(world,.28,.25,1.08,M.curb,[5.55,.28,z],true);
for(let x=-10;x<5;x+=2)box(world,.022,.012,15.5,M.dark,[x,.338,-3.7]);
for(let z=-10;z<4;z+=2)box(world,16.5,.012,.022,M.dark,[-3.1,.338,z]);
for(let i=0;i<7;i++)box(world,2.3,.022,.46,M.roadPaint,[2.4,.165,5.25+i*.9]);
for(let i=0;i<6;i++)box(world,.46,.022,2.25,M.roadPaint,[6.4+i*.9,.165,1.6]);
for(const x of[-8.6,-5.6,-2.6]){box(world,.07,.02,3.6,M.roadPaint,[x,.16,8.2]);box(world,2.7,.02,.07,M.roadPaint,[x+1.35,.16,10]);}
box(world,9,.02,.08,M.roadPaint,[-5.5,.16,6.25]);
for(const x of[-9.4,-6.4,-3.4,-.4,3.0]){box(world,1.4,.05,.38,M.dark,[x,.18,4.62]);for(let i=0;i<7;i++)box(world,.07,.035,.36,M.metal,[x-.55+i*.18,.215,4.62]);}
for(const z of[-8,-4,0]){box(world,.38,.05,1.4,M.dark,[5.86,.18,z]);for(let i=0;i<7;i++)box(world,.36,.035,.07,M.metal,[5.86,.215,z-.55+i*.18]);}
cyl(world,.7,.7,.045,M.metal,[-1.1,.18,8.2],true,[0,0,0],36);cyl(world,.48,.48,.052,M.dark,[-1.1,.205,8.2],false,[0,0,0],28);for(let i=0;i<6;i++)box(world,.7,.018,.055,M.metal,[-1.1,.238,8.2],false,[0,i*Math.PI/3,0]);

// 积水与湿路反光
const puddleMat=physical(0x274c63,{metalness:.62,roughness:.1,clearcoat:1,clearcoatRoughness:.05,transparent:true,opacity:.76,depthWrite:false});
function puddle(x,z,sx,sz,seed=0){const sh=new THREE.Shape();for(let i=0;i<=14;i++){const a=i/14*Math.PI*2,r=1+.13*Math.sin(i*2.7+seed)+.09*Math.cos(i*4.1+seed);const px=Math.cos(a)*sx*r,py=Math.sin(a)*sz*r;i?sh.lineTo(px,py):sh.moveTo(px,py);}return add(world,new THREE.ShapeGeometry(sh),puddleMat,[x,.174,z],[-Math.PI/2,0,0],[1,1,1],false,false);}
puddle(-5.2,7.6,2.3,.9,1);puddle(4.5,8.9,1.9,1.1,2);puddle(8.4,-2.4,1.2,2.3,3);puddle(-.3,5.5,1.2,.55,4);puddle(7.4,5.4,.85,1.2,5);puddle(-8.4,5.9,1.1,.6,6);
const reflectionMats=[basic(0xffcf9a,{transparent:true,opacity:.24,depthWrite:false,blending:THREE.AdditiveBlending}),basic(0xe89ea0,{transparent:true,opacity:.18,depthWrite:false,blending:THREE.AdditiveBlending}),basic(0x7fd3cc,{transparent:true,opacity:.16,depthWrite:false,blending:THREE.AdditiveBlending})];
for(let i=0;i<30;i++){const mat=reflectionMats[i%3],w=.08+(i%4)*.07,l=1+(i%6)*.55,x=-7.5+(i*1.73)%16,z=5+(i*1.19)%5.8;add(world,new THREE.PlaneGeometry(w,l),mat,[x,.181,z],[-Math.PI/2,0,(i%5-2)*.05],[1,1,1],false,false);}
for(let i=0;i<12;i++)add(world,new THREE.PlaneGeometry(.12+(i%3)*.08,1.5+(i%4)*.6),reflectionMats[i%3],[6.2+(i*1.13)%5,.182,-5+(i*1.77)%9],[-Math.PI/2,0,.1],[1,1,1],false,false);

// ===== 两层日式老铺 =====
const shop=new THREE.Group();world.add(shop);
const W=12,D=7.4,X0=-3.2,Z0=-3.25; // 主体中心
box(shop,W+0.5,.3,D+0.4,M.plasterDark,[X0,.5,Z0],true);
box(shop,W,3.5,.3,M.plaster,[X0,2.4,Z0-D/2+.15],true);
box(shop,.3,3.5,D,M.plaster,[X0-W/2+.15,2.4,Z0],true);
box(shop,.3,3.5,D,M.plaster,[X0+W/2-.15,2.4,Z0],true);
box(shop,4.85,3.5,.3,M.plaster,[-6.775,2.4,Z0+D/2-.15],true);
box(shop,1.75,3.5,.3,M.plaster,[1.925,2.4,Z0+D/2-.15],true);
box(shop,5.4,.34,.3,M.plaster,[-1.65,3.98,Z0+D/2-.15],true);
box(shop,W-.08,.1,D-.08,M.woodLight,[X0,.66,Z0],true);
// 店内背墙做暖色受光面，透过拉门能读出纵深
box(shop,5.0,2.9,.06,basic(0xbd9060),[-1.65,2.05,-6.68],false);
box(shop,.06,2.9,5.2,basic(0x9d7549),[1.42,2.05,-4.1],false);
box(shop,.06,2.9,5.2,basic(0xa87f52),[-4.72,2.05,-4.1],false);
box(shop,W-.7,.08,D-.7,M.plasterDark,[X0,4.08,Z0],true);          // 一层
box(shop,W,3.1,D-.2,M.plasterDark,[X0,5.7,Z0-.1],true); // 二层
// 一层木裙板与柱
box(shop,4.9,.75,.06,M.wood,[-6.775,.88,.46],false);
box(shop,1.8,.75,.06,M.wood,[1.925,.88,.46],false);
for(const x of[-8.75,-6.4,-4.05,-1.7,.65,3.0])box(shop,.26,3.5,.26,M.woodDark,[x,2.4,.42],true);
// 大玻璃格子拉门（店内暖光可见）
const OX0=-4.35,OX1=1.05;
box(shop,OX1-OX0,3.0,.1,M.darkGlass,[(OX0+OX1)/2,2.35,.46],false).renderOrder=3;
for(let i=0;i<9;i++){const x=OX0+i*(OX1-OX0)/8;box(shop,.055,2.96,.09,M.woodDark,[x,2.35,.52]);}
for(const y of[1.0,1.62,2.24,2.86])box(shop,OX1-OX0,.055,.09,M.woodDark,[(OX0+OX1)/2,y,.52]);
// 店内暖光层

// 门内木质柜台与豆腐托盘
box(shop,4.4,1.02,.78,M.woodLight,[-1.65,1.05,-.55],true);box(shop,4.5,.1,.9,M.wood,[-1.65,1.61,-.55]);
for(let i=0;i<5;i++){const x=-3.5+i*.82;box(shop,.66,.09,.5,M.wood,[x,1.7,-.55],true);box(shop,.5,.16,.36,i%2?M.warmWhite:M.paper,[x,1.83,-.55],true);box(shop,.34,.1,.24,[M.teal,M.pink,M.yellow,M.blue,M.warmWhite][i],[x,1.95,-.55]);}
box(shop,2.4,2.1,.7,M.woodLight,[1.6,1.6,-2.2],true);for(let i=0;i<3;i++)box(shop,2.2,.07,.78,M.wood,[1.6,1.2+i*.6,-2.2]);
// 二层木格窗与障子光
for(const x of[-6,-1.2]){box(shop,2.5,1.7,.14,M.woodDark,[x,5.75,.46],true);box(shop,2.3,1.5,.04,M.windowGlow,[x,5.75,.555],false);for(let i=0;i<7;i++)box(shop,.05,1.44,.06,M.woodDark,[x-1.05+i*.35,5.75,.6]);for(const y of[5.3,5.75,6.2])box(shop,2.24,.045,.06,M.woodDark,[x,y,.6]);}
box(shop,1.5,.9,.12,M.woodDark,[1.85,5.5,.44],true);const plaque=canvasTex(300,180,(x,w,h)=>{x.fillStyle='#e8e0c9';x.fillRect(0,0,w,h);x.strokeStyle='#3c4a4a';x.lineWidth=6;x.strokeRect(8,8,w-16,h-16);x.fillStyle='#3c4a4a';x.textAlign='center';x.font='700 64px "Yu Mincho",serif';x.fillText('あおい',w/2,88);x.font='24px "Yu Gothic",sans-serif';x.fillText('創業 昭和三十八年',w/2,140);});
picture(shop,1.36,.8,plaque,[1.85,5.5,.51]);
box(shop,.42,.62,.26,M.light,[1.85,4.7,.55],true);glow(shop,0xffd9a4,[1.85,4.7,.72],1.5,.2);
// 二层外廊栏杆
box(shop,4.6,.12,.5,M.wood,[-3.6,4.62,.62],true);for(let i=0;i<10;i++)box(shop,.06,.62,.06,M.woodDark,[-5.85+i*.5,4.95,.7]);
// 屋顶：切妻坡顶 + 瓦垄
const roofY=7.18,slopeLen=4.25,ang=.42,Wr=W+1.5;
const sy=Math.sin(ang),cy=Math.cos(ang),ry=roofY+sy*slopeLen/2;
add(shop,new THREE.BoxGeometry(Wr,.22,slopeLen),M.tile,[X0,ry,Z0+cy*slopeLen/2],[ang,0,0],[1,1,1],true);
add(shop,new THREE.BoxGeometry(Wr,.22,slopeLen),M.tileDark,[X0,ry,Z0-cy*slopeLen/2],[-ang,0,0],[1,1,1],true);
// 瓦垄：沿坡面向下的圆瓦脊，单次实例化绘制
const tileGeo=new THREE.BoxGeometry(.17,.07,slopeLen);
const tileInst=new THREE.InstancedMesh(tileGeo,M.tileDark,36);const dummy=new THREE.Object3D();let ti=0;
for(const dir of[1,-1])for(let c=0;c<18;c++){dummy.position.set(X0-6.12+c*.72,ry+.15,Z0+dir*cy*slopeLen/2);dummy.rotation.set(dir>0?ang:-ang,0,0);dummy.updateMatrix();tileInst.setMatrixAt(ti++,dummy.matrix);}
tileInst.castShadow=true;tileInst.receiveShadow=true;shop.add(tileInst);
box(shop,Wr,.28,.5,M.tile,[X0,roofY+sy*slopeLen+.04,Z0],true);
for(const z of[Z0+cy*slopeLen-.02,Z0-cy*slopeLen+.02])box(shop,Wr,.12,.22,M.tileDark,[X0,roofY-.12,z],true);
// 山墙封檐
for(const x of[X0-Wr/2+.08,X0+Wr/2-.08]){const g=new THREE.Shape();g.moveTo(-cy*slopeLen,0);g.lineTo(cy*slopeLen,0);g.lineTo(0,sy*slopeLen);g.closePath();add(shop,new THREE.ExtrudeGeometry(g,{depth:.16,bevelEnabled:false}),M.plasterDark,[x,roofY,Z0],[0,Math.PI/2,0]);}
// 招牌灯箱：奶油底、深墨手写体
const signTex=canvasTex(1400,280,(x,w,h)=>{x.fillStyle='#e9e2cd';x.fillRect(0,0,w,h);x.fillStyle='#d9cfb4';x.fillRect(0,h-18,w,18);x.fillStyle='#2c3a3d';x.textBaseline='middle';x.font='700 150px "Yu Mincho","Yu Gothic","Microsoft YaHei",serif';x.fillText('あおい',78,140);x.font='600 40px "Yu Mincho",serif';x.fillText('（あおい商店）',540,120);x.font='32px "Yu Gothic",sans-serif';x.fillText('食品 ・ 日用品 ・ 24h',540,180);x.strokeStyle='#b9ad90';x.lineWidth=8;x.strokeRect(10,10,w-20,h-20);});
box(shop,W-1.6,1.28,.22,M.woodDark,[X0,4.36,.66],true);picture(shop,W-1.75,1.12,signTex,[X0,4.36,.79]);
for(const x of[-6.4,-.6]){box(shop,.3,.26,.3,M.metal,[x,5.05,.82],true);cyl(shop,.16,.22,.16,M.light,[x,4.94,.86],false,[0,0,0],12);glow(shop,0xffe1ac,[x,4.8,.92],1.9,.24);}
const signLight=new THREE.PointLight(0xffd9a8,24,9,2);signLight.position.set(X0,3.9,2.2);shop.add(signLight);
// 一层雨棚：瓦楞铁皮 + 支撑
add(shop,new THREE.BoxGeometry(W+.5,.16,.52),M.woodDark,[X0,3.76,.78],[.06,0,0],[1,1,1],true);
for(const x of[-7.6,-2.2,3.1])bar(shop,[x,3.5,.55],[x,3.72,1.02],.05,M.woodDark);
// 暖帘：三片，中央店纹
const norenTex=canvasTex(420,300,(x,w,h)=>{x.fillStyle='#2c3f57';x.fillRect(0,0,w,h);x.strokeStyle='#7d93a8';x.lineWidth=4;x.strokeRect(10,10,w-20,h-20);x.fillStyle='#dfe4d8';x.beginPath();x.arc(w/2,112,62,0,Math.PI*2);x.strokeStyle='#dfe4d8';x.lineWidth=6;x.stroke();x.font='700 62px "Yu Mincho",serif';x.textAlign='center';x.fillStyle='#dfe4d8';x.fillText('あ',w/2,134);x.font='30px "Yu Gothic",sans-serif';x.fillText('あおい',w/2,232);});
for(let i=0;i<3;i++){const x=-3.55+i*1.78;const p=add(shop,new THREE.PlaneGeometry(1.72,1.16),new THREE.MeshBasicMaterial({map:norenTex,transparent:true,side:THREE.DoubleSide,toneMapped:false}),[x,3.08,.62],[0,0,(i-1)*.02],[1,1,1],false,false);p.userData.base=x;}
box(shop,5.5,.1,.1,M.woodDark,[-1.7,3.68,.62],true);
// 红灯笼与门灯
for(const x of[-4.75,1.45]){sphere(shop,.26,basic(0xd4694a),[x,2.56,.98],[1,1.28,1]);cyl(shop,.15,.15,.055,M.dark,[x,2.9,.98],false,[0,0,0],12);cyl(shop,.15,.15,.05,M.dark,[x,2.22,.98],false,[0,0,0],12);for(let a=0;a<4;a++)bar(shop,[x+Math.cos(a*1.5708)*.245,2.31,.98+Math.sin(a*1.5708)*.245],[x+Math.cos(a*1.5708)*.245,2.81,.98+Math.sin(a*1.5708)*.245],.012,M.dark,6);glow(shop,0xff9a72,[x,2.56,1.14],2.1,.3);}
const lanternLight=new THREE.PointLight(0xff9f84,16,6,2);lanternLight.position.set(-3.6,2.6,1.6);shop.add(lanternLight);
// 檐下暖光：把店前人行道与雨棚一起纳入同一色温
const porchLight=new THREE.PointLight(0xffbf86,20,7.5,2);porchLight.position.set(-1.7,3.5,1.9);shop.add(porchLight);
glow(shop,0xffc489,[-1.7,3.55,1.65],3.2,.16);
// 门口：石阶、地垫、木箱、长凳、伞架、绿植
box(shop,5.6,.2,1.0,M.sidewalk,[-1.65,.36,1.02],true);box(shop,2.5,.05,.9,M.frame,[-1.65,.49,1.02],true);
for(let i=0;i<3;i++){box(shop,.86,.62,.7,M.woodLight,[-6.5+i*.92,.66,1.15],true);box(shop,.9,.07,.74,M.wood,[-6.5+i*.92,.99,1.15]);}
box(shop,1.9,.14,.42,M.wood,[2.2,.58,1.15],true);for(const x of[1.35,3.05])box(shop,.12,.44,.34,M.woodDark,[x,.34,1.15]);
cyl(shop,.3,.34,.5,M.green,[3.0,.62,1.45],true,[0,0,0],12);sphere(shop,.42,M.green,[3.0,1.02,1.45],[1,.8,1]);
box(shop,1.4,.62,.72,M.metal,[-7.9,.68,1.15],true);for(let i=0;i<3;i++)bar(shop,[-8.3+i*.36,.9,1.15],[-8.34+i*.36,2.0,1.18],.024,M.dark,8);
for(let i=0;i<3;i++)cyl(shop,0,.22,.42,[M.indigo,M.teal,M.warmWhite][i],[-8.3+i*.36,1.62,1.15],true,[0,0,0],10);
// 侧面卷帘门、电表与竖招牌
box(shop,.12,2.6,4.4,M.woodDark,[2.82,1.9,-3.1],true);
for(let i=0;i<16;i++)box(shop,.06,.14,4.3,M.metal,[2.87,1.0+i*.16,-3.1]);
box(shop,.26,.42,.3,M.metal,[2.9,3.2,-1.2],true);cyl(shop,.14,.14,.05,M.dark,[2.97,3.2,-1.05],false,[0,0,0],12);
const vSign=canvasTex(260,700,(x,w,h)=>{x.fillStyle='#eee6d2';x.fillRect(0,0,w,h);x.strokeStyle='#2f4a4d';x.lineWidth=10;x.strokeRect(12,12,w-24,h-24);x.fillStyle='#2f4a4d';x.textAlign='center';x.font='700 96px "Yu Mincho",serif';['あ','お','い'].forEach((t,i)=>x.fillText(t,w/2,180+i*150));x.font='26px "Yu Gothic",sans-serif';x.fillText('24h',w/2,640);});
box(shop,.16,2.5,.9,M.woodDark,[2.9,4.5,-.3],true);picture(shop,.8,2.3,vSign,[2.99,4.5,-.3],[0,Math.PI/2,0]);
// 后侧空调、管线与屋顶水箱
box(shop,1.0,1.0,1.3,M.warmWhite,[-6.4,4.2,-6.5],true);cyl(shop,.44,.44,.08,M.metal,[-6.4,4.2,-5.82],true,[0,0,Math.PI/2],20);
box(shop,2.2,1,1.7,M.metal,[X0,7.6,-4.9],true);cyl(shop,.62,.62,.1,M.dark,[X0,8.1,-4.9],true,[0,0,0],28);
for(let i=0;i<7;i++)box(shop,1.1,.035,.08,M.metal,[X0,8.16,-4.9],false,[0,i*Math.PI/7,0]);
cyl(shop,.26,.3,1.3,M.metal,[-7.2,8.0,-3],true);cyl(shop,.46,.46,.2,M.dark,[-7.2,8.66,-3]);
// 店内小灯与光晕
for(const x of[-3.4,-.9,1.4]){box(shop,2.0,.07,.34,M.light,[x,3.42,-1.5]);glow(shop,0xffd9a4,[x,3.3,-1.3],2.6,.22);box(shop,1.9,.02,.3,basic(0xfff0cf),[x,3.36,-1.5],false);}
const inLight=new THREE.PointLight(0xffd09a,120,14,2);inLight.position.set(-2.2,2.6,-.9);shop.add(inLight);
const inLight2=new THREE.PointLight(0xffd6a0,74,12,2);inLight2.position.set(1.6,2.4,-2.6);shop.add(inLight2);
const shelfLight=new THREE.PointLight(0xffc98f,26,4.5,2);shelfLight.position.set(-2.6,2.5,-1.7);shop.add(shelfLight);
// 室内陈设：货架商品、冷藏柜、收银台、吊灯、地垫，透过格子拉门可见
const goods=[M.teal,M.pink,M.yellow,M.blue,M.warmWhite,M.orange];
for(const sx of[-4.05,-2.7]){box(shop,1.2,2.0,.5,M.woodDark,[sx,1.55,-2.15],true);for(let r=0;r<3;r++){box(shop,1.1,.05,.48,M.wood,[sx,1.02+r*.55,-2.15]);for(let c=0;c<3;c++)box(shop,.26,.3,.26,goods[((r*3+c+Math.round(sx))%6+6)%6],[sx-.36+c*.36,1.2+r*.55,-2.15],false);}}
box(shop,1.24,1.95,.6,M.metal,[1.15,1.55,-2.85],true);box(shop,1.06,1.6,.04,basic(0x8fe3d9,{transparent:true,opacity:.34,depthWrite:false}),[1.15,1.6,-2.53],false);
box(shop,.4,.3,.34,M.dark,[-2.55,1.83,-.6],true);box(shop,.36,.06,.3,M.teal,[-2.55,1.99,-.6],false);
for(const x of[-3.9,-.4]){cyl(shop,.19,.19,.34,M.paper,[x,2.62,-1.1],true,[0,0,0],12);sphere(shop,.21,M.paper,[x,2.62,-1.1],[1,.5,1]);glow(shop,0xffcf8f,[x,2.55,-1.1],1.5,.2);}
box(shop,2.2,.03,1.0,M.frame,[-2.3,.53,.1],false);
box(shop,1.2,1.2,.04,M.paper,[-5.05,1.9,.3],false);box(shop,1.0,.9,.04,M.paper,[-1.0,2.05,-2.95],false);
cyl(shop,.22,.22,.42,M.woodLight,[.4,.75,-.9],true,[0,0,0],10);

// 熊猫色双门老车：上白下深，翻灯闭合，不写任何车标
function car(px,pz,ry=0){const g=new THREE.Group();world.add(g);g.position.set(px,.14,pz);g.rotation.y=ry;
 const cream=toon(0xe8e5da),dark=toon(0x1b232a),glass=physical(0x2b4756,{roughness:.07,metalness:.45,clearcoat:1});
 box(g,1.76,.5,4.0,dark,[0,.56,0],true);
 box(g,1.74,.3,3.94,cream,[0,.9,-.02],true);
 box(g,1.7,.09,1.5,cream,[0,1.04,1.3],true);
 box(g,1.5,.44,1.9,cream,[0,1.24,-.16],true);
 box(g,1.52,.3,1.86,glass,[0,1.3,-.16],false);
 box(g,1.4,.07,1.55,cream,[0,1.47,-.2],true);
 box(g,.09,.32,1.9,M.dark,[0,1.3,-.16],false);
 box(g,1.46,.04,.55,glass,[0,1.34,-1.02],true,[.72,0,0]);
 box(g,1.6,.09,.85,cream,[0,1.02,-1.6],true);
 box(g,1.5,.07,.24,cream,[0,1.44,-1.9],true);
 box(g,1.8,.22,.26,dark,[0,.62,2.02],true);
 box(g,1.8,.24,.24,dark,[0,.64,-2.02],true);
 for(const x of[-.56,.56])box(g,.42,.03,.34,M.dark,[x,1.1,1.98],false);box(g,1.46,.04,.72,glass,[0,1.34,.74],true,[-.62,0,0]);
 for(const x of[-.56,.56])box(g,.4,.16,.06,M.red,[x,.86,-2.1],false);
 for(const x of[-.58,.58])box(g,.16,.12,.05,M.light,[x,.9,2.12],false);
 for(const z of[1.32,-1.32])for(const x of[-.88,.88]){cyl(g,.34,.34,.24,M.rubber,[x,.36,z],true,[0,0,Math.PI/2],18);cyl(g,.19,.19,.26,M.metal,[x,.36,z],false,[0,0,Math.PI/2],12);}
 box(g,.34,.12,.04,M.paper,[0,.7,2.16],false);
 glow(g,0xffb489,[0,.72,-2.32],1.7,.18);
 return g;}
car(-5.4,8.0,.06).scale.setScalar(1.12);

// 右侧小广场：铺装、矮墙、绿篱、木箱与雨水桶，填住画面右半空白
box(world,3.4,.2,1.5,M.plaza,[7.55,.19,-.8],true);
box(world,4.4,.5,2.6,M.plaza,[8.6,.19,-4.2],true);
for(let i=0;i<5;i++){cyl(world,.07,.08,1.0,M.woodDark,[10.9,.72,-6.2+i*1.2],true,[0,0,0],8);sphere(world,.09,M.woodDark,[10.9,1.24,-6.2+i*1.2]);}
bar(world,[10.9,1.02,-6.4],[10.9,1.02,-1.0],.05,M.woodDark);bar(world,[10.9,.66,-6.4],[10.9,.66,-1.0],.045,M.woodDark);
box(world,4.6,.5,.5,M.sidewalk,[8.4,.5,-.62],true);box(world,4.4,.14,.62,M.plasterDark,[8.4,.82,-.62],true);
for(let i=0;i<5;i++){sphere(world,.42+(i%2)*.07,M.green,[6.55+i*.88,1.28,-.62],[1.1,.9,1.1]);sphere(world,.26,M.green,[6.75+i*.85,1.6,-.48],[1,.8,1]);}
box(world,.8,.6,.7,M.woodLight,[5.3,.66,-1.4],true);box(world,.84,.08,.74,M.wood,[5.3,.98,-1.4]);
cyl(world,.42,.46,.9,M.metal,[10.9,.9,-1.3],true,[0,0,0],14);cyl(world,.46,.46,.08,M.dark,[10.9,1.38,-1.3],false,[0,0,0],14);
for(let i=0;i<3;i++)box(world,.5,.03,.5,M.plasterDark,[10.5+i*.3,.36,1.6]);

// 街道设施：贩卖机、自行车、公告栏、电线杆、路灯、护栏、小巷
function vending(x,z0,colorMat,accent){const g=new THREE.Group();world.add(g);box(g,1.18,2.55,.88,colorMat,[x,1.66,z0],true);box(g,.94,1.42,.055,M.dark,[x,2.02,z0+.46]);box(g,.89,1.32,.025,basic(accent,{transparent:true,opacity:.2,depthWrite:false}),[x,2.02,z0+.485]);for(let row=0;row<4;row++)for(let col=0;col<5;col++){const bx=x-.34+col*.17,by=1.55+row*.31;cyl(g,.055,.06,.2,[M.teal,M.pink,M.yellow,M.blue,M.warmWhite][(row+col)%5],[bx,by,z0+.52],false,[0,0,0],8);box(g,.1,.045,.035,M.light,[bx,by-.14,z0+.54]);}box(g,.68,.3,.07,M.dark,[x,1.02,z0+.47],true);box(g,.85,.16,.06,M.light,[x,2.83,z0+.46]);const l=new THREE.PointLight(accent,2,3.4,2);l.position.set(x,2,z0+1);g.add(l);glow(g,accent,[x,2.1,z0+.66],2.2,.13);}
vending(6.9,-.55,M.red,0xf0a0a8);vending(8.25,-.55,M.teal,0x8fe3d9);
function bicycle(px,pz,rot=0){const g=new THREE.Group();world.add(g);g.position.set(px,0,pz);g.rotation.y=rot;for(const x of[-.78,.78]){add(g,new THREE.TorusGeometry(.56,.045,7,26),M.rubber,[x,.94,0]);add(g,new THREE.TorusGeometry(.49,.018,5,22),M.metal,[x,.94,0]);for(let i=0;i<8;i++){const a=i*Math.PI/4;bar(g,[x,.94,0],[x+Math.cos(a)*.48,.94+Math.sin(a)*.48,0],.008,M.metal,4);}}
 const A=[-.78,.94,0],B=[-.12,1.02,0],C=[.15,1.72,0],Dd=[.78,.94,0],E=[-.42,1.72,0];[[A,B],[B,C],[C,Dd],[B,E],[E,C],[E,A]].forEach(([a,b])=>bar(g,a,b,.035,M.teal));box(g,.48,.09,.25,M.dark,[-.45,1.86,0],true);bar(g,[.62,1.85,0],[.62,2.02,0],.022,M.metal);bar(g,[.4,2.02,0],[.84,2.02,0],.022,M.dark);box(g,.5,.4,.4,M.metal,[.82,1.72,0],true);bar(g,[-.12,1.02,0],[-.12,.64,.25],.022,M.metal);}
bicycle(-9.2,2.9,-.16);
box(world,1.85,2.1,.14,M.woodDark,[-8.4,2.0,.05],true);const posterTex=canvasTex(512,600,(x,w,h)=>{x.fillStyle='#e8e2cf';x.fillRect(0,0,w,h);x.fillStyle='#c98a72';x.fillRect(26,26,w-52,180);x.fillStyle='#f5ead7';x.font='700 58px "Yu Mincho",serif';x.textAlign='center';x.fillText('町内祭',w/2,140);x.fillStyle='#3f6a6b';x.font='700 76px sans-serif';x.fillText('8.24',w/2,320);x.font='28px "Yu Gothic",sans-serif';x.fillText('青葉商店街',w/2,392);for(let i=0;i<4;i++){x.fillStyle=i%2?'#d6b77b':'#7ca19b';x.fillRect(50,440+i*30,w-100,9);}});
picture(world,1.55,1.85,posterTex,[-8.4,2.02,.14]);
box(world,1.35,.035,6.8,M.dark,[4.28,.36,-3.2]);box(world,.16,2.4,6.7,M.frame,[5.05,1.55,-3.3],true);for(let z=-6.2;z<.2;z+=.65)box(world,.08,2.2,.08,M.metal,[4.94,1.55,z]);
box(world,.72,1.15,1.65,M.warmWhite,[3.82,3.6,-6.1],true);cyl(world,.48,.48,.08,M.metal,[4.21,3.6,-6.1],true,[0,0,Math.PI/2],24);
const alleyLamp=new THREE.PointLight(0xffb877,12,5.5,2);alleyLamp.position.set(4.3,3.2,-4.4);world.add(alleyLamp);box(world,.35,.28,.4,M.light,[3.8,3.4,-4.4],true);glow(world,0xffc987,[4.1,3.35,-4.4],2,.18);

// 电线杆与电线、路牌、路灯、凸面镜、护栏
cyl(world,.16,.22,9.2,M.pole,[5.05,4.95,3.25],true,[0,0,0],14);box(world,2.5,.14,.16,M.dark,[5.05,8.7,3.25],true);box(world,1.7,.12,.14,M.dark,[5.05,7.95,3.25],true);
for(const x of[4.15,4.65,5.45,5.95])cyl(world,.09,.11,.32,M.warmWhite,[x,8.92,3.25],false,[0,0,0],10);
cyl(world,.28,.32,.9,M.metal,[5.28,7.05,3.25],true,[0,0,0],16);for(let i=0;i<3;i++)box(world,.44,.045,.44,M.dark,[5.28,6.72+i*.28,3.25]);
cyl(world,.13,.18,7.8,M.pole,[-9.6,4.25,-8.5],true,[0,0,0],12);box(world,1.8,.12,.14,M.dark,[-9.6,7.8,-8.5],true);
for(let i=0;i<3;i++){const off=(i-1)*.35;tube(world,[[-9.6+off,7.95,-8.5],[-4+off,6.9,-5.4],[1+off,7.1,-.5],[5.05+off,8.8,3.25]],.025,M.wire);}
for(let i=0;i<2;i++)tube(world,[[5.05+i*.28,8.15,3.25],[7+i*.28,7.1,-1],[9.5+i*.28,7.3,-7.8],[10.8+i*.28,6.8,-10.8]],.022,M.wire);
tube(world,[[5.05,6.65,3.25],[5.3,7.15,3.5],[6.4,7.2,4.6],[7.3,6.8,5.1]],.08,M.metal);box(world,1.1,.22,.56,M.dark,[7.3,6.72,5.1],true);box(world,.98,.07,.46,M.dark,[7.3,6.63,5.1],true);box(world,.78,.05,.36,M.light,[7.3,6.59,5.1]);glow(world,0xffd29a,[7.3,6.52,5.1],3.4,.26);
// 灯头与光锥共用同一组起止点，保证光从灯罩正下方散开
const lampHead=new THREE.Vector3(7.3,6.56,5.1),lampPool=new THREE.Vector3(7.1,0,6.25);
const lampDir=lampPool.clone().sub(lampHead),lampLen=lampDir.length();
const streetLight=new THREE.SpotLight(0xffb877,108,18,.6,.9,1.4);
streetLight.position.copy(lampHead);streetLight.target.position.copy(lampPool);
streetLight.castShadow=true;streetLight.shadow.mapSize.set(1024,1024);world.add(streetLight,streetLight.target);
const coneMesh=new THREE.Mesh(new THREE.CylinderGeometry(1.9,.13,lampLen,30,1,true),basic(0xff9f5e,{transparent:true,opacity:.055,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}));
coneMesh.position.copy(lampHead).add(lampPool).multiplyScalar(.5);
coneMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),lampDir.clone().normalize());
world.add(coneMesh);
// 灯下光斑：与灯头共用同一个落点，避免光束与灯位错位
const poolTex=canvasTex(256,256,(x,w,h)=>{const g=x.createRadialGradient(128,128,6,128,128,126);g.addColorStop(0,'rgba(255,196,132,.8)');g.addColorStop(.45,'rgba(255,170,104,.3)');g.addColorStop(1,'rgba(255,170,110,0)');x.fillStyle=g;x.fillRect(0,0,w,h);});
add(world,new THREE.PlaneGeometry(5.6,5.6),basic(0xffb877,{map:poolTex,transparent:true,opacity:.52,depthWrite:false,blending:THREE.AdditiveBlending}),[7.1,.191,6.25],[-Math.PI/2,0,0],[1,1,1],false,false);
const roadSign=canvasTex(512,220,(x,w,h)=>{x.fillStyle='#477d91';x.fillRect(0,0,w,h);x.strokeStyle='#e6eee7';x.lineWidth=10;x.strokeRect(10,10,w-20,h-20);x.fillStyle='#f1f3e9';x.textAlign='center';x.font='700 72px "Yu Gothic",sans-serif';x.fillText('青葉町',w/2,105);x.font='30px sans-serif';x.fillText('AOBA-CHO',w/2,170);});picture(world,1.85,.8,roadSign,[5.02,4.85,3.48]);
add(world,new THREE.TorusGeometry(.47,.06,8,26),M.metal,[5.05,5.85,3.48]);cyl(world,.42,.42,.06,M.glass,[5.05,5.85,3.47],false,[Math.PI/2,0,0],26);
for(const[x,z]of[[3.6,4.55],[4.65,4.55],[5.75,3.7],[5.75,2.55]]){cyl(world,.055,.07,1.05,M.white,[x,.88,z],false,[0,0,0],8);sphere(world,.09,M.yellow,[x,1.32,z]);}
bar(world,[3.6,1.15,4.55],[4.65,1.15,4.55],.055,M.white);bar(world,[5.75,1.15,3.7],[5.75,1.15,2.55],.055,M.white);

// 透明展示玻璃罩：方形底座、五面玻璃、细边线与柔和反射
const displayCase=new THREE.Group();world.add(displayCase);
const caseSize=25.4,caseHalf=caseSize/2,caseBottom=-1.22,caseHeight=13.8,caseTop=caseBottom+caseHeight,caseMid=(caseBottom+caseTop)/2;
const glassMat=new THREE.MeshPhysicalMaterial({color:0xc8e0e8,roughness:.07,metalness:.04,clearcoat:1,clearcoatRoughness:.04,transparent:true,opacity:.028,side:THREE.DoubleSide,depthWrite:false});
function glassPanel(w,h,pos,rot){const p=add(displayCase,new THREE.PlaneGeometry(w,h),glassMat,pos,rot,[1,1,1],false,false);p.renderOrder=20;return p;}
glassPanel(caseSize,caseHeight,[0,caseMid,caseHalf],[0,0,0]);
glassPanel(caseSize,caseHeight,[0,caseMid,-caseHalf],[0,Math.PI,0]);
glassPanel(caseSize,caseHeight,[caseHalf,caseMid,0],[0,Math.PI/2,0]);
glassPanel(caseSize,caseHeight,[-caseHalf,caseMid,0],[0,-Math.PI/2,0]);
glassPanel(caseSize,caseSize,[0,caseTop,0],[-Math.PI/2,0,0]);
const caseEdges=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(caseSize,caseHeight,caseSize)),new THREE.LineBasicMaterial({color:0xa9c4cf,transparent:true,opacity:.4,depthWrite:false}));
caseEdges.position.y=caseMid;caseEdges.renderOrder=21;displayCase.add(caseEdges);
// 四角金属连接件，让玻璃罩有真实的收藏品展示盒结构
for(const x of[-caseHalf,caseHalf])for(const z of[-caseHalf,caseHalf]){
 box(displayCase,.18,.3,.18,M.metal,[x,caseBottom+.15,z],true);
 box(displayCase,.12,.12,.12,M.metal,[x,caseTop-.02,z],false);
}
const caseGlintTex=canvasTex(128,512,(x,w,h)=>{
 const gx=x.createLinearGradient(0,0,w,0);gx.addColorStop(0,'rgba(255,255,255,0)');gx.addColorStop(.46,'rgba(255,255,255,.5)');gx.addColorStop(.54,'rgba(255,255,255,.5)');gx.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gx;x.fillRect(0,0,w,h);
 const gy=x.createLinearGradient(0,0,0,h);gy.addColorStop(0,'rgba(0,0,0,1)');gy.addColorStop(.15,'rgba(0,0,0,0)');gy.addColorStop(.78,'rgba(0,0,0,0)');gy.addColorStop(1,'rgba(0,0,0,1)');x.globalCompositeOperation='destination-out';x.fillStyle=gy;x.fillRect(0,0,w,h);
});
function caseGlint(w,h,pos,rot,opacity){const m=new THREE.MeshBasicMaterial({map:caseGlintTex,color:0xeaf7ff,transparent:true,opacity,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending});const p=add(displayCase,new THREE.PlaneGeometry(w,h),m,pos,rot,[1,1,1],false,false);p.renderOrder=22;}
caseGlint(2.2,caseHeight-.8,[-8.3,caseMid,caseHalf+.015],[0,0,-.16],.11);
caseGlint(.72,caseHeight-.8,[8.9,caseMid,caseHalf+.018],[0,0,-.16],.08);
caseGlint(1.4,caseHeight-.8,[caseHalf+.015,caseMid,-5.5],[0,Math.PI/2,.14],.075);
caseGlint(9,.55,[-3.2,caseTop+.015,-3.6],[-Math.PI/2,0,-.28],.08);
// 雨滴涟漪与屋檐滴水
const rippleMat=basic(0x9fc9d7,{transparent:true,opacity:.25,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending});const ripples=[];
for(let i=0;i<32;i++){const r=add(world,new THREE.RingGeometry(.09,.105,20),rippleMat.clone(),[-10+(i*3.17)%20,.19,4.8+(i*1.73)%6.3],[-Math.PI/2,0,0],[1,1,1],false,false);r.userData.phase=(i*.173)%1;ripples.push(r);}
const dripPos=[];for(let i=0;i<44;i++){const x=-8.6+i*.27;dripPos.push(x,3.35,2.0,x-.03,3.0-(i%4)*.16,2.02);}
const dripGeo=new THREE.BufferGeometry();dripGeo.setAttribute('position',new THREE.Float32BufferAttribute(dripPos,3));world.add(new THREE.LineSegments(dripGeo,new THREE.LineBasicMaterial({color:0x9fc9d7,transparent:true,opacity:.32})));

// 雨丝：单次绘制
const rainCount=reducedMotion?140:(viewW<520?260:420),rainData=new Float32Array(rainCount*6),rainSpeed=[];
for(let i=0;i<rainCount;i++){const x=-11.7+Math.random()*23.4,y=Math.random()*12.3,z=-11.7+Math.random()*23.4,len=.28+Math.random()*.48;rainData.set([x,y,z,x-.07,y-len,z+.02],i*6);rainSpeed.push(7+Math.random()*8);}
const rainGeo=new THREE.BufferGeometry();rainGeo.setAttribute('position',new THREE.BufferAttribute(rainData,3));scene.add(new THREE.LineSegments(rainGeo,new THREE.LineBasicMaterial({color:0xa9cee0,transparent:true,opacity:.34,blending:THREE.AdditiveBlending,depthWrite:false})));

// 夜景布光
scene.add(new THREE.HemisphereLight(0xa8bcc8,0x24201c,2.15));
const moon=new THREE.DirectionalLight(0xc6ccd0,2.3);moon.position.set(-12,22,14);moon.castShadow=true;moon.shadow.mapSize.set(2048,2048);moon.shadow.camera.left=-20;moon.shadow.camera.right=20;moon.shadow.camera.top=20;moon.shadow.camera.bottom=-20;moon.shadow.bias=-.00035;scene.add(moon);
const rim=new THREE.DirectionalLight(0x93a7b2,1.1);rim.position.set(12,10,-14);scene.add(rim);
const shadowTex=canvasTex(256,256,(x,w,h)=>{const g=x.createRadialGradient(128,128,25,128,128,126);g.addColorStop(0,'rgba(0,0,0,.52)');g.addColorStop(.7,'rgba(0,0,0,.2)');g.addColorStop(1,'rgba(0,0,0,0)');x.fillStyle=g;x.fillRect(0,0,w,h);});
add(scene,new THREE.PlaneGeometry(36,36),basic(0x000000,{map:shadowTex,transparent:true,opacity:.7,depthWrite:false}),[0,-1.3,0],[-Math.PI/2,0,0],[1,1,1],false,false);


// 静态部件合批： opaque Mesh 与描边分别按材质合并，保留玻璃、涟漪、辉光等透明对象
function mergeStaticDiorama(root){
 root.updateMatrixWorld(true);
 const buckets=new Map(), originals=[];
 function collect(obj,type){
  if(!obj.geometry||!obj.material||Array.isArray(obj.material))return;
  if(type==='mesh'){
   if(obj.isInstancedMesh||obj.material.transparent||obj.material.opacity<1)return;
   if(obj.children.some(child=>!child.isLineSegments))return;
  }
  const key=[type,obj.material.uuid,obj.renderOrder,obj.castShadow,obj.receiveShadow].join('|');
  if(!buckets.has(key))buckets.set(key,{type,material:obj.material,renderOrder:obj.renderOrder,castShadow:obj.castShadow,receiveShadow:obj.receiveShadow,geometries:[]});
  const geometry=obj.geometry.index?obj.geometry.toNonIndexed():obj.geometry.clone();
  geometry.applyMatrix4(obj.matrixWorld);
  buckets.get(key).geometries.push(geometry);originals.push(obj);
 }
 root.traverse(obj=>{if(obj.isMesh)collect(obj,'mesh');else if(obj.isLineSegments)collect(obj,'line');});
 function join(geometries){
  const result=new THREE.BufferGeometry();
  for(const name of['position','normal','uv']){
   if(!geometries.every(g=>g.attributes[name]))continue;
   const length=geometries.reduce((sum,g)=>sum+g.attributes[name].array.length,0);
   const array=new Float32Array(length);let offset=0;
   for(const g of geometries){array.set(g.attributes[name].array,offset);offset+=g.attributes[name].array.length;}
   result.setAttribute(name,new THREE.BufferAttribute(array,geometries[0].attributes[name].itemSize));
  }
  result.computeBoundingSphere();return result;
 }
 for(const bucket of buckets.values()){
  const merged=bucket.type==='mesh'?new THREE.Mesh(join(bucket.geometries),bucket.material):new THREE.LineSegments(join(bucket.geometries),bucket.material);
  merged.renderOrder=bucket.renderOrder;merged.castShadow=bucket.castShadow;merged.receiveShadow=bucket.receiveShadow;
  scene.add(merged);
  bucket.geometries.forEach(g=>g.dispose());
 }
 originals.forEach(obj=>obj.removeFromParent());
}
mergeStaticDiorama(world);

const clock=new THREE.Clock();let elapsed=0,lastFrame=0,inView=true;
const visibilityObserver=new IntersectionObserver(entries=>{inView=entries[0].isIntersecting;if(inView)clock.getDelta();},{rootMargin:'120px'});
visibilityObserver.observe(host);
function resizeHero(){
 const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight),a=w/h,hh=a<1?19/a:20;
 camera.left=-hh*a;camera.right=hh*a;camera.top=hh;camera.bottom=-hh;camera.updateProjectionMatrix();
 renderer.setPixelRatio(Math.min(devicePixelRatio||1,w<520?1.25:1.5));renderer.setSize(w,h);
 controls.goalZoom=a<.85?1.0:a<1.15?1.08:1.14;
}
const resizeObserver=new ResizeObserver(resizeHero);resizeObserver.observe(host);
addEventListener('resize',resizeHero,{passive:true});
host.tabIndex=0;
host.addEventListener('keydown',e=>{
 if(e.key==='ArrowLeft')controls.goalTheta+=.12;else if(e.key==='ArrowRight')controls.goalTheta-=.12;
 else if(e.key==='ArrowUp')controls.goalPhi=Math.max(.4,controls.goalPhi-.08);else if(e.key==='ArrowDown')controls.goalPhi=Math.min(1.42,controls.goalPhi+.08);
 else if(e.key==='+'||e.key==='=')controls.goalZoom=Math.min(2.8,controls.goalZoom*1.1);else if(e.key==='-')controls.goalZoom=Math.max(.6,controls.goalZoom/1.1);else return;
 e.preventDefault();
});
function animate(now=0){
 if(contextLost)return;
 requestAnimationFrame(animate);
 if(!inView||document.hidden){clock.getDelta();return;}
 const fps=host.clientWidth<520?30:40;if(now-lastFrame<1000/fps)return;
 const dt=Math.min(.05,clock.getDelta());lastFrame=now;elapsed+=dt;controls.update(dt);
 if(!reducedMotion){
  for(let i=0;i<rainCount;i++){const k=i*6,s=rainSpeed[i]*dt;rainData[k+1]-=s;rainData[k+4]-=s;rainData[k]-=dt*.7;rainData[k+3]-=dt*.7;if(rainData[k+1]<0){const x=-11.7+Math.random()*23.4,y=10+Math.random()*2.3,z=-11.7+Math.random()*23.4,len=.28+Math.random()*.48;rainData.set([x,y,z,x-.07,y-len,z+.02],k);}}rainGeo.attributes.position.needsUpdate=true;
  ripples.forEach(r=>{const p=(elapsed*.55+r.userData.phase)%1;r.scale.setScalar(.4+p*4.2);r.material.opacity=(1-p)*.22;});
  reflectionMats.forEach((m,i)=>m.opacity=(.17+i*.023)*(1+.14*Math.sin(elapsed*1.4+i)));
  signLight.intensity=24+Math.sin(elapsed*1.6)*.8;
 }
 renderer.render(scene,camera);
}
requestAnimationFrame(animate);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)clock.getDelta();});
window.heroDiorama={scene,camera,renderer,controls,world,displayCase};
})();

  