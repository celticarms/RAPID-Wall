import wall from './wall.js'

export const FALL = 1.45, OPEN = .74, STAGGER = .16
const bytes = raw => new DataView(Uint8Array.from(atob(raw), ch => ch.charCodeAt(0)).buffer)
const clamp = t => Math.max(0, Math.min(1,t))

// The flight rig and the forged static prop share Blender's triangles.
// Position in tenths of a millimetre, signed normals and one paint index.
function unpack(T) {
  const colors = Object.values(wall.palette).map(hex => new T.C(hex))
  const groups = colors.map(() => ({pos:[], norm:[], uv:[]}))
  const parts = {}
  for (const [name,[vertices,indices]] of Object.entries(wall.parts)) {
    const v = bytes(vertices), ix = bytes(indices)
    const geo = new T.e(), pos = [], norm = [], tint = [], faces = []
    for (let i=0; i<v.byteLength; i+=10) {
      for (let j=0; j<3; j++) {
        pos.push(v.getInt16(i+2*j,true)/10000)
        norm.push(v.getInt8(i+6+j)/127)
      }
      const c = colors[v.getUint8(i+9)]
      tint.push(c.r,c.g,c.b)
    }
    for (let i=0; i<ix.byteLength; i+=2) {
      const k = ix.getUint16(i,true)
      const group = groups[v.getUint8(k*10+9)]
      faces.push(k)
      const j = k*3
      group.pos.push(pos[j],pos[j+1],pos[j+2])
      group.norm.push(norm[j],norm[j+1],norm[j+2])
      group.uv.push(pos[j]+pos[j+2]*.31,pos[j+1]+pos[j+2]*.67)
    }
    geo.setAttribute('position',new T.F(pos,3))
    geo.setAttribute('normal',new T.F(norm,3))
    geo.setAttribute('color',new T.F(tint,3))
    geo.setIndex(faces)
    geo.name = 'RAPID Wall / '+name
    parts[name] = geo
  }
  return {parts,groups}
}

// The desktop game preloads both modules before running mods. Use its own
// asset URLs so a changed build hash doesn't leave the wall without a model.
function gameModule(name) {
  const base = new URL('./assets/',document.baseURI).href
  for (const link of document.getElementsByTagName('link')) {
    if (link.rel!=='modulepreload' || !link.href.startsWith(base)) continue
    const file = link.href.slice(base.length)
    if (file.startsWith(name+'-') && /^[\w-]+\.js$/.test(file)) return import(link.href)
  }
  throw Error('Missing Dropnauts '+name+' module')
}

export async function kit(api, id) {
  const [T,boot] = await Promise.all([gameModule('three'),gameModule('boot')])
  // The private forge module has a stable named member. Its short export
  // alias and the BUILDABLES module's alias change across Steam patches.
  const forge = Object.values(boot).find(v=>typeof v?.buildProp==='function' && v.Prop)
  if (!forge) throw Error('Unsupported Dropnauts prop builder')
  if (!new T.J().isGroup || !new T.e().isBufferGeometry) throw Error('Unsupported renderer')
  const {parts,groups} = unpack(T)
  api.registerRecipe(id, {build(P) {
    Object.entries(wall.palette).forEach(([name,hex],i) => {
      const {pos,norm,uv} = groups[i], geo = new T.e()
      geo.setAttribute('position',new T.F(pos,3))
      geo.setAttribute('normal',new T.F(norm,3))
      geo.setAttribute('uv',new T.F(uv,2))
      const tile = P.tile(name, painter => painter.fill(hex), {mat:'painted'})
      P.add(tile,geo,{uvWhole:true})
    })
  }})
  // A script recipe cannot be sent to the game's background prop worker.
  // Build once on the main thread and recheck after cache evictions.
  function warm() {
    const model = forge.buildProp(id)
    if (model?.geometry?.attributes?.position?.count !== 3600)
      throw Error('RAPID Wall mesh did not load')
  }
  warm()
  const paint = new T.t({vertexColors:true})
  const hot = new T.w({color:0xffefac}), glow = new T.w({color:0xff8d26,transparent:true,opacity:.54,depthWrite:false})
  const core = new T.B(.16,1.42,.16), plume = new T.B(.23,4.82,.23)
  function rod(g,p) {
    const root = new T.J(), joints = {}
    root.name = 'local.rapidwall:stake'
    root.rotation.y = p.yaw
    const y = g.groundY(p.x,p.z)
    root.position.set(p.x,y,p.z)
    for (const [part,geo] of Object.entries(parts)) {
      const mesh = joints[part] = new T.v(geo,paint)
      mesh.castShadow = mesh.receiveShadow = true
      root.add(mesh)
    }
    const flame = new T.v(core,hot), trail = new T.v(plume,glow)
    flame.position.y = 2.95
    trail.position.y = 4.65
    root.add(flame,trail)
    g.scene.add(root)
    function pose(t) {
      root.visible = t >= 0
      const f = clamp(t/FALL), u = clamp((t-FALL)/OPEN)
      const seat = clamp(u*3)
      root.position.y = y + 44*(1-f*f) - .09*Math.sin(Math.PI*seat)
      trail.visible = flame.visible = t < FALL
      joints.piston.position.y = 1.052*(1-seat)
      const fold = clamp((u-.12)/.88)
      const angle = 1.305*(1-fold*fold*(3-2*fold))
      // Rotate the inner leaf about the spine. Its far hinge carries
      // the counter-rotating outer leaf, with the far end on the line.
      for (const side of [-1,1]) {
        const a = side*angle, k = side===1?'R':'L'
        const first = joints[k+'1'], last = joints[k+'2']
        first.rotation.y = a
        first.position.set(side*.2*(1-Math.cos(a)),0,side*.2*Math.sin(a))
        last.rotation.y = -a
        last.position.set(first.position.x,0,-side*1.48*Math.sin(a))
      }
    }
    pose(-1)
    return {pose,remove:()=>root.removeFromParent()}
  }
  return {rod,warm}
}
