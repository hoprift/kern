import type { RoundRules } from './round.ts'

export function trialCourse(scene: 'character' | 'racing') {
    const car = scene === 'racing'
    const gates = car
        ? [
              [60, 12],
              [58, 34],
              [62, 56],
              [60, 80],
          ]
        : [
              [0, -1],
              [-0.2, -7],
              [0.2, -15],
              [0, -26],
          ]
    const width = car ? 4.4 : 1.65
    const height = car ? 4.5 : 3.4
    const rules: RoundRules = {
        countdownTicks: 120,
        limitTicks: 1800,
        spawns: car
            ? [{ feet: [60, 0, 0] }, { feet: [57, 0, 0] }]
            : [
                  { feet: [0, 0, 4], yaw: Math.PI },
                  { feet: [-2, 0, 4], yaw: Math.PI },
              ],
        goals: gates.map(([x, z]) => ({
            center: [x, height / 2, z],
            half: [width, height / 2 + 0.1, 0.75],
            points: 100,
        })),
        forbidden: car
            ? [{ center: [60, 1, -9], half: [12, 3, 1] }]
            : [{ center: [0, 1, 7], half: [10, 3, 0.5] }],
    }
    return { gates, width, height, rules }
}

export const lineup = ['human', 'bot', 'bot', 'bot'] as const
export function multiplayerCourse(scene: 'character' | 'racing') {
    const car = scene === 'racing'
    const { rules, height } = trialCourse(scene)
    const width = car ? 7.5 : 3.7
    const lanes = car ? [60, 57, 63, 66] : [0, -1.2, 1.3, -2.5]
    rules.spawns = lanes.map((x) => ({ feet: [x, 0, car ? 0 : 4], yaw: car ? 0 : Math.PI }))
    const gates = rules.goals.map(({ center }) => [car ? 61.5 : -0.5, center[2]])
    for (const [i, goal] of rules.goals.entries()) {
        goal.half[0] = width
        goal.center[0] = gates[i][0]
    }
    return { rules, gates, width, height }
}
