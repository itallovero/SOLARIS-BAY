import * as THREE from 'three';
import { AABBCollider, RampVolume } from '../types';

const CELL_SIZE = 24;

export class PhysicsWorld {
  private grid = new Map<string, AABBCollider[]>();
  public allColliders: AABBCollider[] = [];
  public ramps: RampVolume[] = [];

  // Playable land bounds (island / coastal city footprint)
  public readonly worldMinX = -320;
  public readonly worldMaxX = 320;
  public readonly worldMinZ = -310;
  public readonly worldMaxZ = 330; // south beach + marina extends to +320

  private key(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  public addBox(collider: AABBCollider): void {
    this.allColliders.push(collider);
    const minCX = Math.floor(collider.minX / CELL_SIZE);
    const maxCX = Math.floor(collider.maxX / CELL_SIZE);
    const minCZ = Math.floor(collider.minZ / CELL_SIZE);
    const maxCZ = Math.floor(collider.maxZ / CELL_SIZE);
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const k = this.key(cx, cz);
        let list = this.grid.get(k);
        if (!list) {
          list = [];
          this.grid.set(k, list);
        }
        list.push(collider);
      }
    }
  }

  public addRamp(ramp: RampVolume): void {
    this.ramps.push(ramp);
  }

  public queryArea(x: number, z: number, radius: number): AABBCollider[] {
    const minCX = Math.floor((x - radius) / CELL_SIZE);
    const maxCX = Math.floor((x + radius) / CELL_SIZE);
    const minCZ = Math.floor((z - radius) / CELL_SIZE);
    const maxCZ = Math.floor((z + radius) / CELL_SIZE);
    const seen = new Set<AABBCollider>();
    for (let cx = minCX; cx <= maxCX; cx++) {
      for (let cz = minCZ; cz <= maxCZ; cz++) {
        const list = this.grid.get(this.key(cx, cz));
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          seen.add(list[i]);
        }
      }
    }
    return Array.from(seen);
  }

  /**
   * Computes ground elevation at (x, z), including Vista Heights gentle hill,
   * Playa Solaris beach slope, marina pier deck, and stunt ramps!
   */
  public getGroundHeight(x: number, z: number): { y: number; onRamp: RampVolume | null; inWater: boolean } {
    let baseY = 0;
    let inWater = false;

    // Marina Pier walkway extending south over ocean: X in [-18, 18], Z in [242, 330]
    const onPier = Math.abs(x) <= 13 && z >= 236 && z <= 328;

    // South beach slope into ocean (Z > 228)
    if (z > 228) {
      if (onPier) {
        baseY = 1.15;
      } else {
        const t = Math.min(1, (z - 228) / 48);
        baseY = -t * 2.2;
        if (baseY < -1.1) inWater = true;
      }
    } else if (z < -215) {
      // Vista Heights gentle terraced overlook north of road Z=-200
      const t = Math.min(1, (-215 - z) / 85);
      baseY = t * 6.5;
    }

    // Outer ocean boundary dropoff on West, East, North edges
    if (x < -290 || x > 290 || z < -295) {
      const edgeDist = Math.max(
        Math.max(0, -290 - x),
        Math.max(0, x - 290),
        Math.max(0, -295 - z)
      );
      baseY = Math.min(baseY, -Math.min(2.5, edgeDist * 0.14));
      if (baseY < -1.1) inWater = true;
    }

    // Check Stunt Ramps
    let onRamp: RampVolume | null = null;
    for (let i = 0; i < this.ramps.length; i++) {
      const r = this.ramps[i];
      const dx = x - r.x;
      const dz = z - r.z;
      const cos = Math.cos(-r.yaw);
      const sin = Math.sin(-r.yaw);
      const lx = dx * cos - dz * sin;
      const lz = dx * sin + dz * cos;
      if (Math.abs(lx) <= r.width * 0.5 && Math.abs(lz) <= r.length * 0.5) {
        // Climb along +lz from -length/2 to +length/2
        const progress = (lz + r.length * 0.5) / r.length;
        const rampY = baseY + progress * r.height;
        if (rampY > baseY) {
          baseY = rampY;
          onRamp = r;
        }
      }
    }

    return { y: baseY, onRamp, inWater };
  }

  /**
   * Resolves horizontal circle collision against static AABBs with smooth wall sliding.
   * Returns collision normal and penetration if hit.
   */
  public resolveCircle(
    pos: THREE.Vector3,
    radius: number,
    entityHeight = 1.8
  ): { hit: boolean; normalX: number; normalZ: number; collider: AABBCollider | null } {
    const nearby = this.queryArea(pos.x, pos.z, radius + 1.0);
    let hit = false;
    let nx = 0;
    let nz = 0;
    let hitCollider: AABBCollider | null = null;

    for (let i = 0; i < nearby.length; i++) {
      const b = nearby[i];
      // Vertical overlap test
      if (pos.y + entityHeight <= b.minY + 0.15 || pos.y >= b.maxY - 0.15) continue;

      const closestX = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      const dx = pos.x - closestX;
      const dz = pos.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        hit = true;
        hitCollider = b;
        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          const overlap = radius - dist;
          const cx = dx / dist;
          const cz = dz / dist;
          pos.x += cx * overlap;
          pos.z += cz * overlap;
          nx = cx;
          nz = cz;
        } else {
          // Center inside AABB — push out along shallowest axis
          const penL = Math.abs(pos.x - b.minX);
          const penR = Math.abs(b.maxX - pos.x);
          const penT = Math.abs(pos.z - b.minZ);
          const penB = Math.abs(b.maxZ - pos.z);
          const minPen = Math.min(penL, penR, penT, penB);
          if (minPen === penL) {
            pos.x = b.minX - radius;
            nx = -1;
            nz = 0;
          } else if (minPen === penR) {
            pos.x = b.maxX + radius;
            nx = 1;
            nz = 0;
          } else if (minPen === penT) {
            pos.z = b.minZ - radius;
            nx = 0;
            nz = -1;
          } else {
            pos.z = b.maxZ + radius;
            nx = 0;
            nz = 1;
          }
        }
      }
    }

    // Clamp to outer navigable bay limits (prevent driving infinitely into deep ocean)
    const maxPlayX = 294;
    const minPlayZ = -286;
    const maxPlayZ = 326;
    if (pos.x < -maxPlayX) {
      pos.x = -maxPlayX;
      hit = true;
      nx = 1;
    } else if (pos.x > maxPlayX) {
      pos.x = maxPlayX;
      hit = true;
      nx = -1;
    }
    if (pos.z < minPlayZ) {
      pos.z = minPlayZ;
      hit = true;
      nz = 1;
    } else if (pos.z > maxPlayZ) {
      pos.z = maxPlayZ;
      hit = true;
      nz = -1;
    }

    return { hit, normalX: nx, normalZ: nz, collider: hitCollider };
  }

  /**
   * Fast horizontal raycast against static building AABBs (used for bullets & police Line-of-Sight).
   */
  public raycastStatic(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { hit: boolean; dist: number; point: THREE.Vector3 } {
    const steps = Math.ceil(maxDist / 12);
    const checked = new Set<AABBCollider>();
    let bestT = maxDist;
    let didHit = false;

    const invX = Math.abs(dir.x) > 1e-6 ? 1 / dir.x : 1e9;
    const invY = Math.abs(dir.y) > 1e-6 ? 1 / dir.y : 1e9;
    const invZ = Math.abs(dir.z) > 1e-6 ? 1 / dir.z : 1e9;

    for (let s = 0; s <= steps; s++) {
      const sampleDist = Math.min(maxDist, s * 12);
      const sx = origin.x + dir.x * sampleDist;
      const sz = origin.z + dir.z * sampleDist;
      const list = this.queryArea(sx, sz, 10);
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (checked.has(b)) continue;
        checked.add(b);
        const t1 = (b.minX - origin.x) * invX;
        const t2 = (b.maxX - origin.x) * invX;
        const t3 = (b.minY - origin.y) * invY;
        const t4 = (b.maxY - origin.y) * invY;
        const t5 = (b.minZ - origin.z) * invZ;
        const t6 = (b.maxZ - origin.z) * invZ;
        const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
        const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));
        if (tmax >= 0 && tmin <= tmax && tmin >= 0 && tmin < bestT) {
          bestT = tmin;
          didHit = true;
        }
      }
      if (didHit && bestT < sampleDist) break;
    }

    return {
      hit: didHit,
      dist: bestT,
      point: origin.clone().addScaledVector(dir, bestT),
    };
  }
}
