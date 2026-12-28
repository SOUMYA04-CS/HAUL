import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('./dist/index.html',import.meta.url),'utf8')
const main=readFileSync(new URL('./dist/main.js',import.meta.url),'utf8')
const ids=new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]))
for(const id of ['locations','town','lane','flat','pace','inspect','test','tests','runs','stopMode','bendMode','history','stats','turn','radius','sideG','slide']){
 assert.ok(!ids.has(id),'Removed player control: '+id)
}
for(const id of ['destination','tour','camera','eicher','volvo','telemetryBtn','guideFailures','diagBar','diagOpenBtn','diagExitBtn']){
 assert.ok(ids.has(id),'Required game control: '+id)
}
for(const key of ['KeyT','KeyF','KeyB'])assert.ok(!new RegExp('\\b'+key+'\\s*:').test(main),'Removed shortcut: '+key)
assert.deepEqual([...main.matchAll(/\bsurface\('([^']+)'\)/g)].map(m=>m[1]),['town'])
for(const m of main.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.has(m[1]),'Main script refers to missing HTML element: '+m[1])
assert.ok(!html.includes('Inspect front bumper')&&!html.includes('Drive tests')&&!html.includes('White pad'))
console.log('Player UI: Burdwan only; legacy buttons and shortcuts removed; diagnostics and required DOM controls preserved')
