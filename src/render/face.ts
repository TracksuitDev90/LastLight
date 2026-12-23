/** Faces are painted by a shader on a sheet draped over the head, so every expression can blend into every other. */
import * as THREE from 'three';
import { hex } from '../core/math';
import { U, GLSL_COMMON, GLSL_LIGHT } from './paint';

export interface FaceStyle {
  spacing: number; y: number; w: number; h: number;
  /** Resting lid height (1 wide open) and slant (+ grumpy, − worried). */ lid: number; tilt: number;
  pupil: number; eye: string; eye2: string; line: string;
  mouthY: number; mouthW: number; mouth: number; blush: string; blushAmt?: number;
  /** Superellipse exponent: 2 round, lower is almond. */ round?: number; brow?: number; noMouth?: boolean; fang?: number;
}

export interface Expression { open: number; tilt: number; arc: number; squint: number; curve: number; gape: number; blush: number; tear: number; pupil: number; brow: number }
export type Mood = 'neutral' | 'happy' | 'joy' | 'sleep' | 'angry' | 'sad' | 'shock' | 'love' | 'dizzy' | 'focus' | 'smug' | 'sleepy' | 'scared';

const E = (o: Partial<Expression>): Expression => ({ open: 1, tilt: 0, arc: 0, squint: 0, curve: 0, gape: 0, blush: 0, tear: 0, pupil: 1, brow: 0, ...o });
export const EXPRESSIONS: Record<Mood, Expression> = {
  neutral: E({}),
  happy: E({ open: 1.12, tilt: -0.2, squint: 0.35, curve: 0.9, blush: 0.6, brow: 0.3 }),
  joy: E({ open: 0, arc: 1, curve: 1, gape: 0.75, blush: 1, brow: 0.5 }),
  sleep: E({ open: 0, arc: -0.7, curve: 0.2, blush: 0.35 }),
  sleepy: E({ open: 0.45, tilt: -0.1, curve: 0.1 }),
  angry: E({ open: 0.85, tilt: 0.65, curve: -0.8, brow: -0.6, gape: 0.25, pupil: 0.7 }),
  sad: E({ open: 0.8, tilt: -0.6, curve: -0.9, tear: 0.6, brow: 0.6, pupil: 1.15 }),
  shock: E({ open: 1.35, gape: 0.8, brow: 1, pupil: 0.6 }),
  scared: E({ open: 1.25, tilt: -0.5, curve: -0.6, brow: 0.9, pupil: 0.55, gape: 0.15 }),
  love: E({ open: 0, arc: 1, curve: 1, blush: 1.2, brow: 0.4 }),
  dizzy: E({ open: 0.3, tilt: -0.3, curve: -0.4, gape: 0.35, brow: 0.4 }),
  focus: E({ open: 0.75, tilt: 0.3, curve: 0, brow: -0.3 }),
  smug: E({ open: 0.55, tilt: 0.2, curve: 0.8, brow: 0.2 }),
};

