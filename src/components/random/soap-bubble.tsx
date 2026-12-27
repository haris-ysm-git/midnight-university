"use client";

import { useEffect, useImperativeHandle, useRef, type Ref } from "react";
import { createPortal } from "react-dom";

export interface BubbleInfo {
  kicker: string;
  title: string;
}

export interface SoapBubbleHandle {
  /** Float a bubble over `el`; an existing bubble drifts there instead. */
  show: (el: HTMLElement, info: BubbleInfo, pointer?: { x: number; y: number }) => void;
  /** Burst it, after a short grace period unless `now`. */
  hide: (now?: boolean) => void;
}

const BOX = 320;
/** Keeps the bubble clear of the sticky site header. */
const TOP_LIMIT = 72;

const VERT = `attribute vec2 a;varying vec2 v;void main(){v=a*${BOX / 2}.;gl_Position=vec4(a,0,1);}`;

/** Thin-film interference on a sphere: clear in the middle, colour towards the rim. */
const FRAG = `precision highp float;
uniform vec2 q2,q3,hole;uniform float px,rad,t,pop,seed,light;uniform vec3 bg;varying vec2 v;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return n(p)*.55+n(p*2.1+7.)*.3+n(p*4.3+3.)*.15;}
vec3 filmCol(float d,float c){float ct=sqrt(1.-(1.-c*c)/1.77);
 vec3 ph=3.14159*2.*1.33*d*ct/vec3(640.,540.,455.);return sin(ph)*sin(ph);}
float win(vec2 p,float a0,float r0,float w,float hh){float r=length(p),a=atan(p.y,p.x)-a0;
 a=atan(sin(a),cos(a));float s=.018;
 float b=(1.-smoothstep(w-s*2.5,w,abs(a)))*(1.-smoothstep(hh-s,hh,abs(r-r0)));
 return b*(1.-.75*(1.-smoothstep(.012,.03,abs(a))))*(1.-.6*(1.-smoothstep(.005,.014,abs(r-r0))));}
void main(){
 vec2 p=v/rad;float a=atan(p.y,p.x),r=length(p);
 float shape=1.+q2.x*cos(2.*a)+q2.y*sin(2.*a)+q3.x*cos(3.*a)+q3.y*sin(3.*a);
 float rr=r/shape;float aa=px/rad*1.4;float mask=1.-smoothstep(1.-aa,1.,rr);
 if(mask<=0.){gl_FragColor=vec4(0);return;}
 vec2 e=p/shape;float z=sqrt(max(0.,1.-rr*rr));
 vec2 u=vec2(e.x*1.1+z*.35,e.y*1.7)+seed;
 vec2 w=vec2(fb(u*1.3+vec2(t*.10,-t*.05)),fb(u*1.3+vec2(4.-t*.07,t*.06)));
 float swirl=fb(u*1.5+w*2.1+vec2(t*.05,0.));
 float d=330.-e.y*170.+(swirl-.5)*420.;
 float F=.035+.9*pow(1.-z,2.4);
 vec3 c=filmCol(max(d,20.),max(z,.05));
 float g=dot(c,vec3(.33));c=mix(vec3(g),c,.72);
 float glint=win(e,2.25,.74,.34,.115)*.40+win(e,-.85,.79,.22,.06)*.15
  +exp(-dot(e-vec2(-.30,.66),e-vec2(-.30,.66))*900.)*.6;
 float dark=.84*(1.-smoothstep(.55,.95,rr));
 float rim=pow(1.-z,7.),alive=1.,tear=0.;
 if(pop>0.){vec3 N=vec3(e,z),H=normalize(vec3(hole,.45));
  float an=acos(clamp(dot(N,H),-1.,1.))/3.14159;
  float edge=pop*.82+(n(e*5.+seed)-.5)*.05;
  alive=smoothstep(edge,edge+.012,an);
  tear=(1.-smoothstep(0.,.05,abs(an-edge-.02)))*.35;dark*=1.-min(1.,pop*2.5);}
 vec3 col;float al;
 if(light>.5){
  /* On paper a bubble reads as tinted shade at the rim, not as glow. */
  vec3 tint=mix(vec3(.36,.30,.26),c*.75,.7);float s=clamp(F*.62+rim*.2+tear,0.,.8);
  col=tint*s+bg*dark*(1.-s);al=s+dark*(1.-s);
  float gl=min(1.,glint*2.);col=col*(1.-gl)+vec3(gl);al=al*(1.-gl)+gl;
 }else{
  c=mix(c,c*vec3(1.08,.98,.86),.6);
  col=c*F*.62+vec3(.95,.92,.86)*rim*.16+vec3(1.,.97,.9)*(glint+tear);
  al=clamp(dark+max(col.r,max(col.g,col.b))*.6,0.,1.);col+=bg*dark;
 }
 gl_FragColor=vec4(col,al)*mask*alive;
}`;

