/**
 * The look of Last Light. One lighting model shared by every surface:
 *  - brush-broken light edge, so shading looks dabbed on rather than computed
 *  - shadows are a violet version of the colour underneath, never grey
 *  - a cool rim, drifting cloud shade, and up to 12 soft lamps that take over after dark
 * All maths is in display space: hex colours in the code are the colours on screen.
 */
import * as THREE from 'three';
import { Rng } from '../core/math';

THREE.ColorManagement.enabled = false;

export const LAMPS = 12, FOCI = 12;
const V = THREE.Vector3;

/** Uniforms shared by reference across all materials. */
export const U = {
  uTime: { value: 0 },
  uSun: { value: new V(0.5, 0.8, 0.3) },
  uSunCol: { value: new V(1.08, 1.02, 0.94) },
  uShade: { value: new V(0.52, 0.46, 0.82) },
  uRim: { value: new V(0.6, 0.8, 1) },
  uMistCol: { value: new V(0.7, 0.85, 1) },
  uMist: { value: new THREE.Vector4(50, 68, -3, 1) },
  uGlow: { value: 0.4 },
  uNight: { value: 0 },
  uWet: { value: 0 },
  uClear: { value: 0.2 },
  uPx: { value: 0.03 },
  uWind: { value: new THREE.Vector3(0.7, 0.4, 1) },
  uHeart: { value: new THREE.Vector4(0, 0, 15, 1) },
  uTex: { value: null as THREE.Texture | null },
  uLampP: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -99, 0, 1)) },
  uLampC: { value: Array.from({ length: LAMPS }, () => new V()) },
  uFocus: { value: Array.from({ length: FOCI }, () => new V(0, 0, -9999)) },
};

/** Tiling texture. R: overlapping brush dabs, G: soft clouds, B: fine grain, A: streaks. */
export function makeBrushTexture(size = 512) {
  const rng = new Rng(77), cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const x = cv.getContext('2d', { willReadFrequently: true })!;
  const channel = (draw: () => void) => { x.globalAlpha = 1; x.fillStyle = '#808080'; x.fillRect(0, 0, size, size); draw(); return x.getImageData(0, 0, size, size).data; };
  const wrap = (cx: number, cy: number, r: number, f: () => void) => {
    for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
      if (cx + ox < -r || cx + ox > size + r || cy + oy < -r || cy + oy > size + r) continue;
      x.save(); x.translate(cx + ox, cy + oy); f(); x.restore();
    }
  };
  const dabs = channel(() => {
    for (let i = 0; i < 1500; i++) {
      const w = rng.range(9, 34), h = w * rng.range(0.32, 0.6), g = Math.floor(rng.range(50, 215)), a = rng.range(-0.5, 0.5);
      wrap(rng.range(0, size), rng.range(0, size), w, () => {
        x.rotate(a); x.globalAlpha = 0.75; x.fillStyle = `rgb(${g},${g},${g})`;
        x.beginPath(); x.ellipse(0, 0, w, h, 0, 0, Math.PI * 2); x.fill();
        // Dry bristle edge.
        x.globalAlpha = 0.18; x.lineWidth = 1.5; x.strokeStyle = g > 130 ? '#fff' : '#000';
        for (let k = -2; k <= 2; k++) { x.beginPath(); x.moveTo(-w * 0.8, (k * h) / 3); x.lineTo(w * 0.8, (k * h) / 3 + rng.range(-2, 2)); x.stroke(); }
      });
    }
  });
  const clouds = channel(() => {
    for (let i = 0; i < 260; i++) {
      const r = rng.range(26, 100), g = rng.chance(0.5) ? 255 : 0;
      wrap(rng.range(0, size), rng.range(0, size), r, () => {
        const gr = x.createRadialGradient(0, 0, 0, 0, 0, r); gr.addColorStop(0, `rgba(${g},${g},${g},.34)`); gr.addColorStop(1, `rgba(${g},${g},${g},0)`);
        x.fillStyle = gr; x.fillRect(-r, -r, r * 2, r * 2);
      });
    }
  });
  const streaks = channel(() => {
    for (let i = 0; i < 700; i++) {
      const w = rng.range(30, 120), g = Math.floor(rng.range(60, 230));
      wrap(rng.range(0, size), rng.range(0, size), w, () => { x.globalAlpha = 0.5; x.strokeStyle = `rgb(${g},${g},${g})`; x.lineCap = 'round'; x.lineWidth = rng.range(1.5, 6); x.beginPath(); x.moveTo(-w / 2, 0); x.quadraticCurveTo(0, rng.range(-9, 9), w / 2, rng.range(-3, 3)); x.stroke(); });
    }
  });
  const out = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) { out[i * 4] = dabs[i * 4]; out[i * 4 + 1] = clouds[i * 4]; out[i * 4 + 2] = Math.floor(rng.range(0, 255)); out[i * 4 + 3] = streaks[i * 4]; }
  const t = new THREE.DataTexture(out, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  U.uTex.value = t;
  return t;
}

