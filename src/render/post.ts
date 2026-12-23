/**
 * Draws the valley at whatever resolution the device can afford, then rebuilds it at the screen's own.
 * A Catmull-Rom upscale keeps edges tight and a limited sharpen (after AMD's RCAS) puts back the crispness
 * that plain stretching loses. This is why a slower phone gets less grass before it gets a softer picture.
 */
import * as THREE from 'three';

export class Post {
  private rt: THREE.WebGLRenderTarget | null = null; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private m: THREE.ShaderMaterial; w = 1; h = 1; samples = 4;
  constructor() {
    this.m = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { uT: { value: null }, uS: { value: new THREE.Vector4(1, 1, 1, 1) }, uK: { value: 0.85 }, uUp: { value: 1 } },
      vertexShader: 'varying vec2 q; void main(){ q=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }',
      fragmentShader: /* glsl */ `
        varying vec2 q; uniform sampler2D uT; uniform vec4 uS; uniform float uK, uUp;
        vec3 T(vec2 u){ return texture2D(uT,u).rgb; }
        // Nine texels gathered in five taps.
        vec3 catmull(vec2 uv){
          vec2 p=uv*uS.xy, c=floor(p-.5)+.5, f=p-c;
          vec2 w0=f*(-.5+f*(1.-.5*f)), w1=1.+f*f*(-2.5+1.5*f), w2=f*(.5+f*(2.-1.5*f)), w3=f*f*(-.5+.5*f);
          vec2 w12=w1+w2, a=(c-1.)*uS.zw, b=(c+w2/w12)*uS.zw, d=(c+2.)*uS.zw;
          vec4 r=vec4(T(vec2(b.x,a.y))*w12.x*w0.y, w12.x*w0.y)+vec4(T(vec2(a.x,b.y))*w0.x*w12.y, w0.x*w12.y)+vec4(T(b)*w12.x*w12.y, w12.x*w12.y)+vec4(T(vec2(d.x,b.y))*w3.x*w12.y, w3.x*w12.y)+vec4(T(vec2(b.x,d.y))*w12.x*w3.y, w12.x*w3.y);
          return r.rgb/r.a;
        }
        void main(){
          vec2 e=uS.zw; vec3 n=T(q+vec2(0.,e.y)), s=T(q-vec2(0.,e.y)), r=T(q+vec2(e.x,0.)), l=T(q-vec2(e.x,0.));
          vec3 c = uUp>.5 ? catmull(q) : T(q);
          vec3 lo=min(min(n,s),min(r,l)), hi=max(max(n,s),max(r,l));
          vec3 hitLo=min(lo,c)/(4.*hi+1e-4), hitHi=(1.-max(hi,c))/(4.*lo-4.-1e-4);
          vec3 L=max(-hitLo,hitHi); float k=max(-.1875,min(max(L.r,max(L.g,L.b)),0.))*uK;
          vec3 col=(c+k*(n+s+r+l))/(1.+4.*k);
          gl_FragColor=vec4(clamp(col,0.,1.),1.);
        }`,
    });
    const t = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)), this.m); t.frustumCulled = false; this.scene.add(t);
  }
  size(w: number, h: number, samples: number) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h)); if (this.rt && this.w === w && this.h === h && this.samples === samples) return; this.rt?.dispose(); this.w = w; this.h = h; this.samples = samples;
    this.rt = new THREE.WebGLRenderTarget(w, h, { samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); this.m.uniforms.uT.value = this.rt.texture; this.m.uniforms.uS.value.set(w, h, 1 / w, 1 / h);
  }
  draw(r: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera) {
    const b = r.getDrawingBufferSize(new THREE.Vector2()), up = b.x / this.w; this.m.uniforms.uUp.value = up > 1.02 ? 1 : 0; this.m.uniforms.uK.value = up > 1.02 ? 0.62 : 0.4;
    r.setRenderTarget(this.rt); r.render(scene, cam); r.setRenderTarget(null); const s = r.shadowMap.enabled; r.shadowMap.enabled = false; r.render(this.scene, this.cam); r.shadowMap.enabled = s;
  }
}
