import { graphicsProfile, isGraphicsLevel } from './graphics.ts'

const neutral = {
    sunColor: '#fff3d9', shadowColor: '#dff4ff', shallowColor: '#54dfc7', deepColor: '#087eac',
    sunIntensity: 1, fillIntensity: 1, haze: 1, waveStrength: 1, wind: 1,
    exposure: 1, saturation: 1, contrast: 1, bloom: 0,
}
const presets = {
    neutral,
    tropical: {
        ...neutral, sunColor: '#ffebc5', shadowColor: '#b7deff', shallowColor: '#63f5d6', deepColor: '#0569a2',
        sunIntensity: 1.12, fillIntensity: 1.04, haze: .91, waveStrength: .86, wind: .85,
        exposure: 1.06, saturation: 1.09, contrast: 1.06, bloom: .65,
    },
    golden: {
        ...neutral, sunColor: '#ffbf81', shadowColor: '#afbfff', shallowColor: '#89e6ce', deepColor: '#256184',
        sunIntensity: 1.13, fillIntensity: .95, haze: 1.1, waveStrength: .72, wind: .65,
        exposure: 1.08, saturation: 1.06, contrast: 1.04, bloom: .85,
    },
}
export type EnvironmentStyle = Partial<typeof neutral> & { preset?: keyof typeof presets }
const budgets = {
    low:    {shadowRange: 0,  caustics: 0,   ao: 0},
    medium: {shadowRange: 25, caustics: .7,  ao: 0},
    high:   {shadowRange: 42, caustics: 1,   ao: .45},
    ultra:  {shadowRange: 54, caustics: 1,   ao: .65},
}

/** Resolve once per change. Never persist the quality-adjusted result as authored settings. */
export function environmentDefaults(style?: EnvironmentStyle | null): Required<EnvironmentStyle> {
    const preset = style?.preset === 'tropical' || style?.preset === 'golden' ? style.preset : 'neutral'
    const values = {...presets[preset]}
    for (const key of ['sunColor','shadowColor','shallowColor','deepColor'] as const) {
        const color = style?.[key]
        if (typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) values[key] = color
    }
    for (const key of ['sunIntensity','fillIntensity','haze','waveStrength','wind','exposure','saturation','contrast','bloom'] as const) {
        const n = style?.[key]
        if (typeof n === 'number' && Number.isFinite(n)) values[key] = Math.max(0, Math.min(key === 'bloom' ? 1 : 2, n))
    }
    return {preset, ...values}
}

export function environmentProfile(style?: EnvironmentStyle | null, level = 'medium') {
    const values = environmentDefaults(style)
    const quality = isGraphicsLevel(level) ? level : 'medium'
    const graphics = graphicsProfile(quality)
    return {
        ...values, ...budgets[quality],
        shadowSize: graphics.shadow, reflection: graphics.reflection, bloom: values.bloom * graphics.bloom,
        haze: values.haze * graphics.haze, wind: values.wind * (quality === 'low' ? .6 : 1),
    }
}
export type EnvironmentProfile = ReturnType<typeof environmentProfile>

// Linear in/out. Compress only the shoulder, preserving shadow detail and avoiding hard white clipping.
export const gradeGLSL = `
vec3 kernGrade(vec3 linearRgb, float exposure, float saturation, float contrast) {
    vec3 rgb = max(linearRgb * exposure, vec3(0.0));
    float luma = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
    rgb = mix(vec3(luma), rgb, saturation);
    rgb = max((rgb - 0.18) * contrast + 0.18, vec3(0.0));
    vec3 shoulder = max(rgb - 0.76, vec3(0.0));
    return min(rgb, vec3(0.76)) + 0.24 * shoulder / (shoulder + 0.24);
}
`
