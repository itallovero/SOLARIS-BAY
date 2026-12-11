import * as THREE from 'three';

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  color: THREE.Color;
  gravity: number;
}

interface Tracer {
  mesh: THREE.Mesh;
  age: number;
  life: number;
}

const MAX_PARTICLES = 420;
const RAIN_COUNT = 900;

export class ParticleSystem {
  private particles: Particle[] = [];
  private mesh: THREE.InstancedMesh;
  private dummy = new THREE.Object3D();
  private cursor = 0;

  private tracers: Tracer[] = [];
  private tracerGeo = new THREE.CylinderGeometry(0.03, 0.03, 1, 5);
  private scene: THREE.Scene;

  // Weather rain instanced streaks
  private rainMesh: THREE.InstancedMesh;
  private rainOffsets: Float32Array;
  private rainEnabled = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    const geo = new THREE.DodecahedronGeometry(0.5, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        sizeStart: 0.2,
        sizeEnd: 0.8,
        color: new THREE.Color(1, 1, 1),
        gravity: 0,
      });
      this.dummy.scale.set(0, 0, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, new THREE.Color(1, 1, 1));
    }
    scene.add(this.mesh);

    // Rain instanced mesh
    const rainGeo = new THREE.BoxGeometry(0.025, 0.95, 0.025);
    const rainMat = new THREE.MeshBasicMaterial({
      color: 0xbfe3ff,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(rainGeo, rainMat, RAIN_COUNT);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainOffsets = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      this.rainOffsets[i * 3] = (Math.random() - 0.5) * 70;
      this.rainOffsets[i * 3 + 1] = Math.random() * 34;
      this.rainOffsets[i * 3 + 2] = (Math.random() - 0.5) * 70;
    }
    scene.add(this.rainMesh);
  }

  public setRain(enabled: boolean): void {
    this.rainEnabled = enabled;
    this.rainMesh.visible = enabled;
  }

  public emit(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    colorHex: number,
    life: number,
    sizeStart: number,
    sizeEnd: number,
    gravity = 0
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;
    p.active = true;
    p.pos.copy(pos);
    p.vel.copy(vel);
    p.age = 0;
    p.life = life;
    p.sizeStart = sizeStart;
    p.sizeEnd = sizeEnd;
    p.color.setHex(colorHex);
    p.gravity = gravity;
  }

  public emitTireSmoke(pos: THREE.Vector3, count = 2): void {
    for (let i = 0; i < count; i++) {
      this.emit(
        new THREE.Vector3(pos.x + (Math.random() - 0.5) * 0.4, pos.y + 0.15, pos.z + (Math.random() - 0.5) * 0.4),
        new THREE.Vector3((Math.random() - 0.5) * 1.4, 0.7 + Math.random() * 0.8, (Math.random() - 0.5) * 1.4),
        0xd8dde2,
        0.55 + Math.random() * 0.25,
        0.22,
        1.15,
        0.3
      );
    }
  }

  public emitNitrous(pos: THREE.Vector3, backwardDir: THREE.Vector3): void {
    const vel = backwardDir.clone().multiplyScalar(8 + Math.random() * 4);
    vel.x += (Math.random() - 0.5) * 0.8;
    vel.y += (Math.random() - 0.5) * 0.6;
    vel.z += (Math.random() - 0.5) * 0.8;
    this.emit(pos, vel, Math.random() < 0.5 ? 0x26f0ff : 0xff9e2c, 0.18, 0.26, 0.05, 0);
  }

  public emitSparks(pos: THREE.Vector3, count = 8): void {
    for (let i = 0; i < count; i++) {
      this.emit(
        pos,
        new THREE.Vector3((Math.random() - 0.5) * 9, 2 + Math.random() * 6, (Math.random() - 0.5) * 9),
        Math.random() < 0.5 ? 0xffd24d : 0xff7b29,
        0.32 + Math.random() * 0.22,
        0.13,
        0.02,
        -15
      );
    }
  }

  public emitExplosion(pos: THREE.Vector3): void {
    for (let i = 0; i < 34; i++) {
      const fire = i < 20;
      this.emit(
        new THREE.Vector3(pos.x + (Math.random() - 0.5) * 1.2, pos.y + 0.6, pos.z + (Math.random() - 0.5) * 1.2),
        new THREE.Vector3((Math.random() - 0.5) * 14, 3 + Math.random() * 10, (Math.random() - 0.5) * 14),
        fire ? (Math.random() < 0.5 ? 0xff5a1f : 0xffc633) : 0x2c2f36,
        fire ? 0.55 + Math.random() * 0.35 : 1.1 + Math.random() * 0.5,
        fire ? 0.55 : 0.75,
        fire ? 1.8 : 2.8,
        fire ? 1.5 : 2.2
      );
    }
  }

  public emitTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex = 0xffe484): void {
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    if (len < 0.1) return;
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.95 });
    const mesh = new THREE.Mesh(this.tracerGeo, mat);
    mesh.position.copy(start).addScaledVector(dir, 0.5);
    mesh.scale.set(1, len, 1);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    this.scene.add(mesh);
    this.tracers.push({ mesh, age: 0, life: 0.08 });
  }

  public update(dt: number, focusPos: THREE.Vector3): void {
    // Update pooled particles
    let needsUpdate = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      needsUpdate = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.scale.set(0, 0, 0);
        this.dummy.updateMatrix();
        this.mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.pos.addScaledVector(p.vel, dt);
      const t = p.age / p.life;
      const sc = p.sizeStart + (p.sizeEnd - p.sizeStart) * t;
      this.dummy.position.copy(p.pos);
      this.dummy.scale.set(sc, sc, sc);
      this.dummy.rotation.set(p.age * 2.5, p.age * 1.8, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      this.mesh.setColorAt(i, p.color);
    }
    if (needsUpdate) {
      this.mesh.instanceMatrix.needsUpdate = true;
      if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    }

    // Update bullet tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.age += dt;
      if (tr.age >= tr.life) {
        this.scene.remove(tr.mesh);
        (tr.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      } else {
        (tr.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - tr.age / tr.life;
      }
    }

    // Update tropical rain around camera focus
    if (this.rainEnabled) {
      for (let i = 0; i < RAIN_COUNT; i++) {
        let ry = this.rainOffsets[i * 3 + 1] - 32 * dt;
        if (ry < 0) ry += 34;
        this.rainOffsets[i * 3 + 1] = ry;
        this.dummy.position.set(
          focusPos.x + this.rainOffsets[i * 3],
          focusPos.y + ry - 2,
          focusPos.z + this.rainOffsets[i * 3 + 2]
        );
        this.dummy.rotation.set(0, 0, 0.08);
        this.dummy.scale.set(1, 1, 1);
        this.dummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.dummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }
}
