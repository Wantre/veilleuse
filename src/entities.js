import * as THREE from 'three';
import { clamp, lerp, rand } from './util.js';

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const FRAG = `
uniform float uT, uOp, uBlur, uDist, uSeed, uCharge, uLit, uKind, uReach;
varying vec2 vUv;
float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.0,a=0.5; for(int i=0;i<4;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
float cap(vec2 p, vec2 a, vec2 b, float r){ vec2 pa=p-a, ba=b-a; float t=clamp(dot(pa,ba)/dot(ba,ba),0.0,1.0); return length(pa-ba*t)-r; }
float smin(float a, float b, float k){ float hh=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,hh)-k*hh*(1.0-hh); }
void main(){
  vec2 p = vec2((vUv.x-0.5)*1.5, vUv.y*2.7);
  float t = uT + uSeed*10.0;
  // déformation : la silhouette ne tient jamais en place
  vec2 w = vec2(fbm(p*2.2+vec2(t*0.35,uSeed)), fbm(p*2.2+vec2(uSeed*3.1,-t*0.3))) - 0.5;
  p += w * (0.16 + uDist*0.35);
  p.x += sin(p.y*3.0 + t*1.7)*0.03*(1.0+uDist*3.0);
  float tilt = 0.18*sin(t*0.4) + uCharge*0.35;
  vec2 hc = vec2((0.04*sin(t*0.9) + tilt*0.3) * (1.0 - smoothstep(0.86, 1.0, uCharge)), 2.2 - uCharge*0.1);
  float head = length((p-hc)*vec2(1.0,0.72)) - 0.14;
  float torso = cap(p, vec2(0.0,1.95), vec2(0.03*sin(t),1.0), 0.17 - (p.y-1.0)*0.05);
  float reach = max(uCharge*0.9, uReach);
  float armL = cap(p, vec2(-0.19,1.86), vec2(-0.34 - reach*0.1, 0.42 + reach*1.5 + 0.05*sin(t*1.3)), 0.06);
  float armR = cap(p, vec2(0.19,1.86), vec2(0.38 + reach*0.1, 0.36 + reach*1.45 + 0.05*cos(t*1.1)), 0.06);
  float legL = cap(p, vec2(-0.09,1.05), vec2(-0.14,0.0), 0.065);
  float legR = cap(p, vec2(0.09,1.05), vec2(0.13,0.0), 0.065);
  float d = smin(head, torso, 0.08);
  float M = step(0.5, uKind) * step(uKind, 1.5); // la mère : longs cheveux, bras qui pendent jusqu'aux genoux
  if (M > 0.0) {
    float hair = cap(p, hc + vec2(0.0, 0.02), vec2(0.02*sin(t*0.7), 1.25 + 0.05*sin(t)), 0.19 + (hc.y - p.y)*0.06);
    hair += (fbm(p*vec2(9.0,2.0) + vec2(0.0, t*0.2)) - 0.5)*0.12;
    d = smin(d, hair, 0.05);
    d = min(d, min(cap(p, vec2(-0.2,1.86), vec2(-0.3, 0.2 + reach*1.6), 0.045), cap(p, vec2(0.2,1.86), vec2(0.32, 0.15 + reach*1.6), 0.045)));
  }
  d = smin(d, min(armL, armR), 0.06);
  d = smin(d, min(legL, legR), 0.06);
  // fumée qui s'effiloche
  float smoke = fbm(p*3.5 + vec2(0.0, -t*0.6));
  d += (smoke - 0.5) * (0.07 + uBlur*0.28);
  float blur = uBlur + 0.03;
  float core = 1.0 - smoothstep(-blur, blur, d);
  float halo = exp(-max(d,0.0)*(6.0 - uBlur*3.0)) * (1.0-core);
  // visage : creux à peine devinés, bouche qui s'ouvre à la charge
  vec2 fp = (p - hc) * vec2(1.0,0.85);
  float eyes = smoothstep(0.05,0.0,length(fp-vec2(-0.05,0.02))) + smoothstep(0.05,0.0,length(fp-vec2(0.05,0.02)));
  float mouth = smoothstep(0.05 + uCharge*0.05, 0.0, length((fp-vec2(0.0,-0.07 - uCharge*0.03))*vec2(1.4, 1.0/(0.35+uCharge*1.6))));
  float face = smoothstep(0.17,0.05,length(fp)) * (1.0 - eyes*0.9 - mouth);
  vec3 dark = vec3(0.012,0.01,0.012);
  vec3 pale = vec3(0.36,0.37,0.40);
  vec3 col = mix(dark, pale*0.9, halo*0.85);
  col += pale * face * 0.28 * (0.4 + uCharge);
  float grain = h(vUv*vec2(240.0,420.0) + fract(t*13.0));
  // visage de l'attaque : net, creusé, bouche béante
  float F = smoothstep(0.86, 1.0, uCharge);
  if (F > 0.0) {
    vec2 q = (vec2((vUv.x-0.5)*1.5, vUv.y*2.7) - hc);
    q += (vec2(n(q*18.0 + t*6.0), n(q*18.0 - t*5.0)) - 0.5) * 0.012;
    // crâne étiré, mâchoire décrochée
    vec2 sq = q * vec2(1.0 + smoothstep(0.0, -0.2, q.y)*0.35, 0.62);
    float skull = length(sq) - 0.15 + (n(q*30.0)-0.5)*0.025;
    float skin = 1.0 - smoothstep(-0.012, 0.012, skull);
    float eyeL = length((q-vec2(-0.062,0.05))*vec2(1.0,0.62)) - 0.04;
    float eyeR = length((q-vec2(0.064,0.042))*vec2(1.0,0.7)) - 0.036;
    float eD = min(eyeL, eyeR);
    float sockets = 1.0 - smoothstep(-0.01, 0.025, eD);
    float bruise = 1.0 - smoothstep(0.0, 0.05, eD);
    float glint = smoothstep(0.006,0.0,length(q-vec2(-0.056,0.045))) + smoothstep(0.005,0.0,length(q-vec2(0.069,0.037)));
    float mo = length((q-vec2(0.004,-0.13))*vec2(1.0,0.3)) - 0.045 + (n(q*50.0)-0.5)*0.014;
    float mouth = 1.0 - smoothstep(-0.006, 0.012, mo);
    float lip = (1.0 - smoothstep(0.0, 0.02, mo)) * (1.0 - mouth);
    float cheeks = smoothstep(0.05, 0.0, length((q-vec2(-0.09,-0.06))*vec2(1.6,0.7))) + smoothstep(0.05, 0.0, length((q-vec2(0.09,-0.06))*vec2(1.6,0.7)));
    float under = 0.5 + 0.5*smoothstep(0.2, -0.15, q.y); // éclairé par en dessous
    float veins = (1.0 - smoothstep(0.0, 0.02, abs(n(q*22.0 + 3.0) - 0.5))) * 0.14;
    vec3 fc = vec3(0.7,0.68,0.63) * under * (0.85 + grain*0.25) - veins - cheeks*0.12;
    fc *= 1.0 - smoothstep(0.08, 0.17, length(sq)) * 0.6;
    fc = mix(fc, vec3(0.08,0.03,0.04), bruise*0.8);
    fc = mix(fc, vec3(0.0), sockets);
    fc = mix(fc, vec3(0.2,0.01,0.015), lip);
    fc = mix(fc, vec3(0.0), mouth);
    fc += vec3(0.85) * glint * sockets;
    col = mix(col, fc, skin * F);
    core = max(core, skin * F);
  }
  float a = core*0.92 + halo*0.42;
  a *= 0.75 + grain*0.5;
  a *= smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.9, vUv.y) * smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
  a *= uOp * (1.0 - uLit);
  gl_FragColor = vec4(col, a);
}`;

