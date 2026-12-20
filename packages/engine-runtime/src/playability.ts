import {CHARACTER_ACTION} from './character.ts'
import type {Gameplay,GameplayDefinition,GameplayFrame,GameplayOptions,GameplaySave} from './gameplay.ts'
import type {Playtest} from './game-playtest.ts'
import type {Input,WorldSource} from './session.ts'

interface Runner {
    gameplay(definition:GameplayDefinition,options?:GameplayOptions):Gameplay
    restoreGameplay(save:GameplaySave,world?:WorldSource):Gameplay
    playtest(definition:unknown,hz?:number):Playtest
}
export interface PlayabilityOptions extends GameplayOptions {
    /** Optional scripted solution for pinned worlds with nontrivial routes. */
    solution?:readonly Input[]
}
export interface PlayabilityReport {
    ok:boolean
    checks:string[]
    issue?:{code:string,tick:number,target?:string,detail:string}
    bot?:Playtest
}

function position({state,transforms:t}:GameplayFrame) {
    const index=t.ids.indexOf(state.actor)
    if(index<0||index>=t.count||t.stride<3||t.data.length!==t.count*t.stride||!t.data.every(Number.isFinite))
        throw Error('Ungültige Transformation oder fehlende Spielfigur')
    const offset=index*t.stride
    return [t.data[offset],t.data[offset+2]]
}

/** A bounded smoke run followed by an independent objective run. Only real input advances the simulation. */
export function checkPlayability(kern:Runner,definition:GameplayDefinition,options:PlayabilityOptions={}):PlayabilityReport {
    const checks:string[]=[]
    const {tickRate=60,world,solution}=options
    let game:Gameplay|undefined, copy:Gameplay|undefined
    let stage='definition',tick=0,target:string|undefined
    const fail=(code:string,detail:string):PlayabilityReport=>({ok:false,checks,issue:{code,tick,target,detail}})
    try{
        game=kern.gameplay(definition,{tickRate,world})
        const d=game.definition
        checks.push(stage)
        stage='pause'
        const initial=game.save()
        game.start()
        game.pause()
        const paused=game.step()
        if(paused.state.tick!==0||game.save().hash!==initial.hash)return fail(stage,'Pause verändert den Zustand')
        checks.push(stage)
        stage='transforms'
        const [x,z]=position(paused)
        const drive={x:0,y:1,actions:paused.state.vehicle?0:CHARACTER_ACTION.directional}
        game.start()
        let distance=0
        for(let i=0;i<tickRate&&game.status==='running';i++){
            const frame=game.step(drive)
            tick=frame.state.tick
            const [px,pz]=position(frame)
            distance=Math.max(distance,Math.hypot(px-x,pz-z))
        }
        checks.push(stage)
        // An immediate objective may finish before the first movement update.
        if(distance<.01&&game.status==='running')return fail('motion','Vorwärtsbewegung blockiert. Startpunkt und Kollision prüfen.')
        checks.push(distance>=.01?'motion':'early_finish')
        stage='restore'
        const saved=game.save()
        copy=kern.restoreGameplay(saved,world)
        if(copy.save().hash!==saved.hash||copy.status!==game.status)return fail(stage,'Spielstand weicht nach dem Laden ab')
        for(let i=0;i<12&&game.status==='running';i++){
            tick=game.step(drive).state.tick
            copy.step(drive)
        }
        if(copy.save().hash!==game.save().hash)return fail(stage,'Fortsetzung nach dem Laden weicht ab')
        copy.dispose()
        copy=undefined
        checks.push(stage)
        stage='restart'
        game.restart()
        if(game.state().tick!==0||game.save().hash!==initial.hash)return fail(stage,'Neustart setzt den Anfangszustand nicht zurück')
        checks.push(stage)
        stage='determinism'
        game.start()
        for(let i=0;i<saved.tick;i++)game.step(drive)
        if(game.save().hash!==saved.hash)return fail(stage,'Gleiche Eingaben liefern unterschiedliche Zustände')
        checks.push(stage)
        stage='simulation'
        if('world' in d&&d.world==='arena'){
            const bot=kern.playtest(d,tickRate)
            target=bot.target
            tick=bot.ticks
            if(!bot.replay||bot.outcome!=='won')
                return {...fail(!bot.replay?'replay':bot.outcome,'Ziel, Zugang, Gegner und Zeitlimit prüfen'),bot}
            return {ok:true,checks:[...checks,'objectives','replay'],bot}
        }
        if(!solution&&!('game' in d))return fail('solution','Diese Welt benötigt eine Eingabefolge')
        game.restart()
        const goals='game' in d?d.goals:[]
        const reached=new Set<string>()
        let frame=game.step()
        game.start()
        const limit=Math.min(d.seconds*tickRate,120*tickRate)
        while(game.status==='running'&&frame.state.tick<limit){
            const index=frame.state.tick
            target=goals.find(id=>!reached.has(id))
            let input=solution?.[index]
            if(solution&&!input)break
            if(!input){
                const marker=world?.layout.markers?.find(m=>m.id===target)
                if(!marker)break
                const [px,pz]=position(frame)
                const dx=marker.position[0]-px,dz=pz-marker.position[2]
                const scale=Math.max(.5,Math.hypot(dx,dz))
                const car=frame.state.vehicle
                if(car){
                    const angle=Math.atan2(dx,-dz)-car.yaw
                    const error=Math.atan2(Math.sin(angle),Math.cos(angle))
                    const steer=Math.max(-1,Math.min(1,-2*error+car.yawRate*.35))
                    input={x:steer,y:car.speed>6?0:.65,actions:0}
                }else input={x:dx/scale,y:dz/scale,actions:CHARACTER_ACTION.directional}
            }
            frame=game.step(input)
            for(const event of frame.events)if(event.type==='goal')reached.add(event.id)
        }
        tick=frame.state.tick
        if(frame.state.phase!=='won')return fail(frame.state.phase==='running'?'stuck':frame.state.phase,'Route zum Ziel oder Eingabefolge prüfen')
        const end=game.save()
        copy=kern.restoreGameplay(end,world)
        if(copy.save().hash!==end.hash||copy.state().phase!=='won')return fail('replay','Zielsieg wurde nicht reproduziert')
        return {ok:true,checks:[...checks,'objectives','replay']}
    }catch(error){
        return fail(stage,error instanceof Error?error.message:'Prüfung fehlgeschlagen')
    }finally{
        copy?.dispose()
        game?.dispose()
    }
}
