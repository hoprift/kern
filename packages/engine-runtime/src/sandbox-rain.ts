import {spawnBody,type PhysicsRaw,type Sandbox} from './physics.ts';

/** Track only manually added bodies. Never despawn original scene entities. */
export class SandboxRain {
  private ids:number[]=[];
  get count(){return this.ids.length;}
  reset(){this.ids.length=0;}

  spawn(raw:PhysicsRaw,scene:Sandbox){
    const half=scene.halfExtent-3;
    let seed=scene.entities.length*7919;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32);
    const added:number[]=[];
    for(let i=0;i<50;i++){
      const id=spawnBody(raw,'sphere',[(rnd()*2-1)*half,8+rnd()*6,(rnd()*2-1)*half],1,
        [0,0,0],{friction:.6,restitution:.3});
      scene.entities.push({id,shape:'sphere',size:1});
      this.ids.push(id);
      added.push(id);
    }
    return added;
  }

  remove(raw:{despawn(id:number):boolean},scene:Sandbox){
    const removed=this.ids.splice(0,50);
    const ids=new Set(removed);
    for(const id of removed)raw.despawn(id);
    scene.entities=scene.entities.filter(e=>!ids.has(e.id));
    return removed;
  }
}
