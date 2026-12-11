import * as THREE from 'three';
import { AssetLoader } from '../engine/AssetLoader';
import { AudioSystem } from '../engine/AudioSystem';
import { ParticleSystem } from '../engine/ParticleSystem';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { WeaponType } from '../types';

export interface HumanoidRig {
  root: THREE.Group;
  hips: THREE.Object3D | null;
  torso: THREE.Object3D | null;
  head: THREE.Object3D | null;
  armL: THREE.Object3D | null;
  armR: THREE.Object3D | null;
  legL: THREE.Object3D | null;
  legR: THREE.Object3D | null;
  weaponMesh: THREE.Group;
}

export function createHumanoidRig(
  assets: AssetLoader,
  palette: { jacket: number; shirt: number; pants: number; skin: number; hair: number }
): HumanoidRig {
  const root = assets.cloneModel('character_human', true);
  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      const m = child as THREE.Mesh;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!mat || !mat.name) return;
      if (mat.name.includes('JacketMat')) mat.color.setHex(palette.jacket);
      else if (mat.name.includes('ShirtMat')) mat.color.setHex(palette.shirt);
      else if (mat.name.includes('PantsMat')) mat.color.setHex(palette.pants);
      else if (mat.name.includes('SkinMat')) mat.color.setHex(palette.skin);
      else if (mat.name.includes('HairMat')) mat.color.setHex(palette.hair);
    }
  });

  const hips = root.getObjectByName('Hips') ?? null;
  const torso = root.getObjectByName('Torso') ?? null;
  const head = root.getObjectByName('Head') ?? null;
  const armL = root.getObjectByName('Arm_L') ?? null;
  const armR = root.getObjectByName('Arm_R') ?? null;
  const legL = root.getObjectByName('Leg_L') ?? null;
  const legR = root.getObjectByName('Leg_R') ?? null;

  // Stylized compact weapon attached to Right Hand
  const weaponMesh = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.08, 0.14, 0.36),
    new THREE.MeshStandardMaterial({ color: 0x1e242c, metalness: 0.75, roughness: 0.3 })
  );
  body.position.set(0, -0.52, 0.16);
  const muzzleAccent = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.05, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x26f0df, emissive: 0x26f0df, emissiveIntensity: 2.0 })
  );
  muzzleAccent.position.set(0, -0.49, 0.24);
  weaponMesh.add(body, muzzleAccent);
  weaponMesh.visible = false;
  if (armR) armR.add(weaponMesh);

  return { root, hips, torso, head, armL, armR, legL, legR, weaponMesh };
}

export class PlayerController {
  public rig: HumanoidRig;
  public position = new THREE.Vector3(-48, 0, 194);
  public velocity = new THREE.Vector3();
  public yaw = Math.PI;
  public onGround = true;

  public health = 100;
  public maxHealth = 100;
  public armor = 50;
  public maxArmor = 100;

  public weapon: WeaponType = 'pistol';
  public ammo = 120;
  public fireCooldown = 0;
  public attackAnimTimer = 0;
  public isAiming = false;
  public inVehicle = false;
  public respawnTimer = 0;

  private walkCycle = 0;
  private stepTimer = 0;

  constructor(scene: THREE.Scene, assets: AssetLoader, spawnPos: THREE.Vector3) {
    // Mateo Vega signature look: Deep coastal teal-navy leather jacket, warm cream tee, charcoal jeans
    this.rig = createHumanoidRig(assets, {
      jacket: 0x1b4b5a,
      shirt: 0xf4e8d4,
      pants: 0x22262e,
      skin: 0xd09872,
      hair: 0x1a130e,
    });
    this.position.copy(spawnPos);
    this.rig.root.position.copy(this.position);
    scene.add(this.rig.root);
  }

  public setWeapon(w: WeaponType): void {
    this.weapon = w;
    this.rig.weaponMesh.visible = !this.inVehicle && w !== 'fists';
    if (w === 'smg') {
      this.rig.weaponMesh.scale.set(1.15, 1.15, 1.55);
    } else {
      this.rig.weaponMesh.scale.set(1, 1, 1);
    }
  }

