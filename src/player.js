import * as THREE from 'three';
import { clamp, lerp } from './util.js';

const EYE = 1.62, RAD = 0.28;
export class Player {
  constructor(camera, dom, house) {
    this.cam = camera; this.dom = dom; this.house = house;
    this.pos = new THREE.Vector3(7.5, 0, 2.2); // pieds
    this.yaw = Math.PI; this.pitch = -0.05;
    this.vel = new THREE.Vector3(); this.keys = new Set();
    this.sens = 1; this.enabled = false; this.stamina = 1; this.bob = 0; this.stepAcc = 0; this.shake = 0; this.tilt = 0; this.roll = 0;
    this.joy = { x: 0, y: 0 }; this.joyRun = false; this.runTouch = false; this.touchHold = false; this.tsens = 1;
    this.locked = false; this.moved = 0; this.air = 1; this.holding = false; this.hidden = null; this.fovKick = 0;
    document.addEventListener('keydown', (e) => { if (this.enabled) { this.keys.add(e.code); if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault(); } });
    document.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('mousemove', (e) => {
      if (!this.enabled || !this.locked) return;
      const s = 0.0022 * this.sens;
      this.yaw -= e.movementX * s; this.pitch = clamp(this.pitch - e.movementY * s, -1.45, 1.45);
    });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.dom; });
  }
  look(dx, dy) { if (!this.enabled) return; const s = 0.0045 * this.tsens; this.yaw -= dx * s; this.pitch = clamp(this.pitch - dy * s, -1.45, 1.45); }
  lock() { try { const p = this.dom.requestPointerLock && this.dom.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* pas de verrouillage disponible */ } }
  unlock() { if (document.pointerLockElement) document.exitPointerLock(); }
  reset(x, z, yaw) { this.pos.set(x, this.house.floorAt(x, z, 0.5), z); this.yaw = yaw; this.pitch = -0.05; this.vel.set(0, 0, 0); this.stamina = 1; this.keys.clear(); this.joy.x = this.joy.y = 0; this.runTouch = this.touchHold = this.joyRun = false; this.air = 1; this.holding = false; this.gasping = 0; this.hidden = null; }
  get eye() { return this.cam.position; }
  /* vrai si le corps (cercle RAD) mord un collider ou un battant : sert de garde-fou après collide() */
  overlaps(x, z, tol = 0.02) {
    const feet = this.pos.y, top = feet + 1.75, low = feet + 0.4, r = RAD - tol;
    for (const c of this.house.colliders) {
      if (c.y1 <= low || c.y0 >= top) continue;
      const dx = x - clamp(x, c.x0, c.x1), dz = z - clamp(z, c.z0, c.z1);
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  }
  collide(nx, nz) {
    const feet = this.pos.y, top = feet + 1.75, low = feet + 0.4;
    for (let it = 0; it < 3; it++) {
    // battants de porte : segment épais autour du gond
    for (const d of this.house.doors) {
      if (feet < d.y0 - 1 || feet > d.y0 + 1.5) continue;
      const px = d.pivot.position.x, pz = d.pivot.position.z, th = d.pivot.rotation.y;
      const ex = Math.cos(th), ez = -Math.sin(th);
      const t = clamp(((nx - px) * ex + (nz - pz) * ez) / d.len, 0, 1);
      const cx = px + ex * d.len * t, cz = pz + ez * d.len * t;
      const dx = nx - cx, dz = nz - cz, dd = Math.hypot(dx, dz), R2 = RAD + 0.03;
      if (dd < R2) { if (dd > 1e-6) { nx = cx + dx / dd * R2; nz = cz + dz / dd * R2; } else { nx = cx - ez * R2; nz = cz + ex * R2; } }
    }
    for (const c of this.house.colliders) {
      if (c.y1 <= low || c.y0 >= top) continue;
      const cx = clamp(nx, c.x0, c.x1), cz = clamp(nz, c.z0, c.z1);
      const dx = nx - cx, dz = nz - cz, d2 = dx * dx + dz * dz;
      if (d2 < RAD * RAD) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = RAD - d; nx += dx / d * push; nz += dz / d * push; }
        else { // centre dans la boîte : sortir par le côté le plus proche
          const opts = [[c.x0 - RAD - nx, 0], [c.x1 + RAD - nx, 0], [0, c.z0 - RAD - nz], [0, c.z1 + RAD - nz]].sort((a, b) => Math.abs(a[0] + a[1]) - Math.abs(b[0] + b[1]));
          nx += opts[0][0]; nz += opts[0][1];
        }
      }
    }
    }
    return [nx, nz];
  }
  update(dt, audio) {
    const k = this.keys;
    // souffle retenu (Espace) : l'air baisse, puis il faut reprendre son souffle
    const wantHold = this.enabled && (k.has('Space') || this.touchHold) && this.air > 0.02 && !this.gasping;
    if (wantHold && !this.holding) { this.holding = true; audio && audio.inhale(); }
    if (!wantHold && this.holding) { this.holding = false; if (this.air > 0.02) audio && audio.exhale(0.35); }
    if (this.holding) { this.air = Math.max(0, this.air - dt / (this.airTime || 7)); if (this.air <= 0.02) { this.holding = false; this.gasping = 1.6; this.onGasp && this.onGasp(); } }
    else { this.air = Math.min(1, this.air + dt / 9); if (this.gasping) this.gasping = Math.max(0, this.gasping - dt) || 0; }
    if (this.hidden) { // caché : regard limité autour de la fente
      const h = this.hidden; this.yaw = clamp(this.yaw, h.yaw - 0.45, h.yaw + 0.45); this.pitch = clamp(this.pitch, -0.25, 0.2);
      this.cam.position.copy(h.eye); this.cam.position.y += Math.sin(performance.now() / 900) * 0.002;
      this.cam.rotation.set(this.pitch + this.tilt, this.yaw, this.roll, 'YXZ'); this.vel.set(0, 0, 0); this.running = false;
      return;
    }
    const fwd = clamp((k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - this.joy.y, -1, 1);
    const str = clamp((k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.joy.x, -1, 1);
    const turn = (k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0);
    this.yaw += turn * dt * 2.2 * this.sens;
    const wantRun = (k.has('ShiftLeft') || k.has('ShiftRight') || this.runTouch || this.joyRun) && fwd > 0.3 && this.stamina > 0.05 && !this.holding;
    const speed = (wantRun ? 4.7 : this.holding ? 1.2 : 2.3) * (this.stamina < 0.15 && !wantRun ? 0.8 : 1);
    if (wantRun) this.stamina = Math.max(0, this.stamina - dt / 7); else this.stamina = Math.min(1, this.stamina + dt / (fwd || str ? 9 : 5));
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wish = new THREE.Vector3(-sin * fwd + cos * str, 0, -cos * fwd - sin * str);
    if (wish.lengthSq() > 1) wish.normalize();
    if (!this.enabled) wish.set(0, 0, 0);
    this.vel.x = lerp(this.vel.x, wish.x * speed, 1 - Math.exp(-dt * 10));
    this.vel.z = lerp(this.vel.z, wish.z * speed, 1 - Math.exp(-dt * 10));
    let nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.z * dt;
    [nx, nz] = this.collide(nx, nz);
    // coin trop étroit (meuble contre un mur) : collide() peut osciller et finir dans le mur -> on reste sur place
    if (this.overlaps(nx, nz) && !this.overlaps(this.pos.x, this.pos.z)) { nx = this.pos.x; nz = this.pos.z; }
    // escaliers : marche franchissable si < 0.45 m
    const fy = this.house.floorAt(nx, nz, this.pos.y + 0.3);
    if (fy - this.pos.y > 0.45) { nx = this.pos.x; nz = this.pos.z; }
    const moved = Math.hypot(nx - this.pos.x, nz - this.pos.z);
    this.pos.x = nx; this.pos.z = nz;
    const ty = this.house.floorAt(nx, nz, this.pos.y + 0.3);
    this.pos.y = ty > this.pos.y ? lerp(this.pos.y, ty, 1 - Math.exp(-dt * 18)) : Math.max(ty, this.pos.y - dt * 6);
    this.moved += moved;
    // pas et balancement
    const sp = moved / Math.max(dt, 1e-4);
    this.bob += moved * (wantRun ? 2.4 : 2.9);
    this.stepAcc += moved;
    const stride = wantRun ? 0.95 : 0.72;
    if (this.stepAcc > stride) { this.stepAcc = 0; this.foot = !this.foot; audio && audio.footstep(this.house.surfaceAt(this.pos), wantRun ? 1 : this.holding ? 0.35 : 0.6, this.foot); }
    this.shake = Math.max(0, this.shake - dt * 1.5);
    const bobAmt = clamp(sp / 4.7) * 0.05;
    const sh = this.shake * 0.04;
    this.cam.position.set(this.pos.x + (Math.random() - 0.5) * sh, this.pos.y + EYE + Math.sin(this.bob * 2) * bobAmt * 0.6 + (Math.random() - 0.5) * sh, this.pos.z + (Math.random() - 0.5) * sh);
    this.cam.rotation.set(this.pitch + this.tilt, this.yaw, Math.sin(this.bob) * bobAmt * 0.12 + this.roll, 'YXZ');
    this.running = wantRun && sp > 3;
    this.speedNow = sp;
  }
}
