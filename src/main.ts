import {
  ArcRotateCamera, Color3, Color4, DirectionalLight, DynamicTexture, Engine,
  HemisphericLight, MeshBuilder, Scene, StandardMaterial, TransformNode,
  UniversalCamera, Vector3
} from '@babylonjs/core';
import './style.css';
import { loadBlock17World, type GameWorldBounds } from './block17-world';

type CameraMode = 'third' | 'first';
const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector);
const canvas = $('#game-canvas') as HTMLCanvasElement;
const overlay = $('#start-overlay')!;
const startButton = $('#start-button') as HTMLButtonElement;
const cameraButton = $('#camera-toggle') as HTMLButtonElement;
const fpsLabel = $('#fps-counter')!;
const crosshair = $('#crosshair')!;
const errorBox = $('#error-message')!;

function showError(message: string) {
  errorBox.hidden = false;
  errorBox.textContent = message;
}

let engine: Engine;
try {
  engine = new Engine(canvas, false, { stencil: false, preserveDrawingBuffer: false, powerPreference: 'low-power' }, false);
} catch (error) {
  showError('WebGL could not start. Try Chrome or Edge and check that hardware acceleration is enabled. ' + String(error));
  throw error;
}
engine.setHardwareScalingLevel(1.5);

const scene = new Scene(engine);
scene.clearColor = new Color4(0.67, 0.77, 0.75, 1);
scene.ambientColor = new Color3(.4, .4, .4);
const sky = new HemisphericLight('sky', new Vector3(0, 1, 0), scene);
sky.intensity = .9;
const sun = new DirectionalLight('sun', new Vector3(-.4, -1, .3), scene);
sun.intensity = .45;

function mat(name: string, color: Color3) {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color;
  m.specularColor = Color3.Black();
  return m;
}
const m = {
  ground: mat('dusty-ground', new Color3(.53,.57,.47)),
  road: mat('worn-asphalt', new Color3(.19,.21,.21)),
  sidewalk: mat('concrete', new Color3(.55,.55,.5)),
  line: mat('faded-road-paint', new Color3(.75,.69,.5)),
  wall: [mat('plaster-sand',new Color3(.72,.63,.5)),mat('plaster-green',new Color3(.56,.65,.56)),mat('plaster-grey',new Color3(.61,.62,.57))],
  roof: mat('roof-concrete',new Color3(.45,.46,.42)),
  glass: mat('dark-window',new Color3(.1,.19,.21)),
  door: mat('shop-door',new Color3(.3,.22,.15)),
  green: mat('shop-green',new Color3(.08,.31,.19)),
  red: mat('bike-red',new Color3(.63,.1,.08)),
  tyre: mat('tyre',new Color3(.05,.06,.06)),
  shirt: mat('player-shirt',new Color3(.19,.3,.35)),
  skin: mat('skin',new Color3(.63,.42,.29)),
  pants: mat('pants',new Color3(.13,.16,.18)),
  npc: mat('npc-shirt',new Color3(.55,.31,.19))
};
function box(name: string, pos: Vector3, size: Vector3, material: StandardMaterial, parent?: TransformNode) {
  const mesh = MeshBuilder.CreateBox(name,{width:size.x,height:size.y,depth:size.z},scene);
  mesh.position.copyFrom(pos); mesh.material=material; if(parent) mesh.parent=parent; return mesh;
}
function flat(name:string,x:number,z:number,w:number,d:number,y:number,material:StandardMaterial){
  const mesh=MeshBuilder.CreateGround(name,{width:w,height:d,subdivisions:1},scene);
  mesh.position.set(x,y,z); mesh.material=material; return mesh;
}
function sign(label:string,color:string){
  const tex=new DynamicTexture('sign-'+label,{width:512,height:128},scene,false);
  const ctx=tex.getContext() as unknown as CanvasRenderingContext2D; ctx.fillStyle=color; ctx.fillRect(0,0,512,128);
  ctx.fillStyle='#f4f0df'; ctx.font='bold 48px Arial'; ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(label,256,66,480); tex.update(false);
  const material=new StandardMaterial('sign-'+label,scene); material.diffuseTexture=tex; material.specularColor=Color3.Black(); return material;
}

const worldMeshStart = scene.meshes.length;

