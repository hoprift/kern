import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'

export const bundle=join(readFileSync(new URL('../../../.engine/racing-current.txt',import.meta.url),'utf8'),'online45.mjs')
export const runtime=await import(pathToFileURL(bundle))
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runtime.main()
