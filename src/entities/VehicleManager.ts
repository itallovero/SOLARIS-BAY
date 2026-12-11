import * as THREE from 'three';
import { AssetLoader } from '../engine/AssetLoader';
import { AudioSystem } from '../engine/AudioSystem';
import { ParticleSystem } from '../engine/ParticleSystem';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { UpgradeState, VEHICLE_SPECS, VehicleClass, VehicleSpec } from '../types';
import { CityBuilder, ROAD_COORDS } from '../world/CityBuilder';

export type VehicleRole = 'player' | 'traffic' | 'parked' | 'police' | 'racer' | 'mission';

export interface Vehicle {
  id: string;
  spec: VehicleSpec;
  role: VehicleRole;
  mesh: THREE.Group;
  paintMaterials: THREE.MeshStandardMaterial[];
  wheels: { fl: THREE.Object3D | null; fr: THREE.Object3D | null; rl: THREE.Object3D | null; rr: THREE.Object3D | null };
  lightbarRed: THREE.MeshStandardMaterial | null;
  lightbarBlue: THREE.MeshStandardMaterial | null;
  headlightMats: THREE.MeshStandardMaterial[];

  position: THREE.Vector3;
  velocity: THREE.Vector3;
  yaw: number;
  vy: number;
  onGround: boolean;

  steerAngle: number;
  wheelSpin: number;
  bodyPitch: number;
  bodyRoll: number;

  hp: number;
  maxHp: number;
  nitrous: number; // 0..100
  paintColor: number;
  destroyed: boolean;
  sirenOn: boolean;

  // Traffic / AI state
  aiAxis: 'NS' | 'EW';
  aiDir: 1 | -1;
  aiRoadCoord: number;
  aiSpeed: number;
  aiHornCooldown: number;
  aiPanicTimer: number;

  // Racer AI state
  racerWaypoints?: THREE.Vector3[];
  racerWpIndex?: number;

  // Stunt jump tracking
  airborneStart: THREE.Vector3 | null;
  airborneTime: number;
  launchedFromRampId: number | null;
}

const TRAFFIC_COLORS = [
  0xd94218, 0x24628c, 0xe6ad24, 0x2e7d5b, 0xdedad0,
  0x2b313a, 0xc7364e, 0x169c9e, 0x7a543e, 0x4b5c78,
];

export class VehicleManager {
  public vehicles: Vehicle[] = [];
  public playerVehicle: Vehicle | null = null;
  private idCounter = 1;
  private scene: THREE.Scene;
  private assets: AssetLoader;

  public onStuntLanded: ((rampId: number, distMeters: number, airSeconds: number) => void) | null = null;
  public onVehicleCrash: ((v: Vehicle, impactSpeed: number, other: Vehicle | null) => void) | null = null;
  public onVehicleDestroyed: ((v: Vehicle) => void) | null = null;

  constructor(scene: THREE.Scene, assets: AssetLoader) {
    this.scene = scene;
    this.assets = assets;
  }

  public spawnInitialFleet(city: CityBuilder): void {
    // Player's starter Vega GT-R parked right beside Mateo outside Vega Bay Garage!
    this.spawnVehicle('sports', new THREE.Vector3(-44.8, 0.05, 193.5), Math.PI * 0.5, 'parked', 0xd94218);

    // Iconic parked showcase vehicles across districts (plus respawn rides at Hospital & SBPD)
    this.spawnVehicle('hyper', new THREE.Vector3(20, 4.0, -234), 0, 'parked', 0x12bcc2); // Vista Heights Overlook!
    this.spawnVehicle('truck', new THREE.Vector3(172, 0, 128), -Math.PI * 0.5, 'parked', 0x2e6b52); // Port Solaris
    this.spawnVehicle('sedan', new THREE.Vector3(24, 0, 12), Math.PI * 0.5, 'parked', 0x24628c); // Palma Park
    this.spawnVehicle('compact', new THREE.Vector3(-142, 0, 86), Math.PI * 0.5, 'parked', 0xe6ad24); // Solaris MedCenter
    this.spawnVehicle('police', new THREE.Vector3(60, 0, -16), Math.PI, 'parked', 0x131720); // SBPD HQ
    this.spawnVehicle('sports', new THREE.Vector3(-125, 0, -90), 0, 'parked', 0xf2f0eb); // Downtown Plaza

    // 14 Autonomous Traffic Vehicles spread across the road grid
    const classes: VehicleClass[] = ['sedan', 'compact', 'truck', 'sports', 'sedan', 'compact'];
    for (let i = 0; i < 14; i++) {
      const axis: 'NS' | 'EW' = i % 2 === 0 ? 'NS' : 'EW';
      const dir: 1 | -1 = i % 4 < 2 ? 1 : -1;
      const roadCoord = ROAD_COORDS[i % ROAD_COORDS.length];
      const along = -170 + ((i * 53) % 340);
      const laneOffset = 4.4;
      const x = axis === 'NS' ? roadCoord - dir * laneOffset : along;
      const z = axis === 'EW' ? roadCoord + dir * laneOffset : along;
      const yaw = axis === 'NS' ? (dir === 1 ? 0 : Math.PI) : dir === 1 ? Math.PI * 0.5 : -Math.PI * 0.5;
      const cls = classes[i % classes.length];
      const color = TRAFFIC_COLORS[i % TRAFFIC_COLORS.length];
      const v = this.spawnVehicle(cls, new THREE.Vector3(x, 0, z), yaw, 'traffic', color);
      v.aiAxis = axis;
      v.aiDir = dir;
      v.aiRoadCoord = roadCoord;
      v.aiSpeed = 10 + (i % 5) * 1.8;
    }
    void city;
  }