export function faceMaterial(st: FaceStyle) {
  const c = (h: string) => new THREE.Vector3(...hex(h));
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: {
      ...U,
      uA: { value: new THREE.Vector4(st.spacing, st.y, st.w, st.h) },
      uB: { value: new THREE.Vector4(1, 0, 0, st.pupil) },
      uL: { value: new THREE.Vector4(0, 0, 0, 0) },
      uM: { value: new THREE.Vector4(st.mouthY, st.noMouth ? 0 : st.mouthW, 0, 0) },
      uX: { value: new THREE.Vector4(0, 0, st.brow ?? 0, 0) },
      uS: { value: new THREE.Vector3(st.round ?? 2, st.fang ?? 0, 0) },
      uEye: { value: c(st.eye) }, uEye2: { value: c(st.eye2) }, uLine: { value: c(st.line) }, uBlushC: { value: c(st.blush) },
      uFade: { value: 1 }, uDissolve: { value: 0 }, uDim: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vP, vN;
      void main(){ vUv = uv; vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; vN = normalize(mat3(modelMatrix)*normal); gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform vec4 uA,uB,uL,uM,uX; uniform vec3 uS,uEye,uEye2,uLine,uBlushC; uniform float uFade,uDissolve,uDim;
      varying vec2 vUv; varying vec3 vP, vN;
      ${GLSL_LIGHT}
      float cap(vec2 p, vec2 a, vec2 b){ vec2 d=b-a; float t=clamp(dot(p-a,d)/dot(d,d),0.,1.); return length(p-a-d*t); }
      void over(inout vec4 o, vec3 c, float a){ a=clamp(a,0.,1.); o.rgb = mix(o.rgb*o.a, c, a)/max(o.a+a*(1.-o.a),1e-4); o.a = o.a+a*(1.-o.a); }
      void main(){
        if(uFade<1. && ign(gl_FragCoord.xy)>uFade) discard;
        vec2 p = vUv; float px = max(fwidth(p.x),fwidth(p.y))*.8; float lw = max(uA.z*.085, px*1.1);
        vec4 o = vec4(uLine,0.);
        float sx = p.x<0.?-1.:1.;
        vec2 q = vec2(p.x*sx-uA.x, p.y-uA.y);
        // Cheeks.
        float ch = length((q-vec2(uA.z*.75,-uA.w*1.35))/vec2(uA.z*.95,uA.w*.62));
        over(o,uBlushC,(1.-smoothstep(.3,1.,ch))*uX.x*.75);
        float w=uA.z,h=uA.w,open=uB.x;
        float closed = 1.-smoothstep(.06,.2,open);
        // Open eye.
        float e = pow(abs(q.x)/w,uS.x)+pow(abs(q.y)/h,uS.x);
        float ed = (pow(e,1./uS.x)-1.)*min(w,h);
        float lid = h*mix(-1.,1.12,open)+uB.z*q.x*1.25;
        float low = -h*1.05+uB.y*h*1.2-abs(q.x)*uB.y*.25;
        float d = max(ed, max(q.y-lid, low-q.y));
        float inE = (1.-smoothstep(-px,px,d))*(1.-closed);
        float shell = (1.-smoothstep(lw-px,lw+px,d))*(1.-closed);
        over(o,uLine,shell);
        vec3 ec = mix(uEye2,uEye,smoothstep(-h,h*.6,q.y));
        ec = mix(ec, uEye*.82+uLine*.18, smoothstep(lid-h*.55,lid,q.y)*.55);
        over(o,ec,inE);
        if(uB.w>.01){
          vec2 lk = uL.xy*vec2(w*.36,h*.3); lk.x*=sx;
          float r = min(w,h)*uB.w; vec2 pp=(q-lk)/vec2(1.,1.12);
          over(o,uLine,inE*(1.-smoothstep(r-px,r+px,length(pp))));
          over(o,vec3(1.),inE*(1.-smoothstep(r*.34-px,r*.34+px,length(pp-vec2(-r*.32*sx,r*.42)))));
        } else {
          over(o,vec3(1.),inE*.75*(1.-smoothstep(w*.12,w*.3,length(q-vec2(-w*.3*sx+uL.x*w*.25*sx,h*.3)))));
        }
        // Closed eye: a single brush stroke, up for joy, down for sleep.
        float cy = -uL.z*((q.x*q.x)/(w*w)-.45)*h*.95;
        float taper = 1.-.55*smoothstep(.35,1.,abs(q.x)/w);
        float cl = (1.-smoothstep(lw*1.35*taper-px,lw*1.35*taper+px,abs(q.y-cy)))*(1.-smoothstep(w*1.02,w*1.1,abs(q.x)));
        over(o,uLine,cl*closed);
        // Brow.
        if(uX.z>.01){
          float by = h*1.38+uX.w*h*.4;
          float b = cap(q,vec2(-w*.45,by-uB.z*w*.55),vec2(w*.4,by+uB.z*w*.4));
          over(o,uLine,(1.-smoothstep(lw*1.5-px,lw*1.5+px,b))*uX.z);
        }
        // Mouth.
        if(uM.y>.001){
          vec2 m = vec2(p.x-uL.x*uA.z*.12,p.y-uM.x); float mw=uM.y;
          float g = uM.w*mw*.95;
          float cv = uM.z*((m.x*m.x)/(mw*mw)-.35)*mw*.62;
          float ins = max(abs(m.x)-mw, max(m.y-cv-.25*g, cv-g*sqrt(max(0.,1.-(m.x*m.x)/(mw*mw)))-m.y));
          if(uM.w>.02){
            over(o,uLine,1.-smoothstep(lw*.8-px,lw*.8+px,ins));
            over(o,mix(uLine,vec3(.95,.32,.42),.78),(1.-smoothstep(-px,px,ins))*(1.-smoothstep(mw*.5,mw*.62,length(m-vec2(0.,cv-g*.95)))));
          }
          float ml = abs(m.y-cv);
          over(o,uLine,(1.-smoothstep(lw*.9-px,lw*.9+px,ml))*(1.-smoothstep(mw-px,mw+px*2.,abs(m.x))));
          if(uS.y>.01){ vec2 f=vec2(abs(m.x)-mw*.62,m.y-cv); float ff=max(f.y,abs(f.x)*2.2-f.y-mw*uS.y); over(o,vec3(1.,.97,.9),1.-smoothstep(-px,px,max(ff,-f.y-mw*uS.y))); }
        }
        // Tear.
        if(uX.y>.01){
          float tt=fract(uTime*.45+sx*.2); vec2 t=q-vec2(w*.35,-h*(.9+tt*1.6)); t.y*= t.y>0.?.6:1.;
          over(o,vec3(.75,.93,1.),(1.-smoothstep(w*.16-px,w*.16+px,length(t)))*uX.y*(1.-tt));
        }
        if(o.a<.01) discard;
        vec3 lit = mix(o.rgb*mix(vec3(1.),uShade*1.35,uNight*.35*(1.-inE)), o.rgb*.55, uDim);
        gl_FragColor = vec4(mistMix(lit,vP),o.a*(1.-uDissolve*.8));
      }`,
  });
}