/** 2×2 atlas of leaf-cluster silhouettes (alpha) with brushy light variation (rgb). */
export function makeLeafAtlas(size = 512) {
  const rng = new Rng(5), cv = document.createElement('canvas'); cv.width = cv.height = size;
  const x = cv.getContext('2d')!, h = size / 2;
  for (let q = 0; q < 4; q++) {
    const cx = (q % 2) * h + h / 2, cy = Math.floor(q / 2) * h + h / 2;
    const n = [34, 40, 30, 44][q];
    for (let i = 0; i < n; i++) {
      const a = rng.range(0, 6.283), d = h * 0.35 * Math.sqrt(rng.next()), g = Math.floor(rng.range(176, 255));
      const L = h * [0.115, 0.1, 0.13, 0.095][q] * rng.range(0.8, 1.2), W = L * [1.25, 1.35, 1.05, 1.5][q];
      x.save(); x.translate(cx + Math.cos(a) * d, cy + Math.sin(a) * d); x.rotate(a + rng.range(-0.7, 0.7));
      x.fillStyle = `rgb(${g},${g},${g})`; x.beginPath(); x.moveTo(-L, 0); x.quadraticCurveTo(0, -W, L, 0); x.quadraticCurveTo(0, W, -L, 0); x.fill();
      x.restore();
    }
  }
  const t = new THREE.CanvasTexture(cv); t.anisotropy = 4; t.colorSpace = THREE.NoColorSpace;
  return t;
}

export const GLSL_COMMON = /* glsl */ `
uniform float uTime, uGlow, uNight, uWet, uClear, uPx;
uniform vec3 uSun, uSunCol, uShade, uRim, uMistCol, uWind;
uniform vec4 uMist, uHeart;
uniform sampler2D uTex;
uniform vec4 uLampP[${LAMPS}];
uniform vec3 uLampC[${LAMPS}];
uniform vec3 uFocus[${FOCI}];
`;

export const GLSL_LIGHT = /* glsl */ `
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 lampSum(vec3 P, vec3 N){
  vec3 s = vec3(0.);
  for(int i=0;i<${LAMPS};i++){
    vec4 L = uLampP[i];
    vec3 d = L.xyz-P; float q = dot(d,d)/(L.w*L.w);
    if(q<1.){ float f=(1.-q); f*=f; s += uLampC[i]*f*(.55+.45*dot(N,normalize(d))); }
  }
  return s;
}
vec3 mistMix(vec3 col, vec3 P){
  float r = length(P.xz);
  float m = smoothstep(uMist.x,uMist.y,r)*uMist.w;
  m = max(m, smoothstep(uMist.z, uMist.z-9., P.y));
  return mix(col,uMistCol,clamp(m,0.,1.));
}
vec3 paintLight(vec3 base, vec3 N, vec3 P, vec3 Vw, float shadow, float glow){
  vec3 dab = texture2D(uTex, P.xz*.21+vec2(P.y*.17,P.y*.31)).rgb;
  float cloud = texture2D(uTex, P.xz*.009+uTime*vec2(.0030,.0014)).g;
  shadow *= mix(1., smoothstep(.36,.50,cloud+uClear), .8);
  float brush = dab.r-.5;
  float ndl = dot(N,uSun);
  float lit = smoothstep(-.10,.26,ndl+brush*.30)*shadow;
  // Violet shade; bounces a little sky from above and ground warmth from below.
  float lum = dot(base,vec3(.3,.55,.15));
  vec3 shade = mix(vec3(lum),base,1.18)*uShade*(1.+.16*N.y);
  vec3 col = mix(shade, base*uSunCol, lit);
  col += base*uSunCol*.10*smoothstep(.70,.98,ndl+brush*.24)*shadow;
  float fres = 1.-max(dot(N,Vw),0.);
  col += uRim*fres*fres*fres*(.25+.75*max(N.y,0.))*(.30+.5*base);
  // The Heartlight keeps its circle a little warmer and brighter at night.
  float hr = length(P.xz-uHeart.xy);
  float inside = 1.-smoothstep(uHeart.z*.55,uHeart.z*1.12,hr+brush*1.6);
  col *= mix(1., mix(.80,1.24,inside), uNight*uHeart.w);
  col += base*lampSum(P,N);
  col = mix(col, base*1.18+.07, clamp(glow*uGlow,0.,1.));
  col += base*max(glow*uGlow-1.,0.)*.22;
  // Rain darkens, then the top faces pick up a sheen.
  col = mix(col, col*.80+uRim*.16*smoothstep(.75,1.,N.y)*(.4+dab.r), uWet*.75);
  // Soft shoulder: brights keep their hue instead of clipping to white.
  vec3 hiC = max(col-.74,0.); col = min(col,vec3(.74))+.26*(1.-exp(-hiC/.30));
  return mistMix(col,P);
}
`;