export function entityMaterial() {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { uT: { value: 0 }, uOp: { value: 0 }, uBlur: { value: 0.2 }, uDist: { value: 0.3 }, uSeed: { value: Math.random() }, uCharge: { value: 0 }, uLit: { value: 0 }, uKind: { value: 0 }, uReach: { value: 0 } },
  });
}

/* Une entité : née dans le noir, nette du coin de l'œil, floue quand on la fixe, dissoute par la lumière. */
export class Entity {
  constructor(scene) {
    this.mat = entityMaterial();
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.7), this.mat);
    this.mesh.geometry.translate(0, 1.35, 0);
    this.mesh.renderOrder = 10; this.mesh.visible = false;
    scene.add(this.mesh);
    this.alive = false; this.state = 'idle'; this.op = 0; this.stare = 0;
    this.pos = this.mesh.position; this.vel = new THREE.Vector3();
  }
  spawn(pos, room, mode = 'lurk', kind = 'rodeuse') {
    this.kind = kind; this.mat.uniforms.uKind.value = kind === 'mere' ? 1 : kind === 'suiveuse' ? 2 : 0; this.mat.uniforms.uReach.value = 0; this.recoil = 0; this.burnT = 0; this.reachT = 0; this.moved = 0;
    this.alive = true; this.state = mode; this.room = room; this.op = 0; this.stare = 0; this.life = rand(14, 30); this.target = null; this.charge = 0;
    this.pos.copy(pos); this.mesh.visible = true; this.mat.uniforms.uSeed.value = Math.random(); this.dissolving = 0;
    this.mesh.scale.setScalar(kind === 'mere' ? 1.32 : kind === 'suiveuse' ? 0.74 : rand(0.95, 1.12));
  }
  kill(fast = false) { if (!this.alive) return; this.dissolving = fast ? 0.25 : 0.9; this.state = 'dissolve'; }
  update(dt, t, cam, ctx) {
    if (!this.alive) return;
    const u = this.mat.uniforms; u.uT.value = t;
    // billboard vertical
    this.mesh.rotation.y = Math.atan2(cam.position.x - this.pos.x, cam.position.z - this.pos.z);
    const toE = new THREE.Vector3().subVectors(this.pos, cam.position); toE.y += 1.2 - 0; const dist = toE.length(); toE.normalize();
    const fwd = cam.getWorldDirection(new THREE.Vector3());
    const dot = fwd.dot(toE); // 1 = fixée
    const periph = clamp((0.985 - dot) / 0.25); // 0 au centre, 1 en périphérie
    const lit = ctx.litAt(this.pos);
    if (this.state === 'dissolve') {
      this.dissolving -= dt; this.op = Math.max(0, this.op - dt * 2.5); u.uDist.value += dt * 3; u.uLit.value = Math.max(u.uLit.value, 0.3);
      if (this.dissolving <= 0) { this.alive = false; this.mesh.visible = false; }
    } else if (this.state === 'scare') {
      // derrière le corps en volume : la silhouette floue se resserre sur lui
      const k = clamp((this.scareT || 0) / 0.45);
      this.op = lerp(0.75, 0.45, k); u.uCharge.value = 0.7; u.uDist.value = lerp(0.8, 0.2, k); u.uBlur.value = lerp(0.3, 0.02, k); u.uLit.value = 0;
    } else if (this.state === 'charge') {
      this.charge = Math.min(1, this.charge + dt * 1.6);
      const target = cam.position.clone(); target.y -= 1.45;
      const dir = target.sub(this.pos); const len = dir.length();
      this.pos.addScaledVector(dir.normalize(), Math.min(len, dt * lerp(6, 16, this.charge)));
      this.op = Math.min(1, this.op + dt * 4);
      u.uCharge.value = this.charge * 0.82; u.uDist.value = 0.5 + this.charge * 0.8; u.uBlur.value = lerp(0.12, 0.04, this.charge); u.uLit.value = 0;
    } else {
      const K = this.kind;
      // dans la lumière : elle se dissout (la mère demande une vraie lampe)
      if (lit > (K === 'mere' ? 0.75 : 0.35)) { this.kill(); ctx.onDissolve && ctx.onDissolve(this); }
      if (!this.alive || this.state === 'dissolve') { u.uOp.value = this.op; return; }
      // lampe torche : elle recule (la torche ne compte pas comme une lumière)
      const hit = ctx.torchHit ? ctx.torchHit(this.pos) : 0;
      if (hit > 0) {
        this.recoil = Math.min(1, this.recoil + dt * 2.5);
        const away = this.pos.clone().sub(cam.position).setY(0).normalize();
        this.pos.addScaledVector(away, dt * (K === 'mere' ? 0.6 : 2.2) * hit);
        if (this.room) { this.pos.x = clamp(this.pos.x, this.room.min.x + 0.25, this.room.max.x - 0.25); this.pos.z = clamp(this.pos.z, this.room.min.z + 0.25, this.room.max.z - 0.25); }
        this.burnT += dt * hit; if (K !== 'mere' && this.burnT > 2.2) { this.kill(); ctx.onDissolve && ctx.onDissolve(this); }
      } else this.recoil = Math.max(0, this.recoil - dt);
      this.life -= dt;
      // hors du regard quand son temps est fini ; et jamais plus de 8 s de rab, même fixée du coin de l'œil (aucune entité coincée)
      if (this.life < 0 && (periph > 0.5 || this.life < -8)) this.kill();
      // fixée trop longtemps : elle disparaît pour réapparaître ailleurs (la suiveuse, elle, attend)
      if (K !== 'suiveuse' && dot > 0.97 && dist < 12) { this.stare += dt; if (this.stare > 1.6) this.kill(); } else this.stare = Math.max(0, this.stare - dt);
      const want = (this.state === 'approach' ? 0.95 : this.kind === 'imitatrice' ? 0.35 : 0.7) * (ctx.reveal ?? 1) * (1 - this.recoil * 0.5);
      this.op = lerp(this.op, want, 1 - Math.exp(-dt * 1.2));
      u.uBlur.value = lerp(0.42, 0.13, periph) + (1 - Math.min(1, dist / 6)) * 0.05;
      u.uDist.value = lerp(0.6, 0.25, periph);
      u.uLit.value = lerp(u.uLit.value, clamp(lit * 1.6), 0.2);
      u.uCharge.value = 0;
      u.uBlur.value += this.recoil * 0.25; u.uDist.value += this.recoil * 0.5;
      if (K === 'suiveuse') {
        // « un, deux, trois, soleil » : elle n'avance que quand on ne la regarde pas
        const seen = dot > 0.72 && dist < 16;
        if (!seen && hit === 0) { const target = cam.position.clone(); target.y = this.pos.y; const dir = target.sub(this.pos); const len = dir.length(); if (len > 0.9) { const st = Math.min(len - 0.9, dt * (this.fast ? 3.4 : 2.3)); this.pos.addScaledVector(dir.normalize(), st); this.moved += st; } }
      } else if (K === 'eteigneuse' && this.target) {
        // elle va vers l'interrupteur d'une pièce allumée et tend le bras
        const dir = this.target.clone().setY(this.pos.y).sub(this.pos); const len = dir.length();
        if (len > 0.5) this.pos.addScaledVector(dir.normalize(), Math.min(len, dt * 1.1));
        else { this.reachT += dt; u.uReach.value = Math.min(0.55, this.reachT * 0.4); }
      } else if (this.state === 'approach') {
        const target = cam.position.clone(); target.y = this.pos.y;
        const dir = target.sub(this.pos); const len = dir.length();
        if (len > 1.6) this.pos.addScaledVector(dir.normalize(), dt * (ctx.hold ? 0.15 : this.kind === 'mere' ? 0.45 : 0.7));
      } else {
        this.pos.x += Math.sin(t * 0.3 + u.uSeed.value * 9) * dt * 0.05;
      }
    }
    // centrée : plus floue et plus pâle ; en périphérie : plus présente
    u.uOp.value = this.op * lerp(0.4, 1.0, periph);
    // prise dans le faisceau : elle se découpe, grise, et recule
    if (this.recoil > 0.05 && this.state !== 'dissolve') u.uOp.value = Math.max(u.uOp.value, 0.8 * this.recoil);
  }
}