// Greybox street. Positions are illustrative and are not a surveyed Block 17 map.
flat('ground',0,0,150,150,-.16,m.ground);
flat('main-road',0,0,13,112,-.08,m.road);
flat('cross-road',0,0,94,13,-.075,m.road);
flat('sidewalk-west',-8,0,2.5,112,-.035,m.sidewalk);
flat('sidewalk-east',8,0,2.5,112,-.035,m.sidewalk);
flat('sidewalk-north',0,8,94,2.5,-.03,m.sidewalk);
flat('sidewalk-south',0,-8,94,2.5,-.03,m.sidewalk);
for(let z=-48;z<=48;z+=12) flat('road-mark-'+z,0,z,.16,5,-.025,m.line);

// Sample road-damage placeholders; replace with a verified street survey later.
const potholes=[[-3.8,-21,1.35,.85],[2.9,-6,1,.7],[-1.5,14,1.55,.9],[4,33,.9,.65]];
potholes.forEach(([x,z,sx,sz],i)=>{
  const edge=MeshBuilder.CreateDisc('broken-edge-'+i,{radius:1,tessellation:10},scene);
  edge.scaling.set(sx,1,sz); edge.position.set(x,-.018,z); edge.rotation.x=Math.PI/2; edge.material=m.roof;
  const hole=MeshBuilder.CreateDisc('pothole-'+i,{radius:.72,tessellation:9},scene);
  hole.scaling.set(sx,1,sz); hole.position.set(x,-.014,z); hole.rotation.x=Math.PI/2; hole.material=m.tyre;
});

const signMats=[sign('GENERAL STORE','#16563b'),sign('CHAI HOTEL','#78421e'),sign('MOBILE ZONE','#24495a'),sign('TAILOR','#6c2b2b'),sign('PHARMACY','#1d6448'),sign('AUTO PARTS','#4f5141')];

function building(x:number,z:number,w:number,d:number,h:number,i:number){
  box('building-'+i,new Vector3(x,h/2,z),new Vector3(w,h,d),m.wall[i%3]);
  box('roof-'+i,new Vector3(x,h+.22,z),new Vector3(w+.25,.44,d+.25),m.roof);
  const front=x<0?x+w/2+.04:x-w/2-.04;
  const s=MeshBuilder.CreatePlane('shop-sign-'+i,{width:Math.min(w-.6,7),height:1.05},scene);
  s.position.set(front,2.8,z); s.rotation.y=x<0?Math.PI/2:-Math.PI/2; s.material=signMats[i%signMats.length];
  for(let j=0;j<2;j++) box('window-'+i+'-'+j,new Vector3(front,1.4,z-1+j*2),new Vector3(.07,.95,1.2),m.glass);
  box('door-'+i,new Vector3(front,1.05,z+2.3),new Vector3(.09,2,.9),m.door);

}
const buildings=[[-15,-39,10,12,5.7],[-15,-18,9,13,6.4],[-15,5,11,12,5.2],[-15,28,10,13,6],[-15,48,9,10,5.4],[15,-39,10,12,5.4],[15,-18,11,13,6.2],[15,5,9,12,5.7],[15,28,10,13,6.4],[15,48,9,10,5.3],[-37,-15,12,10,5.3],[-37,15,12,10,6.2],[37,-15,12,10,5.7],[37,15,12,10,5.5]];
buildings.forEach((b,i)=>building(b[0],b[1],b[2],b[3],b[4],i));

// Utility poles and a chai stall.
for(const z of [-42,-15,15,42]){
  box('pole-'+z,new Vector3(-10.1,3.2,z),new Vector3(.16,6.4,.16),m.roof);
  box('pole-arm-'+z,new Vector3(-10.1,6.05,z),new Vector3(1.5,.12,.12),m.roof);
}
box('chai-counter',new Vector3(9.7,.6,3),new Vector3(2.5,1.2,1.5),m.door);
box('chai-canopy',new Vector3(9.7,1.75,3),new Vector3(2.9,.16,1.9),m.green);
box('chai-post-a',new Vector3(8.4,1,2.3),new Vector3(.08,2,.08),m.door);
box('chai-post-b',new Vector3(11,1,2.3),new Vector3(.08,2,.08),m.door);