export interface PaintOpts {
  /** Bends with the wind using the `aux` attribute (x = amount, y = phase). */ sway?: boolean;
  /** Leaf cards: alpha-tested against the atlas where uv ≥ 0. */ leaf?: THREE.Texture;
  /** Dithers away when it stands between the camera and a creature. */ see?: boolean;
  double?: boolean;
  /** Per-object uniforms: uTint(rgb, amount), uFlash, uDissolve, uFade. */ actor?: boolean;
  /** Extra GLSL run on `base` before lighting. Has P, N, dabs. */ surface?: string;
  /** Extra declarations for `surface`. */ decl?: string;
  uniforms?: Record<string, THREE.IUniform>;
  transparent?: boolean;
  /** Drawn through an InstancedMesh with an `iTint` attribute (rgb, amount). */ inst?: boolean;
}

export function paint(o: PaintOpts = {}) {
  const defines: Record<string, string> = {};
  if (o.sway) defines.SWAY = '';
  if (o.leaf) defines.LEAF = '';
  if (o.see) defines.SEE = '';
  if (o.actor) defines.ACTOR = '';
  // three only defines USE_INSTANCING for the vertex stage.
  if (o.inst) defines.INST = '';
  const m = new THREE.ShaderMaterial({
    lights: true, vertexColors: true, defines, side: o.double ? THREE.DoubleSide : THREE.FrontSide, transparent: !!o.transparent,
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), ...U,
      ...(o.leaf ? { uLeaf: { value: o.leaf } } : {}),
      ...(o.actor ? { uTint: { value: new THREE.Vector4(1, 1, 1, 0) }, uFlash: { value: 0 }, uDissolve: { value: 0 }, uFade: { value: 1 }, uOwnGlow: { value: 1 }, uEdge: { value: new THREE.Vector4(0.8, 0.86, 1, 0.3) } } : {}),
      ...(o.uniforms ?? {}),
    },
    vertexShader: /* glsl */ `
      #include <common>
      ${GLSL_COMMON}
      varying vec3 vP, vN, vVw; varying float vGlowA;
      #ifdef LEAF
        varying vec2 vLeaf;
      #endif
      #ifndef USE_SKINNING
        attribute vec2 aux;
      #endif
      #ifdef USE_INSTANCING
        attribute vec4 iTint; varying vec4 vTint;
      #endif
      ${o.uniforms?.__vdecl?.value ?? ''}
      #include <skinning_pars_vertex>
      #include <shadowmap_pars_vertex>
      varying vec4 vCol;
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #ifdef SWAY
          vec3 org = vec3(0.);
          #ifdef USE_INSTANCING
            org = instanceMatrix[3].xyz;
          #endif
          float gust = sin(uTime*1.3+dot(org.xz,vec2(.21,.17))+aux.y)+.5*sin(uTime*2.9+org.x*.6+aux.y*3.+position.y);
          transformed.xz += uWind.xy*(gust*.5+.35)*uWind.z*aux.x;
          transformed.y -= abs(gust)*aux.x*.12*uWind.z;
        #endif
        #include <project_vertex>
        vec4 worldPosition = vec4(transformed,1.);
        #ifdef USE_INSTANCING
          worldPosition = instanceMatrix*worldPosition; vTint = iTint;
        #endif
        worldPosition = modelMatrix*worldPosition;
        #include <shadowmap_vertex>
        vP = worldPosition.xyz;
        vN = transformNormalByInverseViewMatrix(transformedNormal, viewMatrix);
        vVw = mvPosition.xyz;
        vCol = color;
        vGlowA = color.a;
        #ifdef LEAF
          vLeaf = uv;
        #endif
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      ${GLSL_COMMON}
      varying vec3 vP, vN, vVw; varying vec4 vCol; varying float vGlowA;
      #ifdef LEAF
        uniform sampler2D uLeaf; varying vec2 vLeaf;
      #endif
      #ifdef INST
        varying vec4 vTint;
      #endif
      #ifdef ACTOR
        uniform vec4 uTint; uniform float uFlash, uDissolve, uFade, uOwnGlow; uniform vec4 uEdge;
      #endif
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      ${GLSL_LIGHT}
      ${o.decl ?? ''}
      void main(){
        vec3 base = vCol.rgb, P = vP, N = normalize(vN); float glow = vGlowA;
        #ifdef INST
          base = mix(base, base*vTint.rgb*1.0, vTint.a);
        #endif
        #ifdef LEAF
          if(vLeaf.x>=0.){ vec4 lf = texture2D(uLeaf,vLeaf); if(lf.a<.5) discard; base *= .72+.34*lf.r; }
        #endif
        #ifdef SEE
          for(int i=0;i<${FOCI};i++){
            vec3 f = uFocus[i];
            if(vVw.z>f.z+1.2){ float q = length((vVw.xy-f.xy)*vec2(1.,.85)); if(q<1.75 && ign(gl_FragCoord.xy) > smoothstep(.8,1.75,q)*.82+.18) discard; }
          }
        #endif
        #ifdef ACTOR
          if(uDissolve>0.){ float dn = texture2D(uTex,vP.xy*.45+vec2(uTime*.05,vP.z*.3)).g; if(dn<uDissolve) discard; }
          if(uFade<1. && ign(gl_FragCoord.xy)>uFade) discard;
          base = mix(base,uTint.rgb,uTint.a); glow *= uOwnGlow;
        #endif
        #ifdef DOUBLE_SIDED
          if(!gl_FrontFacing) N = -N;
        #endif
        ${o.surface ?? ''}
        vec3 Vw = normalize((vec4(0.,0.,1.,0.)*viewMatrix).xyz);
        vec3 col = paintLight(base,N,P,Vw,getShadowMask(),glow);
        #ifdef ACTOR
          // A lit edge after dark, so nobody is lost against the grass.
          float ed = 1.-max(dot(N,Vw),0.); col += uEdge.rgb*uEdge.a*uNight*(ed*ed*.85+.10);
          col = mix(col,vec3(1.),uFlash);
        #endif
        gl_FragColor = vec4(col,1.);
      }`,
  });
  return m;
}

