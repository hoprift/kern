/** Slot inventory shared by standalone and generated games. Validate external
 * bags with validBag before editing. Craft transactions include tool wear. */
export type Bag = ({id:string, count:number, durability?:number} | null)[]
export interface BagRecipe {
  id:string
  cost:Record<string,number>
  tool?:string
  station?:string
}
export function createBagTools(
  catalog:Record<string,{stack:number, durability?:number}>,
  recipeList:readonly BagRecipe[]=[]
){
  const items=structuredClone(catalog)
  const recipes=structuredClone(recipeList)
  for(const item of Object.values(items)){
    if(!Number.isSafeInteger(item.stack) || item.stack<1 ||
      (item.durability!==undefined && (!Number.isSafeInteger(item.durability) || item.durability<1 || item.stack!==1)))
      throw Error('invalid_item')
  }
  const positive = (n: number) => Number.isSafeInteger(n) && n > 0
  const validIndex = (bag: Bag, i: number) => Number.isInteger(i) && i >= 0 && i < bag.length

  function validBag(value: unknown, size = 20): value is Bag {
    if (!Array.isArray(value) || value.length !== size) return false
    for (const slot of value) {
      if (slot === null) continue
      if (typeof slot?.id !== 'string' || !Object.hasOwn(items, slot.id)) return false
      const { stack, durability } = items[slot.id]!
      if (!positive(slot.count) || slot.count > stack) return false
      if (durability ? !positive(slot.durability) || slot.durability > durability : slot.durability !== undefined)
        return false
    }
    return true
  }

  function count(bag: Bag, id: string) {
    return bag.reduce((total, slot) => total + (slot?.id === id ? slot.count : 0), 0)
  }

  // Reserve space before committing so failed harvests never duplicate partial loot.
  function add(bag: Bag, id: string, n = 1) {
    if (!positive(n) || !Object.hasOwn(items, id)) return false
    const { stack, durability } = items[id]!
    const space = bag.reduce((total, s) => total + (!s ? stack : s.id === id ? stack - s.count : 0), 0)
    if (space < n) return false
    for (const slot of bag) {
      if (slot?.id !== id) continue
      const amount = Math.min(stack - slot.count, n)
      slot.count += amount
      n -= amount
      if (!n) return true
    }
    while (n > 0) {
      const amount = Math.min(stack, n)
      bag[bag.indexOf(null)] = durability ? { id, count: amount, durability } : { id, count: amount }
      n -= amount
    }
    return true
  }

  function remove(bag: Bag, id: string, n = 1) {
    if (!positive(n) || count(bag, id) < n) return false
    for (let i = 0; i < bag.length && n; i++) {
      const slot = bag[i]
      if (slot?.id !== id) continue
      const amount = Math.min(n, slot.count)
      n -= amount
      slot.count -= amount
      if (!slot.count) bag[i] = null
    }
    return true
  }

  function wear(bag: Bag, index: number, n = 1) {
    const slot = bag[index]
    if (!slot?.durability || !positive(n)) return false
    slot.durability -= n
    if (slot.durability <= 0) bag[index] = null
    return true
  }

  function transfer(bag: Bag, from: number, target: Bag, to: number, split = false) {
    if (!validIndex(bag, from) || !validIndex(target, to) || (bag === target && from === to)) return false
    const source = bag[from], dest = target[to]
    if (!source || (split && source.count < 2)) return false
    const stack = items[source.id]!.stack
    if (dest && (dest.id !== source.id || stack === 1)) {
      if (split) return false
      bag[from] = dest
      target[to] = source
      return true
    }
    const amount = Math.min(stack - (dest?.count ?? 0), split ? Math.floor(source.count / 2) : source.count)
    if (!amount) return false
    if (dest) dest.count += amount
    else target[to] = { ...source, count: amount }
    source.count -= amount
    if (!source.count) bag[from] = null
    return true
  }

  function move(bag: Bag, from: number, to: number, split = false) {
    return transfer(bag, from, bag, to, split)
  }

  // Preview and commit use the same transaction, including space freed by consumed items.
  function result(bag: Bag, id: string, stations: string[]) {
    const recipe = recipes.find(r => r.id === id)
    if (!recipe || (recipe.station && !stations.includes(recipe.station))) return
    const draft = bag.map(slot => slot && { ...slot })
    for (const [ingredient, amount] of Object.entries(recipe.cost)) {
      if (!remove(draft, ingredient, amount)) return
    }
    if (recipe.tool && !wear(draft, draft.findIndex(s => s?.id === recipe.tool))) return
    if (add(draft, id)) return draft
  }

  function canCraft(bag: Bag, id: string, stations: string[] = []) {
    return Boolean(result(bag, id, stations))
  }

  function craft(bag: Bag, id: string, stations: string[] = []) {
    const draft = result(bag, id, stations)
    if (!draft) return false
    bag.splice(0, bag.length, ...draft)
    return true
  }
  return Object.freeze({validBag,count,add,remove,wear,transfer,move,canCraft,craft})
}
