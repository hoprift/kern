// Renderer-independent budgets. Gameplay and network visibility never use these distances.
const levels = {
    low:    { scale: .75, shadow: 0,    detail: .55, bloom: 0,    reflection: 0,   flash: 0,   haze: 1.15 },
    medium: { scale: 1,   shadow: 1024, detail: .83, bloom: 0,    reflection: .2,  flash: 1,   haze: 1.06 },
    high:   { scale: 1,   shadow: 2048, detail: 1,   bloom: .13,  reflection: .33, flash: 1.4, haze: 1 },
    ultra:  { scale: 1,   shadow: 4096, detail: 1.3, bloom: .21,  reflection: .45, flash: 1.7, haze: .95 },
} as const

export function graphicsProfile(name: string) {
    return Object.hasOwn(levels,name) ? levels[name as keyof typeof levels] : levels.medium
}

export function detailCount(distance:number, farPlane:number, detail:number, near:number, mid:number, far:number) {
    if(distance >= farPlane) return 0
    return distance > 290*detail ? far : distance > 165*detail ? mid : near
}
