import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { runInNewContext } from 'node:vm'

async function client(remoteAccess) {
  const active=new Set()
  const slots={
    inject:(_,install)=>install(),
    register:({name})=>{
      assert.ok(!active.has(name))
      active.add(name)
      return ()=>active.delete(name)
    },
  }
  let dispose
  const ctx={remoteAccess,slots,effect:setup=>{dispose=setup()}}
  const loader={load:module=>module.factory(()=>({})).apply(ctx)}
  runInNewContext(await readFile(new URL('../client.js',import.meta.url),'utf8'),{window:{__ModuleLoader__:loader}})
  return {active,dispose}
}

test('legacy Web client gates the diary and sidebar on owner access without whenAccess',async()=>{
  let owner=false, notify
  const remoteAccess={source:()=>({getSnapshot:()=>owner,subscribe:fn=>{notify=fn;return ()=>{notify=null}}})}
  const {active,dispose}=await client(remoteAccess)
  assert.equal(active.size,0)
  owner=true;notify();notify()
  assert.deepEqual([...active],['main','sidebar.panellist'])
  owner=false;notify()
  assert.equal(active.size,0)
  owner=true;notify()
  dispose()
  assert.equal(active.size,0)
  assert.equal(notify,null)
})

test('newer clients use whenAccess and unsupported clients expose no entry',async()=>{
  let mount
  const {active}=await client({whenAccess:(action,fn)=>{assert.equal(action,'ruriko-dreaming/diary');mount=fn}})
  assert.equal(active.size,0)
  const effects=[...mount()]
  assert.equal(active.size,2)
  for (const off of effects) off()
  assert.equal(active.size,0)
  assert.equal((await client({})).active.size,0)
})