  public spawnVehicle(
    cls: VehicleClass,
    pos: THREE.Vector3,
    yaw: number,
    role: VehicleRole,
    colorHex?: number
  ): Vehicle {
    const spec = VEHICLE_SPECS[cls];
    const mesh = this.assets.cloneModel(spec.modelKey, true);
    const paintColor = colorHex ?? spec.defaultColor;
    const paintMaterials: THREE.MeshStandardMaterial[] = [];
    const headlightMats: THREE.MeshStandardMaterial[] = [];
    let lightbarRed: THREE.MeshStandardMaterial | null = null;
    let lightbarBlue: THREE.MeshStandardMaterial | null = null;

    mesh.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const m = child as THREE.Mesh;
        const mat = m.material as THREE.MeshStandardMaterial;
        if (!mat) return;
        if (mat.name.includes('CarPaint')) {
          mat.color.setHex(paintColor);
          mat.metalness = 0.65;
          mat.roughness = 0.20;
          paintMaterials.push(mat);
        } else if (mat.name.includes('Headlight')) {
          headlightMats.push(mat);
        } else if (mat.name.includes('SirenRed')) {
          lightbarRed = mat;
        } else if (mat.name.includes('SirenBlue')) {
          lightbarBlue = mat;
        }
      }
    });

    mesh.position.copy(pos);
    mesh.rotation.y = yaw;
    this.scene.add(mesh);

    const v: Vehicle = {
      id: `veh_${this.idCounter++}`,
      spec,
      role,
      mesh,
      paintMaterials,
      wheels: {
        fl: mesh.getObjectByName('Wheel_FL') ?? null,
        fr: mesh.getObjectByName('Wheel_FR') ?? null,
        rl: mesh.getObjectByName('Wheel_RL') ?? null,
        rr: mesh.getObjectByName('Wheel_RR') ?? null,
      },
      lightbarRed,
      lightbarBlue,
      headlightMats,
      position: pos.clone(),
      velocity: new THREE.Vector3(),
      yaw,
      vy: 0,
      onGround: true,
      steerAngle: 0,
      wheelSpin: 0,
      bodyPitch: 0,
      bodyRoll: 0,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      nitrous: 100,
      paintColor,
      destroyed: false,
      sirenOn: role === 'police',
      aiAxis: 'NS',
      aiDir: 1,
      aiRoadCoord: 0,
      aiSpeed: 12,
      aiHornCooldown: 0,
      aiPanicTimer: 0,
      airborneStart: null,
      airborneTime: 0,
      launchedFromRampId: null,
    };

    this.vehicles.push(v);
    return v;
  }

  public removeVehicle(v: Vehicle): void {
    this.scene.remove(v.mesh);
    const idx = this.vehicles.indexOf(v);
    if (idx !== -1) this.vehicles.splice(idx, 1);
    if (this.playerVehicle === v) this.playerVehicle = null;
  }

  public repaintVehicle(v: Vehicle, colorHex: number): void {
    v.paintColor = colorHex;
    for (const m of v.paintMaterials) {
      m.color.setHex(colorHex);
    }
  }

  public repairVehicle(v: Vehicle, armorBonus = 0): void {
    v.maxHp = v.spec.maxHp + armorBonus;
    v.hp = v.maxHp;
    v.destroyed = false;
    v.nitrous = 100;
  }

  public findNearestVehicle(pos: THREE.Vector3, maxDist = 5.5): Vehicle | null {
    let best: Vehicle | null = null;
    let bestD = maxDist;
    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      const d = v.position.distanceTo(pos);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  public alertTrafficPanic(origin: THREE.Vector3, radius = 45): void {
    for (const v of this.vehicles) {
      if (v.role === 'traffic' && v.position.distanceTo(origin) < radius) {
        v.aiPanicTimer = 6.0;
      }
    }
  }

  public damageVehicle(v: Vehicle, dmg: number, particles: ParticleSystem, audio: AudioSystem): void {
    if (v.destroyed) return;
    v.hp = Math.max(0, v.hp - dmg);
    if (v.hp <= 0) {
      v.destroyed = true;
      particles.emitExplosion(v.position);
      audio.playExplosion();
      // Char paint dark
      for (const m of v.paintMaterials) m.color.setHex(0x1f1e1d);
      if (this.onVehicleDestroyed) this.onVehicleDestroyed(v);
    }
  }

  public update(
    dt: number,
    elapsed: number,
    input: { throttle: number; steer: number; handbrake: boolean; nitrous: boolean; horn: boolean },
    upgrades: UpgradeState,
    physics: PhysicsWorld,
    city: CityBuilder,
    particles: ParticleSystem,
    audio: AudioSystem,
    playerWorldPos: THREE.Vector3
  ): number {
    let distanceDelta = 0;
    const isNight = city.isNight() || city.weather === 'rain';

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];

      // Update headlight intensity for night/rain
      const hlIntensity = isNight && !v.destroyed ? 5.5 : 0.4;
      for (const m of v.headlightMats) m.emissiveIntensity = hlIntensity;

      // Police roof lightbar alternating red/blue flash!
      if (v.lightbarRed && v.lightbarBlue) {
        if (v.sirenOn && !v.destroyed) {
          const flash = Math.sin(elapsed * 18) > 0;
          v.lightbarRed.emissiveIntensity = flash ? 8.5 : 0.2;
          v.lightbarBlue.emissiveIntensity = flash ? 0.2 : 8.5;
        } else {
          v.lightbarRed.emissiveIntensity = 0.2;
          v.lightbarBlue.emissiveIntensity = 0.2;
        }
      }

      if (v.destroyed) {
        v.velocity.multiplyScalar(Math.max(0, 1 - dt * 3));
        if (Math.random() < dt * 8) {
          particles.emit(
            v.position.clone().add(new THREE.Vector3(0, 1.1, 0)),
            new THREE.Vector3((Math.random() - 0.5) * 1.2, 2.2, (Math.random() - 0.5) * 1.2),
            0x282a2e,
            0.9,
            0.35,
            1.2,
            0.4
          );
        }
        continue;
      }

      // Emit damage smoke/flames when vehicle HP is low
      const hpRatio = v.hp / v.maxHp;
      if (hpRatio < 0.42 && Math.random() < dt * 10) {
        const fwd = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw));
        const hoodPos = v.position.clone().addScaledVector(fwd, 1.6).add(new THREE.Vector3(0, 0.9, 0));
        particles.emit(
          hoodPos,
          new THREE.Vector3((Math.random() - 0.5) * 1.2, 2.6, (Math.random() - 0.5) * 1.2),
          hpRatio < 0.2 ? 0xff6222 : 0x3b3f46,
          0.6,
          0.25,
          0.9,
          0.5
        );
      }

      if (v === this.playerVehicle) {
        const d = this.updatePlayerVehicle(v, dt, input, upgrades, physics, particles, audio);
        distanceDelta += d;
      } else if (v.role === 'traffic') {
        this.updateTrafficAI(v, dt, city, playerWorldPos, audio);
      } else if (v.role === 'racer') {
        this.updateRacerAI(v, dt);
      } else if (v.role === 'parked' || v.role === 'mission') {
        // Gentle brake to rest
        v.velocity.multiplyScalar(Math.max(0, 1 - dt * 4));
      }
      // Note: 'police' vehicles are steered by PoliceSystem before physics integration!

      // Integrate physics for non-player vehicles too (player already integrated inside updatePlayerVehicle)
      if (v !== this.playerVehicle) {
        this.integrateVehicleMotion(v, dt, physics, particles, audio);
      }
    }

    // Vehicle-to-Vehicle Collisions
    for (let i = 0; i < this.vehicles.length; i++) {
      const a = this.vehicles[i];
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const b = this.vehicles[j];
        const dx = b.position.x - a.position.x;
        const dz = b.position.z - a.position.z;
        const minDist = (a.spec.halfWidth + b.spec.halfWidth) * 1.38;
        const distSq = dx * dx + dz * dz;
        if (distSq < minDist * minDist && distSq > 1e-4) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const nz = dz / dist;
          const overlap = minDist - dist;
          const totalMass = a.spec.mass + b.spec.mass;
          a.position.x -= nx * overlap * (b.spec.mass / totalMass);
          a.position.z -= nz * overlap * (b.spec.mass / totalMass);
          b.position.x += nx * overlap * (a.spec.mass / totalMass);
          b.position.z += nz * overlap * (a.spec.mass / totalMass);

          const rvx = b.velocity.x - a.velocity.x;
          const rvz = b.velocity.z - a.velocity.z;
          const relAlong = rvx * nx + rvz * nz;
          if (relAlong < 0) {
            const impulse = -(1.42 * relAlong) / (1 / a.spec.mass + 1 / b.spec.mass);
            a.velocity.x -= (impulse / a.spec.mass) * nx;
            a.velocity.z -= (impulse / a.spec.mass) * nz;
            b.velocity.x += (impulse / b.spec.mass) * nx;
            b.velocity.z += (impulse / b.spec.mass) * nz;

            const impact = Math.abs(relAlong);
            if (impact > 4.5) {
              const mid = a.position.clone().lerp(b.position, 0.5).add(new THREE.Vector3(0, 0.7, 0));
              particles.emitSparks(mid, Math.min(12, Math.floor(impact)));
              if (a === this.playerVehicle || b === this.playerVehicle) {
                audio.playCollision(impact / 22);
              }
              if (impact > 9) {
                const dmg = (impact - 7) * 1.6;
                this.damageVehicle(a, dmg * 0.6, particles, audio);
                this.damageVehicle(b, dmg * 0.6, particles, audio);
              }
              if (this.onVehicleCrash) {
                if (a === this.playerVehicle) this.onVehicleCrash(a, impact, b);
                else if (b === this.playerVehicle) this.onVehicleCrash(b, impact, a);
              }
            }
          }
        }
      }
    }

    return distanceDelta;
  }

  private updatePlayerVehicle(
    v: Vehicle,
    dt: number,
    input: { throttle: number; steer: number; handbrake: boolean; nitrous: boolean; horn: boolean },
    upgrades: UpgradeState,
    physics: PhysicsWorld,
    particles: ParticleSystem,
    audio: AudioSystem
  ): number {
    if (input.horn && v.aiHornCooldown <= 0) {
      audio.playHorn();
      v.aiHornCooldown = 0.5;
    }
    if (v.aiHornCooldown > 0) v.aiHornCooldown -= dt;

    const engineMult = 1 + upgrades.engineLevel * 0.12;
    const handlingMult = 1 + upgrades.handlingLevel * 0.14;
    const maxSpeed = v.spec.maxSpeed * engineMult;
    const accel = v.spec.accel * engineMult;

    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);
    const rightX = Math.cos(v.yaw);
    const rightZ = -Math.sin(v.yaw);

    // Decompose current velocity into forward & lateral components
    let fwdSpeed = v.velocity.x * fwdX + v.velocity.z * fwdZ;
    let latSpeed = v.velocity.x * rightX + v.velocity.z * rightZ;

    // Nitrous boost!
    const canNitrous = input.nitrous && (upgrades.nitrousUnlocked || v.spec.id === 'sports' || v.spec.id === 'hyper') && v.nitrous > 1 && input.throttle > 0;
    let boostMult = 1.0;
    if (canNitrous) {
      v.nitrous = Math.max(0, v.nitrous - 32 * dt);
      boostMult = 1.48;
      const rearPos = v.position.clone().add(new THREE.Vector3(-fwdX * 2.25, 0.45, -fwdZ * 2.25));
      particles.emitNitrous(rearPos, new THREE.Vector3(-fwdX, 0, -fwdZ));
    } else {
      v.nitrous = Math.min(100, v.nitrous + 10 * dt);
    }

    // Longitudinal acceleration / braking / reverse
    let targetPitch = 0;
    if (v.onGround) {
      if (input.throttle > 0) {
        if (fwdSpeed < -1) {
          fwdSpeed += v.spec.brake * dt;
          targetPitch = 0.05;
        } else {
          fwdSpeed += accel * boostMult * input.throttle * dt;
          targetPitch = -0.045 * boostMult;
        }
      } else if (input.throttle < 0) {
        if (fwdSpeed > 1.2) {
          fwdSpeed -= v.spec.brake * dt;
          targetPitch = 0.065;
        } else {
          fwdSpeed += accel * 0.55 * input.throttle * dt;
          targetPitch = 0.03;
        }
      } else {
        // Coasting drag
        fwdSpeed *= Math.max(0, 1 - dt * 1.15);
      }

      if (input.handbrake) {
        fwdSpeed *= Math.max(0, 1 - dt * 2.4);
      }

      const capSpeed = maxSpeed * (canNitrous ? 1.28 : 1.0);
      fwdSpeed = THREE.MathUtils.clamp(fwdSpeed, -maxSpeed * 0.38, capSpeed);

      // Speed-sensitive Steering + Drift feel!
      const speedNorm = Math.min(1, Math.abs(fwdSpeed) / 7.5);
      const highSpeedDamp = 1 / (1 + Math.abs(fwdSpeed) * 0.018);
      const steerDir = fwdSpeed >= -0.2 ? 1 : -1;
      const driftTurnBonus = input.handbrake ? 1.38 : 1.0;
      v.yaw += input.steer * v.spec.turnRate * handlingMult * speedNorm * highSpeedDamp * driftTurnBonus * steerDir * dt;

      // Lateral tire grip (lowers sharply during handbrake drift!)
      const grip = (input.handbrake ? v.spec.driftGrip : v.spec.grip) * handlingMult;
      latSpeed *= Math.max(0, 1 - grip * dt);

      // Drift smoke & tire screech when lateral slip is strong
      if ((Math.abs(latSpeed) > 4.2 || (input.handbrake && Math.abs(fwdSpeed) > 9)) && v.onGround) {
        const rearL = v.position.clone().add(new THREE.Vector3(-fwdX * 1.4 - rightX * 0.85, 0.12, -fwdZ * 1.4 - rightZ * 0.85));
        const rearR = v.position.clone().add(new THREE.Vector3(-fwdX * 1.4 + rightX * 0.85, 0.12, -fwdZ * 1.4 + rightZ * 0.85));
        particles.emitTireSmoke(rearL, 1);
        particles.emitTireSmoke(rearR, 1);
        if (Math.random() < dt * 7) audio.playTireScreech();
      }
    }

    // Reconstruct world velocity
    const nFwdX = Math.sin(v.yaw);
    const nFwdZ = Math.cos(v.yaw);
    const nRightX = Math.cos(v.yaw);
    const nRightZ = -Math.sin(v.yaw);
    v.velocity.x = nFwdX * fwdSpeed + nRightX * latSpeed;
    v.velocity.z = nFwdZ * fwdSpeed + nRightZ * latSpeed;

    // Suspension pitch/roll lean animation
    v.steerAngle = THREE.MathUtils.lerp(v.steerAngle, input.steer * 0.45, Math.min(1, dt * 12));
    v.bodyPitch = THREE.MathUtils.lerp(v.bodyPitch, targetPitch, Math.min(1, dt * 7));
    const targetRoll = -input.steer * Math.min(1, Math.abs(fwdSpeed) / 18) * 0.085;
    v.bodyRoll = THREE.MathUtils.lerp(v.bodyRoll, targetRoll, Math.min(1, dt * 8));

    const prevX = v.position.x;
    const prevZ = v.position.z;
    this.integrateVehicleMotion(v, dt, physics, particles, audio);
    return Math.hypot(v.position.x - prevX, v.position.z - prevZ);
  }

  private integrateVehicleMotion(
    v: Vehicle,
    dt: number,
    physics: PhysicsWorld,
    particles: ParticleSystem,
    audio: AudioSystem
  ): void {
    const prevGround = physics.getGroundHeight(v.position.x, v.position.z);

    v.position.x += v.velocity.x * dt;
    v.position.z += v.velocity.z * dt;
    v.vy -= 22.0 * dt;
    v.position.y += v.vy * dt;

    // Static building/wall collision
    const col = physics.resolveCircle(v.position, v.spec.halfWidth * 1.12, 1.8);
    if (col.hit) {
      const vn = v.velocity.x * col.normalX + v.velocity.z * col.normalZ;
      if (vn < 0) {
        const impact = Math.abs(vn);
        v.velocity.x -= 1.35 * vn * col.normalX;
        v.velocity.z -= 1.35 * vn * col.normalZ;
        v.velocity.multiplyScalar(0.75);
        if (impact > 6.5) {
          particles.emitSparks(v.position.clone().add(new THREE.Vector3(0, 0.7, 0)), 7);
          if (v === this.playerVehicle) {
            audio.playCollision(impact / 24);
            if (impact > 12) this.damageVehicle(v, (impact - 10) * 1.4, particles, audio);
          }
        }
      }
    }

    const g = physics.getGroundHeight(v.position.x, v.position.z);

    // Stunt Ramp Launch detection!
    const horizSpeed = Math.hypot(v.velocity.x, v.velocity.z);
    if (prevGround.onRamp && !g.onRamp && v.onGround && horizSpeed > 12) {
      const slope = prevGround.onRamp.height / prevGround.onRamp.length;
      v.vy = Math.min(16, horizSpeed * slope * 1.45 + 3.2);
      v.onGround = false;
      if (v === this.playerVehicle) {
        v.airborneStart = v.position.clone();
        v.airborneTime = 0;
        v.launchedFromRampId = prevGround.onRamp.id;
      }
    }

    if (v.position.y <= g.y) {
      // Landing check for Stunt Jump!
      if (!v.onGround && v === this.playerVehicle && v.airborneStart && v.launchedFromRampId !== null) {
        const jumpDist = Math.hypot(v.position.x - v.airborneStart.x, v.position.z - v.airborneStart.z);
        if (jumpDist > 15 && v.airborneTime > 0.55 && this.onStuntLanded) {
          this.onStuntLanded(v.launchedFromRampId, jumpDist, v.airborneTime);
        }
        v.airborneStart = null;
        v.launchedFromRampId = null;
      }
      v.position.y = g.y;
      v.vy = 0;
      v.onGround = true;
    } else {
      v.onGround = false;
      if (v.airborneStart) v.airborneTime += dt;
    }

    // Keep vehicles out of deep ocean water
    if (g.inWater && v.position.y < -1.1) {
      v.velocity.multiplyScalar(0.85);
      v.position.z = Math.min(v.position.z, 252);
    }

    // Visual wheel spin & transform sync
    const fwdSpeed = v.velocity.x * Math.sin(v.yaw) + v.velocity.z * Math.cos(v.yaw);
    v.wheelSpin += (fwdSpeed * dt) / 0.38;

    v.mesh.position.copy(v.position);
    v.mesh.rotation.order = 'YXZ';
    v.mesh.rotation.y = v.yaw;
    v.mesh.rotation.x = v.bodyPitch + (g.onRamp ? -0.22 : !v.onGround ? THREE.MathUtils.clamp(-v.vy * 0.03, -0.25, 0.25) : 0);
    v.mesh.rotation.z = v.bodyRoll;

    for (const [key, w] of Object.entries(v.wheels)) {
      if (!w) continue;
      if (key === 'fl' || key === 'fr') {
        w.rotation.order = 'YXZ';
        w.rotation.y = v.steerAngle;
        w.rotation.x = v.wheelSpin;
      } else {
        w.rotation.x = v.wheelSpin;
      }
    }
  }

  private updateTrafficAI(
    v: Vehicle,
    dt: number,
    city: CityBuilder,
    playerPos: THREE.Vector3,
    audio: AudioSystem
  ): void {
    if (v.aiPanicTimer > 0) v.aiPanicTimer -= dt;
    if (v.aiHornCooldown > 0) v.aiHornCooldown -= dt;

    const targetYaw =
      v.aiAxis === 'NS'
        ? v.aiDir === 1
          ? 0
          : Math.PI
        : v.aiDir === 1
          ? Math.PI * 0.5
          : -Math.PI * 0.5;

    let diff = targetYaw - v.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    v.yaw += diff * Math.min(1, dt * 6);

    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);

    let desiredSpeed = v.aiPanicTimer > 0 ? v.aiSpeed * 1.75 : v.aiSpeed;

    // Check traffic light at upcoming intersection (unless panicking!)
    if (v.aiPanicTimer <= 0) {
      for (const coord of ROAD_COORDS) {
        const distToStop =
          v.aiAxis === 'NS'
            ? (coord - v.aiDir * 14 - v.position.z) * v.aiDir
            : (coord - v.aiDir * 14 - v.position.x) * v.aiDir;
        if (distToStop > 0 && distToStop < 11) {
          const isGreen = v.aiAxis === 'NS' ? city.nsGreen : city.ewGreen;
          if (!isGreen) desiredSpeed = 0;
        }
      }
    }

    // Obstacle / forward vehicle braking check
    let blocked = false;
    for (let j = 0; j < this.vehicles.length; j++) {
      const other = this.vehicles[j];
      if (other === v) continue;
      const dx = other.position.x - v.position.x;
      const dz = other.position.z - v.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 13) {
        const dot = (dx * fwdX + dz * fwdZ) / (dist + 1e-4);
        if (dot > 0.82) {
          desiredSpeed = 0;
          blocked = true;
          break;
        }
      }
    }

    // Brake for player walking in street
    const pdx = playerPos.x - v.position.x;
    const pdz = playerPos.z - v.position.z;
    const pdist = Math.hypot(pdx, pdz);
    if (pdist < 10 && (pdx * fwdX + pdz * fwdZ) / (pdist + 1e-4) > 0.84) {
      desiredSpeed = 0;
      if (v.aiHornCooldown <= 0 && pdist < 8) {
        audio.playHorn();
        v.aiHornCooldown = 3.5;
      }
    }
    void blocked;

    // Turn at intersections or map borders (-200..+200)
    const along = v.aiAxis === 'NS' ? v.position.z : v.position.x;
    if (along > 204 && v.aiDir === 1) {
      this.turnTrafficAtEnd(v, 200);
    } else if (along < -204 && v.aiDir === -1) {
      this.turnTrafficAtEnd(v, -200);
    }

    const curSpeed = Math.hypot(v.velocity.x, v.velocity.z);
    const nextSpeed = THREE.MathUtils.lerp(curSpeed, desiredSpeed, Math.min(1, dt * (desiredSpeed === 0 ? 5.5 : 2.5)));
    v.velocity.x = fwdX * nextSpeed;
    v.velocity.z = fwdZ * nextSpeed;
  }

  private turnTrafficAtEnd(v: Vehicle, boundaryCoord: number): void {
    // Smoothly transition onto the perpendicular boulevard at the city edge
    v.aiAxis = v.aiAxis === 'NS' ? 'EW' : 'NS';
    v.aiRoadCoord = boundaryCoord;
    const curPosOnNewAxis = v.aiAxis === 'NS' ? v.position.z : v.position.x;
    v.aiDir = curPosOnNewAxis > 0 ? -1 : 1;
    const laneOffset = 4.4;
    if (v.aiAxis === 'NS') v.position.x = boundaryCoord - v.aiDir * laneOffset;
    else v.position.z = boundaryCoord + v.aiDir * laneOffset;
  }

  private updateRacerAI(v: Vehicle, dt: number): void {
    if (!v.racerWaypoints || v.racerWaypoints.length === 0) return;
    const idx = v.racerWpIndex ?? 0;
    const target = v.racerWaypoints[idx % v.racerWaypoints.length];
    const dx = target.x - v.position.x;
    const dz = target.z - v.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 14) {
      v.racerWpIndex = (idx + 1) % v.racerWaypoints.length;
    }
    const desiredYaw = Math.atan2(dx, dz);
    let diff = desiredYaw - v.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    v.yaw += THREE.MathUtils.clamp(diff, -2.5 * dt, 2.5 * dt);
    v.steerAngle = THREE.MathUtils.clamp(diff, -0.45, 0.45);

    const turnSlow = Math.max(0.55, 1 - Math.abs(diff) * 0.4);
    const targetSpeed = v.spec.maxSpeed * 0.78 * turnSlow;
    const fwdX = Math.sin(v.yaw);
    const fwdZ = Math.cos(v.yaw);
    const curSpd = Math.hypot(v.velocity.x, v.velocity.z);
    const nextSpd = THREE.MathUtils.lerp(curSpd, targetSpeed, Math.min(1, dt * 3.5));
    v.velocity.x = fwdX * nextSpd;
    v.velocity.z = fwdZ * nextSpd;
  }
}
