import { engineRuntime, formaTrackFor, timed } from './engine-ops.ts';
import { explorationLayout } from '../packages/engine-runtime/src/forma/track.ts';
import { EngineBridge } from '../packages/engine-runtime/src/engine-bridge.ts';
import { setupRacing } from '../packages/engine-runtime/src/track.ts';
import { touringParams } from '../packages/engine-runtime/src/vehicle-params.ts';

export function exploreCheck() {
  return timed('explore_check', async () => {
    const world = 'mediterranean-valley@1';
    const track = await formaTrackFor(world);
    if (!track) return {ok:false, error:'WORLD_MISSING'};
    const engine = new EngineBridge(await engineRuntime(),track.halfExtent,60);
    try {
      const raw=engine.raw;
      const car=setupRacing(engine,explorationLayout(track),touringParams());
      const ids=raw.start_exploring(car);
      if (ids.length!==2) return {ok:false,error:'SPAWN_FAILED'};
      function position(id:number) {
        const s=engine.syncTransforms(), offset=s.ids.indexOf(id)*s.stride;
        if(offset<0) throw new Error('ENTITY_MISSING');
        return s.data.slice(offset,offset+3);
      }
      function run(ticks:number,y=0,actions=0) {
        raw.set_input(0,y,actions);
        for(let i=0;i<ticks;i++) raw.step();
      }
      const start=position(car), npc=position(ids[1]);
      run(10); run(5,0,16);
      const entered=raw.riding();
      run(45,1); run(1,0,16);
      const locked=raw.riding();
      run(100,0,1); run(1,0,16);
      const exited=!raw.riding();
      const p=position(ids[0]);
      run(30,1);
      const distance=(id:number, from:Float32Array) => {
        const [x,y,z]=position(id);
        return Math.hypot(x-from[0],y-from[1],z-from[2]);
      };
      const driven=distance(car,start), walked=distance(ids[0],p), patrol=distance(ids[1],npc);
      return {ok:entered && locked && exited && driven>1 && walked>.5 && patrol>1,
        world,entered,locked,exited,driven,walked,patrol,hash:raw.state_hash()};
    } finally {engine.dispose();}
  });
}
