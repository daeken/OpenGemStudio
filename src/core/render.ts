import { clamp, hexToRgb, RAD, type Vec } from './math'
import { Tracer } from './optics'
import type { Material, Mesh, RenderOptions, View } from './types'

export interface Scene {
  mesh:Mesh
  view:View
  material:Material
  render:RenderOptions
}

/** Rectangular light cards projected on a sphere. The rim is softened by
 * 'edge', while the gradient across a panel imitates a studio diffuser. */
function card(u:number,v:number,w:number,halfW:number,halfH:number,edge:number){
  if(w<=0)return 0
  const x=u/w/halfW,y=v/w/halfH
  const m=Math.max(Math.abs(x),Math.abs(y))
  if(m>1+edge)return 0
  return (1+0.29*x-0.24*y)*clamp((1+edge-m)/(2*edge),0,1)
}

function studio(x:number,y:number,z:number,channel:number) {
  const rim=0.5+0.5*Math.sin(12*x+15*y+8*z)*Math.cos(9*x-6*y+7*z)
  const cool=channel===0?.78:channel===1?.94:1.04
  let value=cool*(.04+.35*rim*rim+.055*y)
  // Key, fill, rim and narrow accent panels. Keep a mix of luminous
  // and very dark regions so planar reflections remain distinguishable.
  value+=card(.8*x+.6*z,y-.37,.8*z-.6*x,.38,.57,.22)*3.4
  value+=card(.45*x-.893*z,y+.1,.893*x+.45*z,.195,.75,.11)*3.6*cool
  value+=card(.25*x+.968*y,z-.04,.968*x-.25*y,.4,.18,.12)*1.5
  value+=card(x+.14,.36*y+.933*z,.933*y-.36*z,.62,.21,.17)*1.7*cool
  value+=card(x+.4,.47*y-.88*z,-.88*y-.47*z,.59,.34,.16)*1.4
  value+=card(.3*x-.954*z,y-.24,-.954*x-.3*z,.33,.65,.12)*2.2
  value+=card(.8*x-.6*y+.18,.6*x+.8*y-.04,-z,.59,.16,.075)*2.35
  value+=card(.74*x-.67*y-.6,.67*x+.74*y+.08,-z,.065,1.1,.33)*2.7*cool
  value+=card(.8*x+.6*y+.22,-.6*x+.8*y+.1,z,.16,.42,.12)*1.3
  value+=card(.9*x+.43*y-.24,-.43*x+.9*y-.3,z,.36,.045,.08)*3.9
  if(z<0)value+=cool*.25*(1+x)*Math.max(0,-z)
  // Slender strips and ceiling baffles.
  const slats=Math.max(0,Math.cos((.33*x+.9*y-.44*z)*38))
  value+=slats**4*(.21+.26*Math.sin(5*x))*(.5+.5*z)
  value+=card(.92*x+.39*y+.08,-.39*x+.92*y-.54,-z,.86,.055,.1)*4.4
  value+=card(.65*x+.76*y-.42,-.76*x+.65*y+.12,-z,.09,.38,.24)*2.8
  value+=card(.3*x+.954*z+.35,y-.12,-.954*x+.3*z,.08,.62,.09)*4.65
  value+=card(.8*x-.6*z+.44,y+.3,.6*x+.8*z,.04,1.2,.12)*3.8
  value+=card(x-.18,.53*y+.85*z-.26,.85*y-.53*z,.45,.17,.2)*1.9
  return Math.max(.055,value)
}

function daylight(x:number,y:number,z:number,c:number) {
  const sky=clamp((y+0.4)*1.3,0,1)
  const haze=Math.max(0,1-6*Math.abs(y+.15))
  const sun=Math.max(0,-.5*x+.7*y+.51*z)
  return (.13+.17*Math.abs(x)+sky*(c===0?.77:1.05)+haze*.8+Math.pow(sun,25)*5)
}

function randomRoom(x:number,y:number,z:number,c:number){
  if(z<0)return .08
  const patch=.5+.5*Math.cos(13*x-15*y+8*z)*Math.sin(8*x+11*y)
  return (.1+1.4*patch**2+7*Math.max(0,patch-.75))*(c===0?.94:1)
}

export class Renderer {
  readonly tracer:Tracer
  readonly scene:Scene
  readonly tint:Vec
  readonly head:Vec
  readonly window:Vec
  readonly headZ:number
  readonly analytic:boolean
  readonly environment:typeof studio

