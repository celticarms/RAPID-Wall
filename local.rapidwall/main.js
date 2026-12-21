import {COST, RELOAD, inspect, remember, preview, available} from './line.js'
import {FALL, OPEN, STAGGER, kit} from './descent.js'
import {planner} from './planner.js'

export default async function setup(api) {
  const id = api.id+':wall'
  const def = api.getTable('BUILDABLES')?.[id]
  if (def?.nav!==2 || !def.wall || def.cost!==COST || def.prop!==id) throw Error('Missing RAPID Wall definition')
  const {rod,warm} = await kit(api,id)
  const ready = api.registerCampaignField('readyAt',()=>0)
  let game,flight
  const ui = planner(ready,api.registerOrder('drop',launch),()=>flight?'Wall inbound':null)
  function reset() {
    ui.reset()
    for (const p of flight?.pieces || []) p.rod.remove()
    flight = game = null
  }
  function supported(g) {
    return g?.site && g.campaign?.ship && typeof g.fob?.build==='function' &&
      typeof (g.nav?.home||g.nav)?.live==='function' && typeof g.nav?.at==='function' &&
      typeof g.groundY==='function' && g.scene?.isScene && g.pr?.canvas &&
      typeof g.pr.screenToGround==='function' && typeof g.pr.worldToScreen==='function'
  }
  function launch(a,b) {
    const g = game
    if (flight || !g?.active || !supported(g)) return
    const why = available(g,ready)
    if (why) return g.alert(why,'info',3)
    const plan = preview(g,ready,a,b)
    const pieces = plan.pieces.filter(p=>!p.reason)
    if (!pieces.length) return g.alert('RAPID WALL · '+(plan.pieces[0]?.reason || 'No clear ground'),'info',3)
    warm()
    flight = {site:g.site,fob:g.fob,pieces,placed:new Set(),t:0,landed:0}
    for (const [index,p] of pieces.entries()) {
      p.rod=rod(g,p)
      p.delay=index*STAGGER
    }
    g.sound?.click?.()
    g.alert('RAPID WALL · '+pieces.length+' inbound','info',2)
  }
  function deploy(g,p) {
    const c=g.campaign
    // Revalidate even after impact. A soldier can still enter during unfolding.
    if (c.ship.supply<COST || inspect(g,p,flight.placed)) return
    // Private native build path in 27554675. Already complete, silent, explicit
    // variant. The FOB owns collision, cover, health, salvage and snapshots.
    warm()
    const built=g.fob.build(id,p.x,p.z,p.yaw,true,true,0)
    if (!built?.built) return
    c.ship.supply-=COST
    built.spent=COST
    remember(p,flight.placed)
    if (!flight.landed++) c[ready]=c.time+RELOAD
    g.fx?.sparks?.(p.x,.5,p.z,3)
  }
  function update(g,dt) {
    if (!flight) return
    if (g!==game || g.site!==flight.site || g.fob!==flight.fob || g.visit ||
        globalThis.__coop?.session?.active) return reset()
    flight.t+=dt
    for (const p of flight.pieces) {
      if (p.done) continue
      const time=flight.t-p.delay
      p.rod.pose(time)
      if (time>=FALL && !p.hit) {
        p.hit=true
        if (inspect(g,p,flight.placed)) {
          p.done=true
          p.rod.remove()
          continue
        }
        g.fx?.dust?.(p.x,p.z,1.9,7)
        g.sound?.boom?.(p,.23)
      }
      if (time>=FALL+OPEN) {
        p.done=true
        p.rod.remove()
        deploy(g,p)
      }
    }
    if (flight.pieces.every(p=>p.done)) {
      const {landed,pieces}=flight
      flight=null
      const count = landed===pieces.length ? String(landed) : landed+' of '+pieces.length
      g.alert('RAPID WALL · '+count+' deployed · '+landed*COST+' supply','info',3)
    }
  }
  api.registerSystem({
    name:'rapidwall', update, siteLoaded:reset, aboard:reset, campaignLoaded:reset,
    hud(ctx,g) {
      if (!supported(g)) return
      if (game && game!==g) reset()
      game=g
      ui.hud(ctx,g,flight)
    }
  })
}