  public setInVehicle(driving: boolean): void {
    this.inVehicle = driving;
    this.rig.root.visible = !driving;
    this.rig.weaponMesh.visible = !driving && this.weapon !== 'fists';
  }

  public applyDamage(amount: number): boolean {
    if (this.respawnTimer > 0) return false;
    let rem = amount;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, rem * 0.65);
      this.armor = Math.max(0, this.armor - absorbed);
      rem -= absorbed;
    }
    this.health = Math.max(0, this.health - rem);
    return this.health <= 0;
  }

  public heal(hp: number, arm = 0): void {
    this.health = Math.min(this.maxHealth, this.health + hp);
    this.armor = Math.min(this.maxArmor, this.armor + arm);
  }

  public respawnAt(pos: THREE.Vector3): void {
    this.position.copy(pos);
    this.velocity.set(0, 0, 0);
    this.health = this.maxHealth;
    this.armor = Math.max(this.armor, 25);
    this.respawnTimer = 0;
    this.setInVehicle(false);
    this.rig.root.position.copy(this.position);
  }

  public update(
    dt: number,
    input: { forward: number; right: number; sprint: boolean; jump: boolean; aim: boolean },
    cameraYaw: number,
    physics: PhysicsWorld,
    audio: AudioSystem
  ): void {
    if (this.inVehicle) return;
    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.attackAnimTimer > 0) this.attackAnimTimer -= dt;
    this.isAiming = input.aim;

    // Compute camera-relative movement vector
    const fwdX = -Math.sin(cameraYaw);
    const fwdZ = -Math.cos(cameraYaw);
    const rightX = Math.cos(cameraYaw);
    const rightZ = -Math.sin(cameraYaw);

    let moveX = fwdX * input.forward + rightX * input.right;
    let moveZ = fwdZ * input.forward + rightZ * input.right;
    const moveMag = Math.hypot(moveX, moveZ);

    const maxSpeed = input.sprint && !this.isAiming ? 9.8 : this.isAiming ? 3.8 : 5.6;
    if (moveMag > 0.01) {
      moveX /= moveMag;
      moveZ /= moveMag;
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, moveX * maxSpeed, Math.min(1, dt * 14));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, moveZ * maxSpeed, Math.min(1, dt * 14));

      // Smoothly face movement direction (or camera aim direction when aiming)
      const targetYaw = this.isAiming ? cameraYaw + Math.PI : Math.atan2(moveX, moveZ);
      let diff = targetYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      this.yaw += diff * Math.min(1, dt * 13);
    } else {
      this.velocity.x = THREE.MathUtils.lerp(this.velocity.x, 0, Math.min(1, dt * 14));
      this.velocity.z = THREE.MathUtils.lerp(this.velocity.z, 0, Math.min(1, dt * 14));
      if (this.isAiming) {
        const targetYaw = cameraYaw + Math.PI;
        let diff = targetYaw - this.yaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.yaw += diff * Math.min(1, dt * 16);
      }
    }

    // Jump & Gravity
    if (input.jump && this.onGround) {
      this.velocity.y = 8.4;
      this.onGround = false;
    }
    this.velocity.y -= 22.0 * dt;

    this.position.x += this.velocity.x * dt;
    this.position.z += this.velocity.z * dt;
    this.position.y += this.velocity.y * dt;

    // Collide against buildings/walls/props
    physics.resolveCircle(this.position, 0.45, 1.85);

    // Ground elevation & shallow water wading
    const g = physics.getGroundHeight(this.position.x, this.position.z);
    if (this.position.y <= g.y) {
      this.position.y = g.y;
      this.velocity.y = 0;
      this.onGround = true;
    } else {
      this.onGround = false;
    }

    // Prevent wading too deep into ocean
    if (g.inWater && this.position.y < -1.15) {
      this.position.z = Math.min(this.position.z, 254);
    }

    this.rig.root.position.copy(this.position);
    this.rig.root.rotation.y = this.yaw;

    // Procedural Articulated Limb Animation
    const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
    if (horizSpeed > 0.35 && this.onGround) {
      const freq = input.sprint ? 12.5 : 8.5;
      this.walkCycle += dt * freq;
      this.stepTimer += dt * (input.sprint ? 2.8 : 1.9);
      if (this.stepTimer >= 1) {
        this.stepTimer = 0;
        audio.playFootstep();
      }
      const swing = Math.sin(this.walkCycle) * (input.sprint ? 0.85 : 0.55);
      if (this.rig.legL) this.rig.legL.rotation.x = swing;
      if (this.rig.legR) this.rig.legR.rotation.x = -swing;
      if (this.rig.armL) this.rig.armL.rotation.x = -swing * 0.75;
      if (this.rig.armR && !this.isAiming && this.attackAnimTimer <= 0) {
        this.rig.armR.rotation.x = swing * 0.75;
      }
      if (this.rig.hips) this.rig.hips.position.y = 0.92 + Math.abs(Math.cos(this.walkCycle)) * 0.05;
    } else if (!this.onGround) {
      if (this.rig.legL) this.rig.legL.rotation.x = -0.35;
      if (this.rig.legR) this.rig.legR.rotation.x = 0.35;
    } else {
      // Idle smooth return + breathing bob
      for (const limb of [this.rig.legL, this.rig.legR, this.rig.armL]) {
        if (limb) limb.rotation.x = THREE.MathUtils.lerp(limb.rotation.x, 0, dt * 10);
      }
      if (this.rig.armR && !this.isAiming && this.attackAnimTimer <= 0) {
        this.rig.armR.rotation.x = THREE.MathUtils.lerp(this.rig.armR.rotation.x, 0, dt * 10);
      }
      if (this.rig.hips) this.rig.hips.position.y = 0.92 + Math.sin(performance.now() * 0.003) * 0.015;
    }

    // Aim / Combat arm pose
    if (this.rig.armR) {
      if (this.isAiming && this.weapon !== 'fists') {
        this.rig.armR.rotation.x = -Math.PI * 0.48 - (this.attackAnimTimer > 0 ? 0.22 : 0);
      } else if (this.attackAnimTimer > 0) {
        this.rig.armR.rotation.x = -Math.PI * 0.62;
      }
    }
  }

  public tryFire(
    cameraPos: THREE.Vector3,
    cameraDir: THREE.Vector3,
    physics: PhysicsWorld,
    particles: ParticleSystem,
    audio: AudioSystem
  ): { fired: boolean; origin: THREE.Vector3; hitPoint: THREE.Vector3; dir: THREE.Vector3; damage: number; range: number } | null {
    if (this.inVehicle || this.fireCooldown > 0) return null;

    if (this.weapon === 'fists') {
      this.fireCooldown = 0.38;
      this.attackAnimTimer = 0.22;
      audio.playPunch();
      const dir = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)).normalize();
      const origin = this.position.clone().add(new THREE.Vector3(0, 1.35, 0));
      return {
        fired: true,
        origin,
        hitPoint: origin.clone().addScaledVector(dir, 2.3),
        dir,
        damage: 28,
        range: 2.3,
      };
    }

    if (this.ammo <= 0) return null;
    this.ammo--;
    const isSmg = this.weapon === 'smg';
    this.fireCooldown = isSmg ? 0.11 : 0.30;
    this.attackAnimTimer = 0.14;
    audio.playGunshot(!isSmg);

    // Face camera look direction when firing
    this.yaw = Math.atan2(cameraDir.x, cameraDir.z);

    const origin = this.position.clone().add(new THREE.Vector3(0, 1.48, 0));
    // Slight realistic spread for SMG
    const dir = cameraDir.clone();
    if (isSmg) {
      dir.x += (Math.random() - 0.5) * 0.04;
      dir.y += (Math.random() - 0.5) * 0.03;
      dir.z += (Math.random() - 0.5) * 0.04;
      dir.normalize();
    }

    const staticHit = physics.raycastStatic(origin, dir, 75);
    const hitPoint = staticHit.point;
    particles.emitTracer(origin, hitPoint, isSmg ? 0x62f6ff : 0xffe484);
    if (staticHit.hit) particles.emitSparks(hitPoint, 5);

    return {
      fired: true,
      origin,
      hitPoint,
      dir,
      damage: isSmg ? 18 : 34,
      range: staticHit.dist,
    };
  }
}
