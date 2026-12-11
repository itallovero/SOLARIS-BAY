import * as THREE from 'three';
import { AssetLoader } from '../engine/AssetLoader';
import { AudioSystem } from '../engine/AudioSystem';
import { ParticleSystem } from '../engine/ParticleSystem';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { ROAD_COORDS } from '../world/CityBuilder';
import { HumanoidRig, createHumanoidRig } from './PlayerController';
import { Vehicle } from './VehicleManager';

export type NPCRole = 'civilian' | 'police' | 'enemy' | 'boss';

export interface NPC {
  id: string;
  role: NPCRole;
  rig: HumanoidRig;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  state: 'walk' | 'idle' | 'flee' | 'combat';
  stateTimer: number;
  targetPos: THREE.Vector3;
  walkCycle: number;
  fireCooldown: number;
  missionTag?: string;
}

const CIV_JACKETS = [0xd95d39, 0x2a9d8f, 0xe9c46a, 0x457b9d, 0xe76f51, 0x5f7470, 0xc97b84, 0x3b4d61];
const CIV_PANTS = [0x262a32, 0x3b3832, 0x24364a, 0x4b4238, 0x1e2228];
const CIV_SKINS = [0xe0b28c, 0xc78f68, 0x996444, 0xebcaa8, 0xb57c56];

export class NPCManager {
  public npcs: NPC[] = [];
  private scene: THREE.Scene;
  private assets: AssetLoader;
  private idCounter = 1;

  public onCivilianHarmed: (() => void) | null = null;
  public onEnemyDefeated: ((npc: NPC) => void) | null = null;
  public onPoliceDefeated: ((npc: NPC) => void) | null = null;
  public onPlayerShot: ((damage: number) => void) | null = null;

  constructor(scene: THREE.Scene, assets: AssetLoader) {
    this.scene = scene;
    this.assets = assets;
  }

  public spawnInitialCivilians(): void {
    // 32 lively pedestrians distributed across sidewalks, Boardwalk & Palma Park!
    for (let i = 0; i < 32; i++) {
      let x = 0;
      let z = 0;
      if (i < 8) {
        // Playa Solaris Boardwalk strollers
        x = -150 + i * 42;
        z = 216 + (i % 2 === 0 ? -2 : 2);
      } else if (i < 14) {
        // Palma Central Park visitors
        x = 22 + ((i * 19) % 56);
        z = 22 + ((i * 23) % 56);
      } else {
        // Sidewalks bordering avenues
        const road = ROAD_COORDS[i % ROAD_COORDS.length];
        const side = i % 2 === 0 ? 12.2 : -12.2;
        const along = -165 + ((i * 47) % 330);
        if (i % 3 === 0) {
          x = road + side;
          z = along;
        } else {
          x = along;
          z = road + side;
        }
      }
      this.spawnNPC('civilian', new THREE.Vector3(x, 0.12, z));
    }
  }

  public spawnNPC(role: NPCRole, pos: THREE.Vector3, missionTag?: string): NPC {
    const idx = this.idCounter++;
    let palette = {
      jacket: CIV_JACKETS[idx % CIV_JACKETS.length],
      shirt: 0xf4eee6,
      pants: CIV_PANTS[idx % CIV_PANTS.length],
      skin: CIV_SKINS[idx % CIV_SKINS.length],
      hair: idx % 3 === 0 ? 0x3b2a1c : 0x161210,
    };

    if (role === 'police') {
      palette = { jacket: 0x152a4a, shirt: 0x8ab4e8, pants: 0x101c30, skin: CIV_SKINS[idx % CIV_SKINS.length], hair: 0x181512 };
    } else if (role === 'enemy') {
      palette = { jacket: 0x261a1e, shirt: 0xc92c38, pants: 0x18181c, skin: CIV_SKINS[idx % CIV_SKINS.length], hair: 0x121010 };
    } else if (role === 'boss') {
      palette = { jacket: 0x8f1824, shirt: 0xf2c94c, pants: 0x141418, skin: 0xc28a64, hair: 0x241e1c };
    }

    const rig = createHumanoidRig(this.assets, palette);
    if (role === 'boss') rig.root.scale.setScalar(1.18);
    if (role !== 'civilian') rig.weaponMesh.visible = true;
    rig.root.position.copy(pos);
    this.scene.add(rig.root);

    const maxHp = role === 'boss' ? 240 : role === 'enemy' ? 85 : role === 'police' ? 90 : 50;
    const npc: NPC = {
      id: `npc_${idx}`,
      role,
      rig,
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      yaw: Math.random() * Math.PI * 2,
      hp: maxHp,
      maxHp,
      alive: true,
      respawnTimer: 0,
      state: role === 'civilian' ? 'walk' : 'combat',
      stateTimer: 2 + Math.random() * 5,
      targetPos: this.pickWalkTarget(pos),
      walkCycle: Math.random() * 6.28,
      fireCooldown: 0.8 + Math.random() * 0.6,
      missionTag,
    };
    this.npcs.push(npc);
    return npc;
  }

