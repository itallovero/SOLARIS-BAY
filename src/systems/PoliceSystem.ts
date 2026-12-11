import * as THREE from 'three';
import { AudioSystem } from '../engine/AudioSystem';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { NPCManager } from '../entities/NPCManager';
import { Vehicle, VehicleManager } from '../entities/VehicleManager';
import { ROAD_COORDS } from '../world/CityBuilder';

export class PoliceSystem {
  public wantedStars = 0; // 0..5
  public heat = 0; // 0..500
  public isEvading = false;
  public evadeTimer = 0;
  public bustedProgress = 0; // 0..1

  public activeCruisers: Vehicle[] = [];
  private spawnCooldown = 0;

  public onBusted: (() => void) | null = null;
  public onStarsChanged: ((stars: number) => void) | null = null;

  public addHeat(amount: number, audio: AudioSystem): void {
    const prevStars = this.wantedStars;
    this.heat = Math.min(500, this.heat + amount);
    this.wantedStars = Math.min(5, Math.ceil(this.heat / 95));
    this.isEvading = false;
    this.evadeTimer = 0;
    if (this.wantedStars > prevStars) {
      audio.playWantedAlert();
      if (this.onStarsChanged) this.onStarsChanged(this.wantedStars);
    }
  }

  public setStars(stars: number, audio: AudioSystem): void {
    const clamped = Math.max(0, Math.min(5, stars));
    const prev = this.wantedStars;
    this.wantedStars = clamped;
    this.heat = clamped * 95;
    this.isEvading = false;
    this.evadeTimer = 0;
    if (clamped > prev) audio.playWantedAlert();
    if (clamped === 0) this.clearAllUnits();
    if (clamped !== prev && this.onStarsChanged) this.onStarsChanged(clamped);
  }

  public clearWanted(vehicles: VehicleManager, npcs: NPCManager): void {
    this.wantedStars = 0;
    this.heat = 0;
    this.isEvading = false;
    this.evadeTimer = 0;
    this.bustedProgress = 0;
    for (const c of this.activeCruisers) {
      if (c !== vehicles.playerVehicle) {
        vehicles.removeVehicle(c);
      }
    }
    this.activeCruisers = [];
    npcs.removeRole('police');
    if (this.onStarsChanged) this.onStarsChanged(0);
  }

  private clearAllUnits(): void {
    // Handled on next update cleanup if called without refs
  }