  constructor(scene:Scene){
    this.scene=scene
    this.tracer=new Tracer(scene.mesh,scene.view)
    this.tint=hexToRgb(scene.material.color)
    this.head=hexToRgb(scene.render.headColor)
    this.window=hexToRgb(scene.render.showWindow?scene.render.window:scene.render.background)
    this.headZ=Math.cos(scene.render.headAngle*RAD)
    const lighting=scene.render.lighting
    this.analytic=lighting==='Angle rings'||lighting==='Isometric'||lighting==='Cosine'
    this.environment=lighting==='Random'?randomRoom:lighting==='Daylight'?daylight:studio
  }

  // Account for finite-distance studio lights. Intersect a unit sphere
  // around the stone so near reflections vary even on a perfectly flat facet.
  sampleLight(x:number,y:number,z:number,dx:number,dy:number,dz:number,c:number) {
    if(this.scene.render.lighting!=='Studio')return this.environment(dx,dy,dz,c)
    const radius=1.24
    const b=x*dx+y*dy+z*dz
    const t=Math.sqrt(b*b+radius*radius-x*x-y*y-z*z)-b
    return studio((x+t*dx)/radius,(y+t*dy)/radius,(z+t*dz)/radius,c)
  }

  shade(c:number){
    const t=this.tracer, r=t.ray, h=t.hit
    const {material:m,render:o}=this.scene
    const tint=this.tint[c]
    if(this.analytic){
      if(r.end==='Limit')return 0
      if(r.end==='Diffuse'||t.faces[h.face].frosted)return .5
      if(t.leakage)return this.window[c]
      if(r.z>this.headZ)return this.head[c]
      if(o.lighting==='Isometric')return 1
      if(o.lighting==='Cosine')return r.z
      if(r.z>0.9659258)return c===0?1:0
      if(r.z>0.8660254)return c===0?0:1
      if(r.z>0.6427876)return c<2?1:0
      return c===1?0:1
    }
    if(t.faces[h.face].frosted) {
      const data=t.data,k=h.face*4
      return (.38+.53*clamp(-.44*data[k]+.68*data[k+1]+.62*data[k+2],0,1))*(.52+.48*tint)
    }
    if(t.leakage&&o.showWindow)return this.window[c]
    let light:number
    if(r.end==='Limit')light=.13
    else if(r.end==='Diffuse')light=.79
    else if(r.z>this.headZ)light=this.head[c]
    else if(t.leakage&&o.lighting!=='Studio')light=this.window[c]
    else light=this.sampleLight(r.px,r.py,r.pz,r.x,r.y,r.z,c)
    const reflected=this.sampleLight(h.x,h.y,h.z,h.rx,h.ry,h.rz,c)
    const f0=((m.ri-1)/(m.ri+1))**2
    const reflection=f0+(1-f0)*(1-h.cos)**5
    const absorption=Math.pow(Math.max(.003,tint),Math.min(8,r.distance*m.density))
    const clear=m.clarity*.01
    const transmitted=(light*absorption*clear+(1-clear)*tint*.78)*(1-r.loss)
    const specular=reflection*reflected*(.68+.32*tint)
    const brightness=transmitted+specular*1.48+(1-tint)*.012
    return 1-Math.exp(-brightness*1.28)
  }

  /** Paint rows of a centered, square, transparent RGBA tile. */
  render(width:number,y0=0,y1=width,draft=false,samples=1) {
    const pixels=new Uint8ClampedArray(width*(y1-y0)*4)
    const {material:m,render:o}=this.scene
    const dispersion=draft||this.analytic?0:m.dispersion
    const t=this.tracer
    const bounces=draft?Math.min(8,o.bounces):o.bounces
    const inv=1/width
    let k=0
    for(let y=y0;y<y1;y++){
      for(let x=0;x<width;x++){
        let red=0,green=0,blue=0,alpha=0
        for(let a=0;a<samples;a++)for(let b=0;b<samples;b++){
          if(!t.enter((x+(a+.5)/samples)*inv-.5,.5-(y+(b+.5)/samples)*inv))continue
          t.follow(Math.max(1.0001,m.ri-dispersion*.5),bounces)
          red+=this.shade(0)
          if(dispersion)t.follow(m.ri,bounces)
          green+=this.shade(1)
          if(dispersion)t.follow(m.ri+dispersion*.5,bounces)
          blue+=this.shade(2)
          alpha++
        }
        if(alpha){
          const scale=255/alpha
          pixels[k]=red*scale
          pixels[k+1]=green*scale
          pixels[k+2]=blue*scale
          pixels[k+3]=255*alpha/(samples*samples)
        }
        k+=4
      }
    }
    return pixels
  }
}