function resident(name:string,x:number,z:number){
  const root=new TransformNode(name,scene); root.position.set(x,0,z);
  const torso=MeshBuilder.CreateCapsule(name+'-body',{height:1.15,radius:.28,tessellation:6,subdivisions:1},scene);
  torso.position.y=.86; torso.material=m.npc; torso.parent=root;
  const head=MeshBuilder.CreateSphere(name+'-head',{diameter:.38,segments:8},scene);
  head.position.y=1.62; head.material=m.skin; head.parent=root;
}
resident('resident-at-chai-stall',8.6,5.4);
resident('resident-near-shop',-9.1,-4.2);
box('carrom-table',new Vector3(-9.7,.78,-5.8),new Vector3(1.8,.12,1.8),m.door);

// Parked CD70-inspired prop. This is scenery only in v0.1.
const bike=new TransformNode('cd70-placeholder',scene); bike.position.set(4.7,0,-2.6);
for(const z of [-.85,.85]){
  const wheel=MeshBuilder.CreateCylinder('bike-wheel',{diameter:.76,height:.16,tessellation:12},scene);
  wheel.rotation.z=Math.PI/2; wheel.position.set(0,.4,z); wheel.material=m.tyre; wheel.parent=bike;
}
box('bike-tank',new Vector3(0,.95,0),new Vector3(.42,.43,.85),m.red,bike);
box('bike-seat',new Vector3(0,1.12,-.45),new Vector3(.34,.16,.7),m.tyre,bike);
box('bike-handlebar',new Vector3(0,1.25,.83),new Vector3(1,.08,.08),m.tyre,bike);

const worldPlaceholderMeshes = scene.meshes.slice(worldMeshStart);

// Placeholder controllable character.
const player=new TransformNode('player',scene); player.position.set(0,0,3);
const body=MeshBuilder.CreateCapsule('player-body',{height:1.25,radius:.32,tessellation:6,subdivisions:1},scene);
body.position.y=.92; body.material=m.shirt; body.parent=player;
const head=MeshBuilder.CreateSphere('player-head',{diameter:.48,segments:8},scene);
head.position.y=1.78; head.material=m.skin; head.parent=player;
const leftArm=box('left-arm',new Vector3(-.39,.92,0),new Vector3(.17,.72,.19),m.shirt,player);
const rightArm=box('right-arm',new Vector3(.39,.92,0),new Vector3(.17,.72,.19),m.shirt,player);
const leftLeg=box('left-leg',new Vector3(-.17,.32,0),new Vector3(.22,.62,.25),m.pants,player);
const rightLeg=box('right-leg',new Vector3(.17,.32,0),new Vector3(.22,.62,.25),m.pants,player);
const playerParts=[body,head,leftArm,rightArm,leftLeg,rightLeg];