  public getNearestPoliceDistance(playerPos: THREE.Vector3): number {
    let minD = 999;
    for (const c of this.activeCruisers) {
      if (c.destroyed) continue;
      const d = c.position.distanceTo(playerPos);
      if (d < minD) minD = d;
    }
    return minD;
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    playerSpeed: number,
    vehicles: VehicleManager,
    npcs: NPCManager,
    physics: PhysicsWorld
  ): void {
    // Clean up destroyed or stolen cruisers from tracking
    this.activeCruisers = this.activeCruisers.filter((c) => !c.destroyed && c !== vehicles.playerVehicle && vehicles.vehicles.includes(c));

    if (this.wantedStars === 0) {
      if (this.activeCruisers.length > 0) {
        for (const c of this.activeCruisers) vehicles.removeVehicle(c);
        this.activeCruisers = [];
      }
      npcs.removeRole('police');
      this.bustedProgress = 0;
      return;
    }

    // Desired number of pursuit interceptors scales with Wanted Stars (1..5)
    const desiredCruisers = Math.min(5, this.wantedStars + (this.wantedStars >= 3 ? 1 : 0));
    this.spawnCooldown -= dt;
    if (this.activeCruisers.length < desiredCruisers && this.spawnCooldown <= 0) {
      this.spawnPursuitCruiser(playerPos, vehicles);
      this.spawnCooldown = 4.5;
    }

    // Spawn foot officers at 2+ stars if close combat
    const currentOfficers = npcs.npcs.filter((n) => n.role === 'police' && n.alive).length;
    if (this.wantedStars >= 2 && currentOfficers < Math.min(4, this.wantedStars) && this.activeCruisers.length > 0) {
      const closest = this.activeCruisers[0];
      if (closest.position.distanceTo(playerPos) < 28 && Math.hypot(closest.velocity.x, closest.velocity.z) < 7) {
        npcs.spawnNPC('police', closest.position.clone().add(new THREE.Vector3(2.4, 0, 0)));
      }
    }

    // Direct every pursuing SBPD Interceptor toward player with predictive steering
    let anyPoliceHasSight = false;
    let closePinningPolice = false;

    for (const cruiser of this.activeCruisers) {
      cruiser.sirenOn = true;
      const dx = playerPos.x - cruiser.position.x;
      const dz = playerPos.z - cruiser.position.z;
      const dist = Math.hypot(dx, dz);

      if (dist < 62) {
        const origin = cruiser.position.clone().add(new THREE.Vector3(0, 1.5, 0));
        const dir = new THREE.Vector3(dx, 0, dz).normalize();
        const los = physics.raycastStatic(origin, dir, dist);
        if (!los.hit || los.dist > dist - 2.5) {
          anyPoliceHasSight = true;
        }
      }

      if (dist < 7.5 && playerSpeed < 2.2) {
        closePinningPolice = true;
      }

      // Despawn & re-stage far behind cruisers
      if (dist > 175) {
        const respawnPos = this.findRoadSpawnNear(playerPos, 68, 95);
        cruiser.position.copy(respawnPos);
        cruiser.velocity.set(0, 0, 0);
        continue;
      }

      const desiredYaw = Math.atan2(dx, dz);
      let diff = desiredYaw - cruiser.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      cruiser.yaw += THREE.MathUtils.clamp(diff, -2.6 * dt, 2.6 * dt);
      cruiser.steerAngle = THREE.MathUtils.clamp(diff, -0.45, 0.45);

      // Aggressive speed scaling by wanted star level
      const basePursuitSpeed = 19 + this.wantedStars * 3.8;
      const targetSpeed = dist > 9 ? basePursuitSpeed * Math.max(0.45, 1 - Math.abs(diff) * 0.38) : 5;
      const fwdX = Math.sin(cruiser.yaw);
      const fwdZ = Math.cos(cruiser.yaw);
      const curSpd = Math.hypot(cruiser.velocity.x, cruiser.velocity.z);
      const nextSpd = THREE.MathUtils.lerp(curSpd, targetSpeed, Math.min(1, dt * 3.2));
      cruiser.velocity.x = fwdX * nextSpd;
      cruiser.velocity.z = fwdZ * nextSpd;
    }

    // Check foot officers LOS too
    for (const n of npcs.npcs) {
      if (n.role === 'police' && n.alive) {
        const d = n.position.distanceTo(playerPos);
        if (d < 40) anyPoliceHasSight = true;
        if (d < 5.5 && playerSpeed < 2.2) closePinningPolice = true;
      }
    }

    // Line-of-Sight Cooldown / Evading phase
    if (anyPoliceHasSight) {
      this.isEvading = false;
      this.evadeTimer = 0;
    } else {
      this.isEvading = true;
      this.evadeTimer += dt;
      const requiredHideTime = 8 + this.wantedStars * 2.5;
      if (this.evadeTimer >= requiredHideTime) {
        this.evadeTimer = 0;
        this.wantedStars = Math.max(0, this.wantedStars - 1);
        this.heat = this.wantedStars * 80;
        if (this.wantedStars === 0) {
          this.clearWanted(vehicles, npcs);
        } else if (this.onStarsChanged) {
          this.onStarsChanged(this.wantedStars);
        }
      }
    }

    // Busted meter if pinned down at low speed right next to SBPD
    if (closePinningPolice) {
      this.bustedProgress += dt / 3.5;
      if (this.bustedProgress >= 1) {
        this.bustedProgress = 0;
        this.clearWanted(vehicles, npcs);
        if (this.onBusted) this.onBusted();
      }
    } else {
      this.bustedProgress = Math.max(0, this.bustedProgress - dt * 0.7);
    }
  }

  private spawnPursuitCruiser(playerPos: THREE.Vector3, vehicles: VehicleManager): void {
    const spawnPos = this.findRoadSpawnNear(playerPos, 65, 105);
    const yaw = Math.atan2(playerPos.x - spawnPos.x, playerPos.z - spawnPos.z);
    const cruiser = vehicles.spawnVehicle('police', spawnPos, yaw, 'police', 0x131720);
    cruiser.sirenOn = true;
    this.activeCruisers.push(cruiser);
  }

  private findRoadSpawnNear(playerPos: THREE.Vector3, minDist: number, maxDist: number): THREE.Vector3 {
    for (let attempt = 0; attempt < 16; attempt++) {
      const useNS = Math.random() < 0.5;
      const coord = ROAD_COORDS[Math.floor(Math.random() * ROAD_COORDS.length)];
      const along = -190 + Math.random() * 380;
      const x = useNS ? coord : along;
      const z = useNS ? along : coord;
      const d = Math.hypot(x - playerPos.x, z - playerPos.z);
      if (d >= minDist && d <= maxDist) {
        return new THREE.Vector3(x, 0.1, z);
      }
    }
    return new THREE.Vector3(0, 0.1, 0);
  }
}
