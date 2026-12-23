import RAPIER from '@dimforge/rapier3d-compat';
await RAPIER.init();
const w=new RAPIER.World({x:0,y:-9.81,z:0}); w.timestep=1/120;
w.createCollider(RAPIER.ColliderDesc.cuboid(5000,1,5000).setTranslation(0,-1,0));
const b=w.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0,.7,0).setCanSleep(false).setAdditionalMassProperties(1300,{x:0,y:-.24,z:0},{x:2200,y:2400,z:700},{x:0,y:0,z:0,w:1}));
w.createCollider(RAPIER.ColliderDesc.roundCuboid(.85,.4,2.1,.1).setTranslation(0,.1,0).setDensity(0),b);
const v=w.createVehicleController(b); v.indexUpAxis=1; v.setIndexForwardAxis=2;
for(const [x,z] of [[.8,1.3],[-.8,1.3],[.8,-1.3],[-.8,-1.3]]) v.addWheel({x,y:0,z},{x:0,y:-1,z:0},{x:-1,y:0,z:0},.3,.34);
for(let i=0;i<4;i++){v.setWheelSuspensionStiffness(i,45);v.setWheelSuspensionCompression(i,4);v.setWheelSuspensionRelaxation(i,5);v.setWheelMaxSuspensionForce(i,1e5);v.setWheelFrictionSlip(i,1.6);v.setWheelSideFrictionStiffness(i,1);}
const run=(n)=>{for(let i=0;i<n;i++){v.updateVehicle(1/120);w.step();}};
run(240); console.log('rest y',b.translation().y,'susp',v.wheelSuspensionLength(0),'F',v.wheelSuspensionForce(0));
v.setWheelEngineForce(2,3000);v.setWheelEngineForce(3,3000);run(120);
console.log('after 1s engine +3000x2: v',b.linvel(),'speed',v.currentVehicleSpeed(),'expect',6000/1300);
v.setWheelSteering(0,.05);v.setWheelSteering(1,.05);run(60);console.log('steer +: yawrate',b.angvel().y,'x',b.translation().x);
v.setWheelEngineForce(2,0);v.setWheelEngineForce(3,0);v.setWheelSteering(0,0);v.setWheelSteering(1,0);
let s0=v.currentVehicleSpeed();for(let i=0;i<4;i++)v.setWheelBrake(i,3000/120);run(30);console.log('brake 3000N/wheel*dt, .25s: dv',v.currentVehicleSpeed()-s0,'expect',-12000/1300*.25);
console.log('rot',v.wheelRotation(0),'side',v.wheelSideImpulse(0));