const UNIFORMS = ["q2", "q3", "hole", "px", "rad", "t", "pop", "seed", "light", "bg"] as const;
type Uniforms = Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;

function setupGl(canvas: HTMLCanvasElement): { gl: WebGLRenderingContext; u: Uniforms } | null {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const program = gl.createProgram();
  if (!program) return null;
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = Object.fromEntries(UNIFORMS.map((k) => [k, gl.getUniformLocation(program, k)])) as Uniforms;
  return { gl, u };
}

/** Resolve any CSS colour to 0–1 RGB. */
function toRgb(css: string): [number, number, number] {
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return [0.1, 0.1, 0.1];
  ctx.fillStyle = css;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return [r / 255, g / 255, b / 255];
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface Drop {
  wait: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
}

/** The simulation. Lives outside React so hovering never re-renders the mosaic. */
function createBubble(wrap: HTMLElement, film: HTMLCanvasElement, spray: HTMLCanvasElement, label: HTMLElement) {
  const ctx = setupGl(film);
  const drops2d = spray.getContext("2d");
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  wrap.dataset.fallback = ctx ? "" : "true";

  const s = {
    on: false, x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0, r: 0, vr: 0, size: 74,
    q: [0, 0, 0, 0], vq: [0, 0, 0, 0], pop: 0, hole: [0, 1], seed: 0, t: 0,
    drops: [] as Drop[], bg: [0.1, 0.1, 0.1], light: false, ink: "#fff",
  };
  let dpr = 1;
  let raf = 0;
  let last = 0;
  let mx = 0;
  let my = 0;
  let current: HTMLElement | null = null;
  let info: BubbleInfo | null = null;
  let hideTimer = 0;
  let labelTimer = 0;

  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    film.width = film.height = spray.width = spray.height = BOX * dpr;
    ctx?.gl.viewport(0, 0, film.width, film.height);
  };

  const aim = () => {
    if (!current) return;
    const b = current.getBoundingClientRect();
    const R = s.size;
    const half = Math.max(0, b.width / 2 - 30);
    const cx = b.left + b.width / 2;
    s.tx = clamp(cx + clamp((mx - cx) * 0.55, -half, half), R + 10, window.innerWidth - R - 10);
    const above = b.top - R * 0.94;
    const below = b.bottom + R * 0.94;
    if (above - R >= TOP_LIMIT) s.ty = above;
    else if (below + R <= window.innerHeight - 6) s.ty = below;
    else s.ty = TOP_LIMIT + R;
  };

  const readTheme = () => {
    const css = getComputedStyle(document.documentElement);
    s.bg = toRgb(css.getPropertyValue("--bg"));
    s.light = s.bg[0] + s.bg[1] + s.bg[2] > 1.5;
    s.ink = css.getPropertyValue("--gold-pale");
  };

  const setLabel = () => {
    if (!info) return;
    const kicker = document.createElement("small");
    kicker.textContent = info.kicker;
    label.replaceChildren(kicker, info.title);
    label.style.width = `${s.size * 1.5}px`;
    label.style.opacity = "1";
  };

  const step = (h: number) => {
    s.t += h;
    const live = calm.matches ? 0 : 1;
    if (!s.pop) {
      const bx = s.tx + live * (Math.sin(s.t * 0.9 + s.seed) * 5 + Math.sin(s.t * 1.7) * 2);
      const by = s.ty + live * Math.sin(s.t * 0.7 + s.seed * 2) * 4;
      s.vx += ((bx - s.x) * 30 - s.vx * 6.5) * h;
      s.vy += ((by - s.y) * 30 - s.vy * 6.5) * h;
      const v = Math.hypot(s.vx, s.vy);
      if (v > 620) {
        s.vx *= 620 / v;
        s.vy *= 620 / v;
      }
      s.x += s.vx * h;
      s.y += s.vy * h;
      s.vr += ((1 - s.r) * 70 - s.vr * 11) * h;
      s.r += s.vr * h;
      // Air drag stretches it along its path; surface tension pulls it round again.
      const stretch = live * Math.min(0.075, v / 6500);
      const dir = Math.atan2(-s.vy, s.vx);
      const goal = [
        stretch * Math.cos(2 * dir) - 0.012,
        stretch * Math.sin(2 * dir),
        live * 0.006 * Math.sin(s.t * 1.3),
        live * 0.006 * Math.cos(s.t * 1.1),
      ];
      for (let i = 0; i < 4; i++) {
        const [k, c] = i < 2 ? [150, 5] : [330, 7];
        s.vq[i] += ((goal[i] - s.q[i]) * k - s.vq[i] * c) * h;
        s.q[i] = clamp(s.q[i] + s.vq[i] * h, -0.11, 0.11);
      }
    } else {
      s.pop += h / 0.15;
    }
    for (const d of s.drops) {
      if (d.wait > 0) {
        d.wait -= h;
        continue;
      }
      d.life -= h;
      d.vx *= 1 - 2.6 * h;
      d.vy += (150 - d.vy * 2.2) * h;
      d.x += d.vx * h;
      d.y += d.vy * h;
    }
  };

  const draw = () => {
    label.style.visibility = s.r > 0.85 ? "inherit" : "hidden";
    wrap.style.transform = `translate(${s.x}px,${s.y}px)`;
    wrap.style.setProperty("--bubble-size", `${s.size * 2 * s.r}px`);
    if (ctx) {
      const { gl, u } = ctx;
      gl.uniform2f(u.q2, s.q[0], s.q[1]);
      gl.uniform2f(u.q3, s.q[2], s.q[3]);
      gl.uniform2f(u.hole, s.hole[0], s.hole[1]);
      gl.uniform3f(u.bg, s.bg[0], s.bg[1], s.bg[2]);
      gl.uniform1f(u.light, s.light ? 1 : 0);
      gl.uniform1f(u.px, 1 / dpr);
      gl.uniform1f(u.rad, Math.max(1, s.size * s.r));
      gl.uniform1f(u.t, s.t);
      gl.uniform1f(u.pop, s.pop);
      gl.uniform1f(u.seed, s.seed);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (s.pop < 1.3) gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (drops2d) {
      drops2d.setTransform(dpr, 0, 0, dpr, (BOX / 2) * dpr, (BOX / 2) * dpr);
      drops2d.clearRect(-BOX, -BOX, 2 * BOX, 2 * BOX);
      drops2d.fillStyle = s.ink;
      for (const d of s.drops) {
        if (d.wait > 0 || d.life <= 0) continue;
        drops2d.globalAlpha = Math.min(0.75, d.life * 2.2);
        drops2d.beginPath();
        drops2d.arc(d.x, d.y, d.r, 0, 7);
        drops2d.fill();
      }
    }
  };

  const end = () => {
    s.on = false;
    s.pop = 0;
    s.drops = [];
    wrap.style.visibility = "hidden";
  };

  const tick = (now: number) => {
    let dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    while (dt > 0) {
      const h = Math.min(0.008, dt);
      step(h);
      dt -= h;
    }
    draw();
    if (s.pop > 1.3 && s.drops.every((d) => d.life <= 0)) end();
    raf = s.on ? requestAnimationFrame(tick) : 0;
  };

  const run = () => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const burst = () => {
    current = null;
    info = null;
    window.clearTimeout(labelTimer);
    label.style.opacity = "0";
    if (!s.on || s.pop) return;
    if (calm.matches) return end();
    if (!ctx) return end();
    const from = Math.atan2(-(my - s.y), mx - s.x);
    const R = s.size * s.r;
    s.hole = [Math.cos(from), Math.sin(from)];
    s.pop = 0.001;
    s.drops = Array.from({ length: 34 }, () => {
      const a = Math.random() * Math.PI * 2;
      const away = Math.acos(Math.cos(a - from)) / Math.PI;
      const speed = 30 + Math.random() * 95;
      return {
        wait: away * 0.13,
        x: Math.cos(a) * R,
        y: -Math.sin(a) * R,
        vx: Math.cos(a) * speed + s.vx * 0.4,
        vy: -Math.sin(a) * speed + s.vy * 0.4,
        r: 0.4 + Math.random() * 1.1,
        life: 0.3 + Math.random() * 0.35,
      };
    });
  };

  const show: SoapBubbleHandle["show"] = (el, next, pointer) => {
    window.clearTimeout(hideTimer);
    if (el === current && info && info.title === next.title && s.on && !s.pop) return;
    const b = el.getBoundingClientRect();
    mx = pointer?.x ?? b.left + b.width / 2;
    my = pointer?.y ?? b.top + b.height / 2;
    const fresh = !s.on || s.pop > 0;
    current = el;
    info = next;
    s.size = clamp(66 + next.title.length * 0.28, 74, 104);
    readTheme();
    aim();
    window.clearTimeout(labelTimer);
    label.style.opacity = "0";

    if (fresh) {
      Object.assign(s, {
        on: true, pop: 0, x: s.tx, y: s.ty + (s.ty < my ? 46 : -46), vx: 0, vy: 0, r: 0.12, vr: 0,
        q: [0.1, 0, 0.03, 0.02], vq: [0, 0, 0, 0], seed: Math.random() * 50, drops: [],
      });
    } else {
      s.vq[2] += 0.5;
      s.vq[3] -= 0.3;
    }
    wrap.style.visibility = "visible";
    if (calm.matches) {
      // A still bubble: placed, drawn once, no loop.
      Object.assign(s, { x: s.tx, y: s.ty, r: 1, q: [0, 0, 0, 0] });
      setLabel();
      draw();
      return;
    }
    labelTimer = window.setTimeout(setLabel, fresh ? 260 : 140);
    run();
  };

  const hide: SoapBubbleHandle["hide"] = (now) => {
    window.clearTimeout(hideTimer);
    if (now) burst();
    else hideTimer = window.setTimeout(burst, 160);
  };

  const onMove = (e: PointerEvent) => {
    const dx = e.clientX - mx;
    const dy = e.clientY - my;
    mx = e.clientX;
    my = e.clientY;
    if (!s.on || s.pop || !current || calm.matches) return;
    aim();
    const dist = Math.hypot(s.x - mx, s.y - my);
    if (dist < 190) {
      const breeze = (1 - dist / 190) * 0.45;
      s.vx += clamp(dx, -24, 24) * breeze;
      s.vy += clamp(dy, -24, 24) * breeze;
    }
  };
  const onScroll = () => hide(true);

  resize();
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });

  return {
    show,
    hide,
    destroy() {
      cancelAnimationFrame(raf);
      window.clearTimeout(hideTimer);
      window.clearTimeout(labelTimer);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("scroll", onScroll);
      end();
    },
  };
}

/** Mount only in the browser: it portals to <body>. */
export function SoapBubble({ ref }: { ref: Ref<SoapBubbleHandle> }) {
  const wrap = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLCanvasElement>(null);
  const spray = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const sim = useRef<ReturnType<typeof createBubble> | null>(null);

  useEffect(() => {
    if (!wrap.current || !film.current || !spray.current || !label.current) return;
    const bubble = createBubble(wrap.current, film.current, spray.current, label.current);
    sim.current = bubble;
    return () => {
      bubble.destroy();
      sim.current = null;
    };
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      show: (...args) => sim.current?.show(...args),
      hide: (now) => sim.current?.hide(now),
    }),
    []
  );

  return createPortal(
    <div ref={wrap} className="soap-bubble" aria-hidden="true" style={{ width: BOX, height: BOX }}>
      <canvas ref={film} />
      <canvas ref={spray} />
      <div ref={label} className="soap-bubble-label" lang="th" />
    </div>,
    document.body
  );
}
