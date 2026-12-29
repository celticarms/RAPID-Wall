import {COST, LENGTH, preview, available, point} from './line.js'

const icon = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M12 1v9m-4-4 4 4 4-4M2 21v-8h20v8M1 20h22M8 13v7m8-7v7"/></svg>'
function marker(ctx,g,p,color) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  function at(u,v) {
    const x = p.x+c*u+s*v, z = p.z-s*u+c*v
    const q = g.pr.worldToScreen({x,z,y:g.groundY(x,z)+.13})
    return [q.x,q.y]
  }
  const r=LENGTH/2-.06
  ctx.strokeStyle=color
  ctx.fillStyle=color+'52'
  ctx.lineWidth=1.8
  ctx.beginPath()
  ctx.moveTo(...at(-r,-.45))
  ctx.lineTo(...at(r,-.45))
  ctx.lineTo(...at(r,.45))
  ctx.lineTo(...at(-r,.45))
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  const [x,y] = at(0,0)
  if (p.reason) {
    ctx.beginPath()
    ctx.moveTo(x-4,y-4); ctx.lineTo(x+4,y+4)
    ctx.moveTo(x+4,y-4); ctx.lineTo(x-4,y+4)
    ctx.stroke()
  } else {
    ctx.fillStyle=color
    ctx.fillRect(x-2,y-2,4,4)
  }
}
function tag(ctx,x,y,head,text,accent) {
  ctx.textAlign='left'
  ctx.textBaseline='middle'
  ctx.font='bold 13px sans-serif'
  const w = Math.max(ctx.measureText(head).width,ctx.measureText(text).width)+30
  x = Math.max(6,Math.min(innerWidth-w-6,x+18))
  y = Math.max(6,Math.min(innerHeight-58,y<76 ? y+28 : y-66))
  ctx.fillStyle='rgba(11,22,30,.95)'
  ctx.fillRect(x,y,w,51)
  ctx.fillStyle=accent
  ctx.fillRect(x,y,3,51)
  ctx.fillText(head,x+13,y+16)
  ctx.font='12px sans-serif'
  ctx.fillStyle='#dfebe8'
  ctx.fillText(text,x+13,y+35)
}

// Insert one card after the orbital weapons. The planner replaces this
// section when its state changes, so always check the current grid.
export function planner(key,send,busy) {
  let card,aim
  const cas = () => globalThis.__sys?.get?.('cas')
  const stop = e => {e.stopImmediatePropagation(); e.preventDefault()}
  function cancel() {
    if (!aim) return
    aim.controller.abort()
    aim = null
  }
  // The planner rebuilds its weapon drawer when folded or switched to Air.
  // Keep the custom drag tool out of the game's fixed-target mission queue.
  function orbitalGrid() {
    const panel = cas()
    if (!panel?.P?.open || panel.weaponOpen===false || typeof panel.toggle!=='function') return null
    const section = panel.secs?.weapon
    if (section) {
      if (section.hidden || !section.querySelector('[data-c="fam:orb"].is-active')) return null
      return section.querySelector('.cas-weapons')
    }
    return document.querySelector('#casPanel [data-c="weapon:supply"]')?.parentElement
  }
  function arm(g) {
    if (!g.active || aim || !card || card.parentElement!==orbitalGrid()) return
    const why = busy() || available(g,key)
    if (why) return g.alert(why,'info',3)
    cas().toggle(g,false)
    g.fob.cancelPlacing?.()
    const canvas = g.pr.canvas
    const controller = new AbortController()
    aim = {g,site:g.site,controller,x:innerWidth/2,y:innerHeight/2}
    const listen = (type,fn) => window.addEventListener(type,fn,{capture:true,signal:controller.signal})
    const move = e => {
      aim.x=e.clientX
      aim.y=e.clientY
      const pos = g.pr.screenToGround(aim.x,aim.y)
      aim.b = point(pos) ? {x:pos.x,z:pos.z} : null
    }
    listen('keydown',e=>{
      if (e.key==='Escape') {stop(e); cancel()}
      else if (!e.repeat && !['Shift','Control','Alt','Meta','w','a','s','d','W','A','S','D'].includes(e.key)) cancel()
    })
    listen('blur',cancel)
    listen('pointercancel',cancel)
    listen('pointerdown',e=>{
      if (e.button===2) {stop(e); cancel(); return}
      if (e.button!==0) return
      if (e.target!==canvas || !g.active || g.site!==aim.site) {cancel(); return}
      stop(e)
      move(e)
      aim.id=e.pointerId
      aim.a=aim.b
    })
    listen('pointermove',e=>{
      if (aim.id!=null && aim.id!==e.pointerId) return
      if (aim.a) stop(e)
      if (e.target===canvas) move(e)
      else aim.b=null
    })
    listen('pointerup',e=>{
      if (e.button!==0 || e.pointerId!==aim.id) return
      stop(e)
      move(e)
      const {a,b,site}=aim
      cancel()
      if (e.target===canvas && a && b && g.active && g.site===site) send(a,b)
    })
  }
  function sync(g) {
    const grid = orbitalGrid()
    if (!grid) {
      card?.remove()
      card=null
      return
    }
    if (!card || card.parentElement!==grid) {
      card?.remove()
      card=document.createElement('button')
      card.type='button'
      card.className='cas-wcard'
      card.dataset.rapidwall='drop'
      card.innerHTML=icon+'<b>RAPID Wall</b>'
      card.addEventListener('click',e=>{stop(e);if (card?.parentElement===grid) arm(g)})
      grid.appendChild(card)
    }
    const reason = busy() || available(g,key)
    const label = reason || 'Drag up to 18 m of low cover · 3 ship supply per section'
    if (card.title!==label) {
      card.title=label
      card.setAttribute('data-tip',label)
      card.setAttribute('aria-disabled',String(!!reason))
      card.classList.toggle('is-locked',!!reason)
      card.style.color=reason?'':'#85e6d3'
      card.querySelector('b').textContent=reason?.startsWith('Reloading')?'Wall · '+reason.split('· ')[1]:'RAPID Wall'
    }
  }
  function hud(ctx,g,flight) {
    if (aim && (!g.active || aim.g!==g || aim.site!==g.site || cas()?.P?.open || g.fob?.placing)) cancel()
    sync(g)
    if (!aim && !flight) return
    ctx.save()
    try {
      if (flight) {
        for (const p of flight.pieces) if (!p.done) marker(ctx,g,p,'#ffb65c')
      } else {
        const {a,b,x,y}=aim
        const {pieces,cost}=preview(g,key,a||b,b)
        for (const p of pieces) marker(ctx,g,p,p.reason?'#ff736b':'#73ffdc')
        const why = pieces.find(p=>p.reason)?.reason
        const n = cost/COST
        const head = a ? 'RAPID WALL   /   '+n+' of '+pieces.length+'   ·   '+cost+' SUPPLY' : 'RAPID WALL   /   DRAG TO DROP'
        const hint = why ? why+' · Red sections skipped' : a ? 'Release to deploy · Right-click to cancel' : '3 supply per section · Esc to cancel'
        tag(ctx,x,y,head,hint,why?'#ff947d':'#73ffdc')
      }
    } finally {ctx.restore()}
  }
  return {hud,cancel,reset(){cancel();card?.remove();card=null}}
}
