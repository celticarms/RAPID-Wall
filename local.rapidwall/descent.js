import wall from './wall.js'

export const FALL = 1.45, OPEN = .74, STAGGER = .16
const bytes = raw => new DataView(Uint8Array.from(atob(raw), ch => ch.charCodeAt(0)).buffer)
const clamp = t => Math.max(0, Math.min(1,t))

// The flight rig and the forged static prop share Blender's triangles.
// Position in tenths of a millimetre, signed normals and one paint index.
function unpack(T) {
  const colors = Object.values(wall.palette).map(hex => new T.Color(hex))
  const groups = colors.map(() => ({pos:[], norm:[], uv:[]}))
  const parts = {}
  for (const [name,[vertices,indices]] of Object.entries(wall.parts)) {
    const v = bytes(vertices), ix = bytes(indices)
    if (!v.byteLength || v.byteLength%10 || !ix.byteLength || ix.byteLength%6)
      throw Error('Invalid RAPID Wall part: '+name)
    const geo = new T.BufferGeometry(), pos = [], norm = [], tint = [], faces = []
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
      if (k*10>=v.byteLength) throw Error('Invalid RAPID Wall index: '+name)
      const group = groups[v.getUint8(k*10+9)]
      faces.push(k)
      const j = k*3
      group.pos.push(pos[j],pos[j+1],pos[j+2])
      group.norm.push(norm[j],norm[j+1],norm[j+2])
      group.uv.push(pos[j]+pos[j+2]*.31,pos[j+1]+pos[j+2]*.67)
    }
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(tint,3))
    geo.setIndex(faces)
    geo.name = 'RAPID Wall / '+name
    parts[name] = geo
  }
  // The source export has six articulated parts and 1,200 triangles.
  if (!['spine','piston','L1','L2','R1','R2'].every(name=>parts[name]) ||
      groups.reduce((sum,g)=>sum+g.pos.length,0)!==1200*3*3)
    throw Error('Incomplete RAPID Wall Blender model')
  return {parts,groups}
}

// Static mesh refiners can split or weld triangles after the recipe runs.
// Validate what the GPU will draw, including the referenced bounds in metres.
export function validWallMesh(geometry) {
  const attrs = geometry?.attributes
  const p = attrs?.position, index = geometry?.index
  if (p?.itemSize!==3 || !Number.isInteger(p.count) || p.count<3 ||
      attrs.normal?.itemSize!==3 || attrs.uv?.itemSize!==2) return false
  for (const attr of Object.values(attrs)) {
    if (attr?.count!==p.count) return false
  }
  const count = index ? index.count : p.count
  if (!Number.isInteger(count) || count<3 || count%3 || (index && index.itemSize!==1)) return false
  const low=[Infinity,Infinity,Infinity], high=[-Infinity,-Infinity,-Infinity]
  for (let i=0; i<count; i++) {
    const k=index ? index.getX(i) : i
    if (!Number.isInteger(k) || k<0 || k>=p.count) return false
    const xyz=[p.getX(k),p.getY(k),p.getZ(k)]
    for (let d=0; d<3; d++) {
      if (!Number.isFinite(xyz[d])) return false
      low[d]=Math.min(low[d],xyz[d])
      high[d]=Math.max(high[d],xyz[d])
    }
  }
  const expected=[-1.5,0,-.4105,1.5,1.2,.4105]
  return [...low,...high].every((v,i)=>Math.abs(v-expected[i])<.01)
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

// Resolve the game's own Three.js namespace. Short exports changed in
// Steam 27744807, but these public class names are also used by the game.
function renderer(bundle) {
  const T = Object.values(bundle).find(v=>v?.Group && v.Mesh && v.BufferGeometry)
  const needed = ['Color','BoxGeometry','Float32BufferAttribute','MeshLambertMaterial','MeshBasicMaterial']
  if (!T || !needed.every(name=>typeof T[name]==='function') || !T.Group.prototype?.add ||
      !T.Mesh.prototype?.updateMorphTargets || !T.BufferGeometry.prototype?.setAttribute)
    throw Error('Unsupported Dropnauts renderer')
  return T
}

export async function kit(api, id) {
  const [bundle,boot] = await Promise.all([gameModule('three'),gameModule('boot')])
  const T = renderer(bundle)
  // The private forge module has a stable named member. Its short export
  // alias and the BUILDABLES module's alias change across Steam patches.
  const forge = Object.values(boot).find(v=>typeof v?.buildProp==='function' && v.Prop)
  if (!forge) throw Error('Unsupported Dropnauts prop builder')
  const {parts,groups} = unpack(T)
  api.registerRecipe(id, {build(P) {
    Object.entries(wall.palette).forEach(([name,hex],i) => {
      const {pos,norm,uv} = groups[i], geo = new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
      geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
      const tile = P.tile(name, painter => painter.fill(hex), {mat:'painted'})
      P.add(tile,geo,{uvWhole:true})
    })
  }})
  // A script recipe cannot be sent to the game's background prop worker.
  // Build once on the main thread and recheck after cache evictions.
  const checked = new WeakMap()
  function warm() {
    const model = forge.buildProp(id), geo = model?.geometry
    if (!geo || model.placeholder) throw Error('RAPID Wall mesh did not load')
    const prev = checked.get(geo)
    if (prev && prev.position===geo.attributes.position && prev.index===geo.index) return
    if (!validWallMesh(geo)) throw Error('Invalid RAPID Wall geometry')
    checked.set(geo,{position:geo.attributes.position,index:geo.index})
  }
  warm()
  const paint = new T.MeshLambertMaterial({vertexColors:true})
  const hot = new T.MeshBasicMaterial({color:0xffefac}), glow = new T.MeshBasicMaterial({color:0xff8d26,transparent:true,opacity:.54,depthWrite:false})
  const core = new T.BoxGeometry(.16,1.42,.16), plume = new T.BoxGeometry(.23,4.82,.23)
  function rod(g,p) {
    const root = new T.Group(), joints = {}
    root.name = 'local.rapidwall:stake'
    root.rotation.y = p.yaw
    const y = g.groundY(p.x,p.z)
    root.position.set(p.x,y,p.z)
    for (const [part,geo] of Object.entries(parts)) {
      const mesh = joints[part] = new T.Mesh(geo,paint)
      mesh.castShadow = mesh.receiveShadow = true
      root.add(mesh)
    }
    const flame = new T.Mesh(core,hot), trail = new T.Mesh(plume,glow)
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
