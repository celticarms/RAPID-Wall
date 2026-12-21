export const LENGTH = 3, LIMIT = 6, COST = 3, RELOAD = 24
export const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.z)
const cell = x => Math.floor(x) + .5

export function line(a, b) {
  if (!point(a) || !point(b)) return []
  const dx = b.x - a.x, dz = b.z - a.z
  const distance = Math.hypot(dx, dz)
  if (!Number.isFinite(distance)) return []
  if (distance < .65) return [{x: cell(a.x), z: cell(a.z), yaw: 0}]
  const n = Math.min(LIMIT, Math.max(1, Math.round(distance / LENGTH)))
  // Use cell centres for near-axis lines so a thin row never straddles two lanes.
  const axis = Math.min(Math.abs(dx), Math.abs(dz)) < distance * .05
  const ux = axis ? (Math.abs(dx) > Math.abs(dz) ? Math.sign(dx) : 0) : dx / distance
  const uz = axis ? (Math.abs(dz) > Math.abs(dx) ? Math.sign(dz) : 0) : dz / distance
  const yaw = Math.atan2(-uz, ux)
  const start = (Math.min(distance, LIMIT * LENGTH) - (n - 1) * LENGTH) / 2
  return Array.from({length:n}, (_, i) => {
    const x = a.x + ux * (start + i * LENGTH), z = a.z + uz * (start + i * LENGTH)
    return {x:axis ? cell(x) : x, z:axis ? cell(z) : z, yaw}
  })
}

// Match NavGrid.markRect's 1.05 m minimum depth and four corner samples
// for diagonal walls in 27554675. No changes to the map during preview.
function footprint({x,z,yaw}) {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const inside = (u,v) => Math.abs(u*c-v*s) <= LENGTH/2 && Math.abs(u*s+v*c) <= .525
  const diag = Math.abs(Math.sin(2*yaw)) > .1
  const cells = []
  for (let i = cell(x)-2; i <= cell(x)+2; i++) {
    for (let j = cell(z)-2; j <= cell(z)+2; j++) {
      const u = i-x, v = j-z
      if (inside(u,v) || (diag && (inside(u-.3,v-.3) || inside(u-.3,v+.3) ||
          inside(u+.3,v-.3) || inside(u+.3,v+.3)))) cells.push([i,j])
    }
  }
  return cells
}

function touches(p, q, r) {
  const c = Math.cos(p.yaw), s = Math.sin(p.yaw)
  const dx = q.x-p.x, dz = q.z-p.z
  return Math.abs(dx*c-dz*s) < LENGTH/2+r && Math.abs(dx*s+dz*c) < .53+r
}

export function inspect(g, p, placed) {
  const {x,z} = p, nav = g.nav, home = nav.home || nav
  if (!home.live(x,z,3)) return 'Map edge'
  for (const pad of [g.L?.pad, g.L?.yardPad]) {
    if (pad && touches(p,pad,pad.r || 8)) return 'Landing zone'
  }
  const cells = footprint(p)
  let low = Infinity, high = -Infinity
  for (const [i,j] of cells) {
    if (nav.layerAt?.('water',i,j) || nav.layerAt?.('lava',i,j)) return 'Unsafe ground'
    const flag = nav.at(i,j)
    // Two consecutive leaves can share an end cell when tilted.
    if (flag !== 0 && !(flag === 2 && placed?.has(i+','+j))) return 'Obstruction'
    const y = g.groundY(i,j)
    low = Math.min(low,y)
    high = Math.max(high,y)
  }
  if (!(high-low <= .62)) return 'Steep ground'
  for (const group of [g.units, g.vehicles, g.squad, g.enemies]) {
    for (const u of group || []) {
      if (!point(u?.pos) || u.dead || u.removed || u.extracted || u.inbound || u.away ||
          u.inCraft || u.mounted || u.isAir || u.isDrone || u.indoors || u.structure) continue
      if (touches(p,u.pos,u.isVehicle ? 2.4 : .45)) return 'Occupied'
    }
  }
  for (const b of g.fob.structures) {
    if (b.removed || b.def?.nav !== 0) continue
    if (touches(p,b,Math.hypot(...(b.def.size || [1,1]))/2)) return 'Structure'
  }
  return null
}

export function remember(p, placed) {
  for (const [i,j] of footprint(p)) placed.add(i+','+j)
}

export function available(g, key) {
  if (!g?.site || g.visit || globalThis.__coop?.session?.active) return 'Single-player only'
  if (g.site.type === 'cave' || g.site.orbitSite?.kind === 'asteroid' ||
      (!g.ddColony?.live && (g.site.protected || g.site.type === 'dodecaColony' ||
       g.site.orbitSite?.kind === 'dodeca'))) return 'No orbital support here'
  const c = g.campaign, ship = c?.ship
  if (!ship || ship.landed || ship.state !== 'orbit' || ship.planet !== g.planet?.id) return 'Ship out of range'
  if (c.encounter && c.encounter.phase !== 'over') return 'Battle stations'
  if (ship.lowOrbit && ship.lowOrbit.phase !== 'hold') return 'Changing orbit'
  const left = (c[key] || 0) - c.time
  if (left > 0) return 'Reloading · ' + Math.ceil(left) + ' s'
  if (!(ship.supply >= COST)) return 'Need ' + COST + ' ship supply'
  return null
}

// Red sections stay on the map as gaps. The first affordable clear sections
// along the drag get priority, so reversing a line changes its funded end.
export function preview(g, key, a, b) {
  const why = available(g, key)
  let cost = 0
  const pieces = line(a,b)
  for (const p of pieces) {
    p.reason = why || inspect(g,p) || (cost + COST > g.campaign.ship.supply ? 'Supply limit' : null)
    if (!p.reason) cost += COST
  }
  return {pieces, cost}
}