/** Shadow pass that matches sway + leaf cut-outs. */
export function paintDepth(leaf?: THREE.Texture) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = U.uTime; s.uniforms.uWind = U.uWind;
    if (leaf) s.uniforms.uLeaf = { value: leaf };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime; uniform vec3 uWind; attribute vec2 aux; ${leaf ? 'varying vec2 vLeaf;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 org=vec3(0.);
        #ifdef USE_INSTANCING
          org=instanceMatrix[3].xyz;
        #endif
        float gust = sin(uTime*1.3+dot(org.xz,vec2(.21,.17))+aux.y)+.5*sin(uTime*2.9+org.x*.6+aux.y*3.+position.y);
        transformed.xz += uWind.xy*(gust*.5+.35)*uWind.z*aux.x;
        ${leaf ? 'vLeaf = uv;' : ''}`);
    if (leaf) s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uLeaf; varying vec2 vLeaf;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif(vLeaf.x>=0. && texture2D(uLeaf,vLeaf).a<.5) discard;');
  };
  if (leaf) m.defines = { USE_UV: '' };
  return m;
}

/** Ink: an inverted hull in a dark, tinted version of the surface colour. Constant width on screen. */
export function ink(width = 1.5) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, vertexColors: true,
    uniforms: { ...U, uW: { value: width }, uFade: { value: 1 }, uDissolve: { value: 0 }, uInk: { value: new THREE.Vector4(0.16, 0.09, 0.3, 0.62) } },
    vertexShader: /* glsl */ `
      #include <common>
      ${GLSL_COMMON}
      uniform float uW; varying vec3 vC, vP;
      #include <skinning_pars_vertex>
      void main(){
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        vec3 n = normalize(transformedNormal);
        mvPosition.xyz += n*uPx*uW; mvPosition.z -= uPx*uW*.6;
        gl_Position = projectionMatrix*mvPosition;
        vC = color.rgb; vP = (modelMatrix*vec4(transformed,1.)).xyz;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL_COMMON}
      uniform float uFade, uDissolve; uniform vec4 uInk; varying vec3 vC, vP;
      ${GLSL_LIGHT}
      void main(){
        if(uFade<1. && ign(gl_FragCoord.xy)>uFade) discard;
        if(uDissolve>0.) { float dn = texture2D(uTex,vP.xy*.45+vec2(uTime*.05,vP.z*.3)).g; if(dn<uDissolve) discard; }
        gl_FragColor = vec4(mistMix(mix(vC*.42,uInk.rgb,uInk.a),vP),1.);
      }`,
  });
}
