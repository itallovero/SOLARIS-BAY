import * as THREE from 'three';
import { AudioSystem } from '../engine/AudioSystem';
import { Vehicle, VehicleManager } from '../entities/VehicleManager';
import { VEHICLE_SPECS, VehicleClass } from '../types';
import { CityBuilder } from '../world/CityBuilder';
import { NPCManager } from '../entities/NPCManager';
import { PoliceSystem } from './PoliceSystem';
import { SaveSystem } from './SaveSystem';

export interface PaintOption {
  name: string;
  hex: number;
  css: string;
  cost: number;
}

export const GARAGE_PAINTS: PaintOption[] = [
  { name: 'Solaris Flame', hex: 0xd94218, css: '#d94218', cost: 250 },
  { name: 'Bay Turquoise', hex: 0x12bcc2, css: '#12bcc2', cost: 250 },
  { name: 'Midnight Onyx', hex: 0x1a1e26, css: '#1a1e26', cost: 250 },
  { name: 'Sunset Gold', hex: 0xe6ad24, css: '#e6ad24', cost: 300 },
  { name: 'Riviera Pearl', hex: 0xebe8e0, css: '#ebe8e0', cost: 300 },
  { name: 'Crimson Syndicate', hex: 0xb81d34, css: '#b81d34', cost: 350 },
  { name: 'Emerald Coast', hex: 0x1f805e, css: '#1f805e', cost: 300 },
  { name: 'Cobalt Turbo', hex: 0x1c57b8, css: '#1c57b8', cost: 300 },
];

export class GarageSystem {
  public isOpen = false;
  public orbitAngle = 0.7;
  public activeVehicle: Vehicle | null = null;

  public open(
    vehicles: VehicleManager,
    city: CityBuilder,
    police: PoliceSystem,
    npcs: NPCManager,
    audio: AudioSystem
  ): boolean {
    if (!vehicles.playerVehicle) return false;
    this.isOpen = true;
    this.activeVehicle = vehicles.playerVehicle;
    // Center vehicle neatly on the Vega Bay Garage showcase pad!
    this.activeVehicle.position.set(city.garagePos.x, 0.28, city.garagePos.z + 0.5);
    this.activeVehicle.velocity.set(0, 0, 0);
    this.activeVehicle.yaw = Math.PI * 0.12;
    this.activeVehicle.mesh.position.copy(this.activeVehicle.position);
    this.activeVehicle.mesh.rotation.set(0, this.activeVehicle.yaw, 0);

    // Entering Vega Bay Garage automatically cools down Wanted heat!
    if (police.wantedStars > 0) {
      police.clearWanted(vehicles, npcs);
    }
    audio.playUIClick();
    return true;
  }

  public close(city: CityBuilder, audio: AudioSystem): void {
    if (!this.isOpen) return;
    if (this.activeVehicle) {
      // Position facing smoothly out the open bay toward the boulevard
      this.activeVehicle.position.set(city.garagePos.x, 0.15, city.garagePos.z + 10.5);
      this.activeVehicle.yaw = 0;
      this.activeVehicle.velocity.set(0, 0, 0);
      this.activeVehicle.mesh.position.copy(this.activeVehicle.position);
      this.activeVehicle.mesh.rotation.set(0, 0, 0);
    }
    this.isOpen = false;
    this.activeVehicle = null;
    audio.playUIClick();
  }

  public applyPaint(
    paint: PaintOption,
    vehicles: VehicleManager,
    save: SaveSystem,
    audio: AudioSystem
  ): boolean {
    if (!this.activeVehicle || save.data.cash < paint.cost) return false;
    save.data.cash -= paint.cost;
    save.data.garagePaintColor = paint.hex;
    vehicles.repaintVehicle(this.activeVehicle, paint.hex);
    save.save();
    audio.playCashChime();
    return true;
  }

  public repairAndArmor(vehicles: VehicleManager, save: SaveSystem, audio: AudioSystem): boolean {
    const cost = 200;
    if (!this.activeVehicle || save.data.cash < cost) return false;
    save.data.cash -= cost;
    vehicles.repairVehicle(this.activeVehicle, save.data.upgrades.armorLevel * 35);
    save.save();
    audio.playCashChime();
    return true;
  }

  public buyUpgrade(
    kind: 'engine' | 'handling' | 'armor' | 'nitrous',
    vehicles: VehicleManager,
    save: SaveSystem,
    audio: AudioSystem
  ): boolean {
    const u = save.data.upgrades;
    if (kind === 'nitrous') {
      if (u.nitrousUnlocked || save.data.cash < 1200) return false;
      save.data.cash -= 1200;
      u.nitrousUnlocked = true;
    } else if (kind === 'engine') {
      if (u.engineLevel >= 3) return false;
      const cost = 750 * (u.engineLevel + 1);
      if (save.data.cash < cost) return false;
      save.data.cash -= cost;
      u.engineLevel++;
    } else if (kind === 'handling') {
      if (u.handlingLevel >= 3) return false;
      const cost = 650 * (u.handlingLevel + 1);
      if (save.data.cash < cost) return false;
      save.data.cash -= cost;
      u.handlingLevel++;
    } else if (kind === 'armor') {
      if (u.armorLevel >= 3) return false;
      const cost = 700 * (u.armorLevel + 1);
      if (save.data.cash < cost) return false;
      save.data.cash -= cost;
      u.armorLevel++;
      if (this.activeVehicle) vehicles.repairVehicle(this.activeVehicle, u.armorLevel * 35);
    }
    save.save();
    audio.playCashChime();
    return true;
  }

  public selectOrBuyVehicle(
    cls: VehicleClass,
    vehicles: VehicleManager,
    city: CityBuilder,
    save: SaveSystem,
    audio: AudioSystem
  ): boolean {
    const spec = VEHICLE_SPECS[cls];
    const unlocked = save.data.unlockedVehicles.includes(cls);
    if (!unlocked) {
      if (save.data.cash < spec.unlockCost) return false;
      save.data.cash -= spec.unlockCost;
      save.data.unlockedVehicles.push(cls);
    }

    // Swap player's active vehicle in the showroom bay!
    if (this.activeVehicle) {
      vehicles.removeVehicle(this.activeVehicle);
    }
    const spawned = vehicles.spawnVehicle(
      cls,
      new THREE.Vector3(city.garagePos.x, 0.28, city.garagePos.z + 0.5),
      Math.PI * 0.12,
      'player',
      save.data.garagePaintColor
    );
    vehicles.repairVehicle(spawned, save.data.upgrades.armorLevel * 35);
    vehicles.playerVehicle = spawned;
    this.activeVehicle = spawned;
    save.save();
    audio.playCashChime();
    return true;
  }

  public updateCamera(dt: number, camera: THREE.PerspectiveCamera, city: CityBuilder): void {
    this.orbitAngle += dt * 0.36;
    const center = new THREE.Vector3(city.garagePos.x, 1.15, city.garagePos.z + 0.5);
    camera.position.set(
      center.x + Math.sin(this.orbitAngle) * 6.4,
      center.y + 1.85,
      center.z + Math.cos(this.orbitAngle) * 6.4
    );
    camera.lookAt(center);
  }
}