  public removeByMissionTag(tag: string): void {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].missionTag === tag) {
        this.scene.remove(this.npcs[i].rig.root);
        this.npcs.splice(i, 1);
      }
    }
  }

  public removeRole(role: NPCRole): void {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].role === role) {
        this.scene.remove(this.npcs[i].rig.root);
        this.npcs.splice(i, 1);
      }
    }
  }

  public alertCivilians(origin: THREE.Vector3, radius = 32): void {
    for (const n of this.npcs) {
      if (!n.alive || n.role !== 'civilian') continue;
      if (n.position.distanceTo(origin) < radius) {
        n.state = 'flee';
        n.stateTimer = 7.0;
        const away = n.position.clone().sub(origin).setY(0).normalize();
        n.targetPos = n.position.clone().addScaledVector(away, 38);
      }
    }
  }

  public checkShotHit(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxDist: number,
    damage: number,
    particles: ParticleSystem
  ): NPC | null {
    let best: NPC | null = null;
    let bestT = maxDist;
    const toNpc = new THREE.Vector3();

    for (const n of this.npcs) {
      if (!n.alive) continue;
      const center = n.position.clone().add(new THREE.Vector3(0, 1.05, 0));
      toNpc.subVectors(center, origin);
      const t = toNpc.dot(dir);
      if (t < 0 || t > bestT) continue;
      const closest = origin.clone().addScaledVector(dir, t);
      if (closest.distanceTo(center) < 0.72) {
        best = n;
        bestT = t;
      }
    }

    if (best) {
      this.damageNPC(best, damage, particles);
    }
    return best;
  }

  public damageNPC(n: NPC, dmg: number, particles: ParticleSystem): void {
    if (!n.alive) return;
    n.hp -= dmg;
    particles.emitSparks(n.position.clone().add(new THREE.Vector3(0, 1.2, 0)), 4);
    if (n.role === 'civilian') {
      n.state = 'flee';
      n.stateTimer = 8;
      if (this.onCivilianHarmed) this.onCivilianHarmed();
    }
    if (n.hp <= 0) {
      n.alive = false;
      n.respawnTimer = n.role === 'civilian' ? 18 : 9999;
      n.rig.root.rotation.x = -Math.PI * 0.48;
      n.rig.root.position.y = n.position.y + 0.2;
      if (n.role === 'enemy' || n.role === 'boss') {
        if (this.onEnemyDefeated) this.onEnemyDefeated(n);
      } else if (n.role === 'police') {
        if (this.onPoliceDefeated) this.onPoliceDefeated(n);
      }
    }
  }

  private pickWalkTarget(from: THREE.Vector3): THREE.Vector3 {
    const ang = Math.random() * Math.PI * 2;
    const dist = 16 + Math.random() * 28;
    return new THREE.Vector3(
      THREE.MathUtils.clamp(from.x + Math.cos(ang) * dist, -210, 210),
      0,
      THREE.MathUtils.clamp(from.z + Math.sin(ang) * dist, -210, 224)
    );
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    vehicles: Vehicle[],
    physics: PhysicsWorld,
    particles: ParticleSystem,
    audio: AudioSystem
  ): void {
    for (let i = 0; i < this.npcs.length; i++) {
      const n = this.npcs[i];
      if (!n.alive) {
        if (n.role === 'civilian') {
          n.respawnTimer -= dt;
          if (n.respawnTimer <= 0) {
            n.alive = true;
            n.hp = n.maxHp;
            n.rig.root.rotation.x = 0;
            n.state = 'walk';
            n.targetPos = this.pickWalkTarget(n.position);
          }
        }
        continue;
      }

      // Check vehicle impact against pedestrian/NPC
      for (let vIdx = 0; vIdx < vehicles.length; vIdx++) {
        const v = vehicles[vIdx];
        const spd = Math.hypot(v.velocity.x, v.velocity.z);
        if (spd < 4.5) continue;
        const dist = Math.hypot(v.position.x - n.position.x, v.position.z - n.position.z);
        if (dist < 1.85) {
          this.damageNPC(n, spd * 3.8, particles);
          n.position.x += v.velocity.x * 0.14;
          n.position.z += v.velocity.z * 0.14;
          if (v.role === 'player' || v.spec.id === 'sports') audio.playCollision(0.35);
          break;
        }
      }
      if (!n.alive) continue;

      if (n.role === 'civilian') {
        this.updateCivilian(n, dt, physics);
      } else {
        this.updateCombatant(n, dt, playerPos, physics, particles, audio);
      }
    }
  }

  private updateCivilian(n: NPC, dt: number, physics: PhysicsWorld): void {
    n.stateTimer -= dt;
    if (n.state === 'idle') {
      if (n.stateTimer <= 0) {
        n.state = 'walk';
        n.stateTimer = 5 + Math.random() * 6;
        n.targetPos = this.pickWalkTarget(n.position);
      }
      this.animateLimbs(n, 0, dt, false);
      return;
    }

    const dx = n.targetPos.x - n.position.x;
    const dz = n.targetPos.z - n.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 2.2 || n.stateTimer <= 0) {
      if (n.state === 'flee') {
        n.state = 'walk';
        n.stateTimer = 5;
      } else {
        n.state = Math.random() < 0.35 ? 'idle' : 'walk';
        n.stateTimer = n.state === 'idle' ? 2 + Math.random() * 3 : 6 + Math.random() * 6;
        n.targetPos = this.pickWalkTarget(n.position);
      }
    }

    const spd = n.state === 'flee' ? 6.4 : 2.2;
    const dirX = dx / (dist + 1e-4);
    const dirZ = dz / (dist + 1e-4);
    n.position.x += dirX * spd * dt;
    n.position.z += dirZ * spd * dt;
    const col = physics.resolveCircle(n.position, 0.42, 1.8);
    if (col.hit) {
      n.targetPos = this.pickWalkTarget(n.position);
    }
    const g = physics.getGroundHeight(n.position.x, n.position.z);
    n.position.y = Math.max(0, g.y);

    const targetYaw = Math.atan2(dirX, dirZ);
    let diff = targetYaw - n.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    n.yaw += diff * Math.min(1, dt * 8);

    n.rig.root.position.copy(n.position);
    n.rig.root.rotation.y = n.yaw;
    this.animateLimbs(n, spd, dt, false);
  }

  private updateCombatant(
    n: NPC,
    dt: number,
    playerPos: THREE.Vector3,
    physics: PhysicsWorld,
    particles: ParticleSystem,
    audio: AudioSystem
  ): void {
    const dx = playerPos.x - n.position.x;
    const dz = playerPos.z - n.position.z;
    const dist = Math.hypot(dx, dz);
    const dirX = dx / (dist + 1e-4);
    const dirZ = dz / (dist + 1e-4);

    // Face player
    n.yaw = Math.atan2(dirX, dirZ);

    let moveSpd = 0;
    const preferredDist = n.role === 'boss' ? 14 : 18;
    if (dist > preferredDist && dist < 85) {
      moveSpd = n.role === 'police' ? 5.6 : 4.8;
      n.position.x += dirX * moveSpd * dt;
      n.position.z += dirZ * moveSpd * dt;
    } else if (dist < 8) {
      // Tactical strafe
      moveSpd = 2.6;
      n.position.x += -dirZ * moveSpd * dt;
      n.position.z += dirX * moveSpd * dt;
    }

    physics.resolveCircle(n.position, 0.45, 1.8);
    const g = physics.getGroundHeight(n.position.x, n.position.z);
    n.position.y = Math.max(0, g.y);
    n.rig.root.position.copy(n.position);
    n.rig.root.rotation.y = n.yaw;
    this.animateLimbs(n, moveSpd, dt, true);

    // Shoot at player when within 42m with clear line of sight
    n.fireCooldown -= dt;
    if (dist < 42 && n.fireCooldown <= 0) {
      const origin = n.position.clone().add(new THREE.Vector3(0, 1.45, 0));
      const target = playerPos.clone().add(new THREE.Vector3(0, 1.25, 0));
      const shotDir = target.clone().sub(origin).normalize();
      const los = physics.raycastStatic(origin, shotDir, dist);
      if (!los.hit || los.dist > dist - 1.5) {
        n.fireCooldown = n.role === 'boss' ? 0.55 : 1.15 + Math.random() * 0.5;
        audio.playGunshot(n.role === 'boss');
        const spread = 0.08;
        const end = target.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 0.8, (Math.random() - 0.5) * 1.6));
        particles.emitTracer(origin, end, n.role === 'police' ? 0x5ab0ff : 0xff5a42);
        if (Math.random() < (n.role === 'boss' ? 0.52 : 0.34) && this.onPlayerShot) {
          this.onPlayerShot(n.role === 'boss' ? 9 : 6);
        }
        void spread;
      }
    }
  }

  private animateLimbs(n: NPC, speed: number, dt: number, aiming: boolean): void {
    if (speed > 0.2) {
      n.walkCycle += dt * (speed * 2.1);
      const swing = Math.sin(n.walkCycle) * 0.55;
      if (n.rig.legL) n.rig.legL.rotation.x = swing;
      if (n.rig.legR) n.rig.legR.rotation.x = -swing;
      if (n.rig.armL) n.rig.armL.rotation.x = -swing * 0.65;
      if (n.rig.armR && !aiming) n.rig.armR.rotation.x = swing * 0.65;
    } else {
      if (n.rig.legL) n.rig.legL.rotation.x = THREE.MathUtils.lerp(n.rig.legL.rotation.x, 0, dt * 8);
      if (n.rig.legR) n.rig.legR.rotation.x = THREE.MathUtils.lerp(n.rig.legR.rotation.x, 0, dt * 8);
      if (n.rig.armL) n.rig.armL.rotation.x = THREE.MathUtils.lerp(n.rig.armL.rotation.x, 0, dt * 8);
      if (n.rig.armR && !aiming) n.rig.armR.rotation.x = THREE.MathUtils.lerp(n.rig.armR.rotation.x, 0, dt * 8);
    }
    if (aiming && n.rig.armR) {
      n.rig.armR.rotation.x = -Math.PI * 0.48;
    }
  }
}