const third=new ArcRotateCamera('third-camera',-Math.PI/2,1.16,8.5,player.position.clone(),scene);
third.lowerRadiusLimit=5.5; third.upperRadiusLimit=10; third.lowerBetaLimit=.7; third.upperBetaLimit=1.48; third.inputs.clear();
const first=new UniversalCamera('first-camera',player.position.add(new Vector3(0,1.62,0)),scene);
first.inputs.clear(); first.minZ=.08;
let mode:CameraMode='third', yaw=0, pitch=0, started=false, locked=false, jumping=false, vy=0, walkClock=0;
const keys=new Set<string>();
let worldBounds: GameWorldBounds | null = null;
const collides=(x:number,z:number)=>worldBounds !== null && (x < worldBounds.minX || x > worldBounds.maxX || z < worldBounds.minZ || z > worldBounds.maxZ);
function syncCamera(){
  first.position.copyFrom(player.position.add(new Vector3(0,1.62,0)));
  first.rotation.set(pitch,yaw,0);
  third.alpha=yaw-Math.PI/2;
  third.beta=Math.max(.7,Math.min(1.48,1.16-pitch*.45));
  third.setTarget(player.position.add(new Vector3(0,1.05,0)));
}
function setMode(){
  scene.activeCamera=mode==='third'?third:first;
  crosshair.classList.toggle('visible',mode==='first');
  cameraButton.innerHTML='Switch to '+(mode==='third'?'First':'Third')+' Person <kbd>V</kbd>';
  playerParts.forEach(part=>part.isVisible=mode!=='first');
  syncCamera();
}
function toggleCamera(){mode=mode==='third'?'first':'third';setMode();}
function update(dt:number){
  const forward=Number(keys.has('KeyW')||keys.has('ArrowUp'))-Number(keys.has('KeyS')||keys.has('ArrowDown'));
  const side=Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
  const len=Math.hypot(forward,side);
  if(len>0){
    const f=new Vector3(Math.sin(yaw),0,Math.cos(yaw));
    const r=new Vector3(Math.cos(yaw),0,-Math.sin(yaw));
    const dir=f.scale(forward/len).add(r.scale(side/len));
    const speed=keys.has('ShiftLeft')||keys.has('ShiftRight')?6.2:3.9;
    const nx=player.position.x+dir.x*speed*dt,nz=player.position.z+dir.z*speed*dt;
    if(!collides(nx,player.position.z))player.position.x=nx;
    if(!collides(player.position.x,nz))player.position.z=nz;
    player.rotation.y=Math.atan2(dir.x,dir.z); walkClock+=dt*(speed>5?11:7);
  }
  if(keys.has('Space')&&!jumping){vy=5.2;jumping=true;}
  if(jumping){player.position.y+=vy*dt;vy-=14.5*dt;if(player.position.y<=0){player.position.y=0;vy=0;jumping=false;}}
  const stride=len?Math.sin(walkClock)*.38:0;
  leftArm.rotation.x=stride;rightArm.rotation.x=-stride;leftLeg.rotation.x=-stride;rightLeg.rotation.x=stride;
  syncCamera();
}
function captureMouse(){if(started)canvas.requestPointerLock?.();}
startButton.addEventListener('click',()=>{started=true;overlay.style.display='none';canvas.focus();captureMouse();});
cameraButton.addEventListener('click',()=>{toggleCamera();canvas.focus();});
canvas.tabIndex = 0;
let dragging = false;
let lastPointerX = 0;
let lastPointerY = 0;
function rotateView(dx: number, dy: number) {
  yaw += dx * .0028;
  pitch = Math.max(-.62, Math.min(.62, pitch - dy * .0022));
  syncCamera();
}
canvas.addEventListener('click',()=>{if(started&&!locked)captureMouse();});
canvas.addEventListener('pointerdown',e=>{
  if(!started || locked || e.button !== 0) return;
  dragging = true;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener('pointermove',e=>{
  if(!started || locked || !dragging) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  rotateView(dx,dy);
});
canvas.addEventListener('pointerup',()=>{dragging=false;});
canvas.addEventListener('pointercancel',()=>{dragging=false;});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
document.addEventListener('pointerlockchange',()=>{locked=document.pointerLockElement===canvas;});
document.addEventListener('mousemove',e=>{if(!locked||!started)return;rotateView(e.movementX,e.movementY);});
window.addEventListener('keydown',e=>{
  if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  if(started) keys.add(e.code);
  if(e.code==='KeyV'&&!e.repeat&&started) toggleCamera();
}, {capture:true});
window.addEventListener('keyup',e=>keys.delete(e.code), {capture:true});
window.addEventListener('blur',()=>keys.clear());
window.addEventListener('resize',()=>engine.resize());
setMode();

const mapStatus = document.querySelector<HTMLElement>('#map-status');
const mapAttribution = document.querySelector<HTMLElement>('#map-attribution');
loadBlock17World(scene, player, worldPlaceholderMeshes).then(result => {
  if (mapStatus) mapStatus.textContent = result.message;
  if (result.loaded) {
    worldBounds = result.bounds ?? null;
    if (mapAttribution) mapAttribution.textContent = '© OpenStreetMap contributors · ODbL 1.0';
    syncCamera();
    console.info(result.message);
  } else {
    console.info(result.message);
  }
}).catch(error => {
  if (mapStatus) mapStatus.textContent = 'Block 17 map import failed; greybox remains active.';
  console.error('Block 17 map load failed:', error);
});

const frameMs=1000/30;let last=performance.now(),lastFps=0;
engine.runRenderLoop(()=>{
  const now=performance.now();if(now-last<frameMs)return;
  const dt=Math.min((now-last)/1000,.05);last=now;
  if(started)update(dt);
  scene.render();
  if(now-lastFps>500){fpsLabel.textContent='FPS: '+Math.round(engine.getFps());lastFps=now;}
});