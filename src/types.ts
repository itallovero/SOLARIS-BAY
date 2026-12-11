import * as THREE from 'three';

export type VehicleClass = 'sports' | 'sedan' | 'police' | 'truck' | 'compact' | 'hyper';

export type WeatherType = 'clear' | 'sunset' | 'rain';

export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export type CameraMode = 'third_person' | 'wide' | 'hood' | 'cinematic';

export type WeaponType = 'fists' | 'pistol' | 'smg';

export type DistrictId =
  | 'playa_solaris'
  | 'downtown'
  | 'old_quarter'
  | 'palma_park'
  | 'port_solaris'
  | 'vista_heights';

export interface DistrictInfo {
  id: DistrictId;
  name: string;
  subtitle: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export interface VehicleSpec {
  id: VehicleClass;
  name: string;
  modelKey: string;
  maxSpeed: number; // m/s
  accel: number;
  brake: number;
  turnRate: number;
  grip: number;
  driftGrip: number;
  mass: number;
  maxHp: number;
  halfWidth: number;
  halfLength: number;
  defaultColor: number;
  unlockCost: number;
  enginePitchBase: number;
}

export const VEHICLE_SPECS: Record<VehicleClass, VehicleSpec> = {
  sports: {
    id: 'sports',
    name: 'Vega GT-R',
    modelKey: 'car_sports',
    maxSpeed: 41,
    accel: 24,
    brake: 34,
    turnRate: 2.35,
    grip: 7.5,
    driftGrip: 2.1,
    mass: 1.45,
    maxHp: 130,
    halfWidth: 1.0,
    halfLength: 2.3,
    defaultColor: 0xd94218,
    unlockCost: 0,
    enginePitchBase: 72,
  },
  sedan: {
    id: 'sedan',
    name: 'Solara Cruiser',
    modelKey: 'car_sedan',
    maxSpeed: 31,
    accel: 14,
    brake: 26,
    turnRate: 2.15,
    grip: 7.2,
    driftGrip: 2.5,
    mass: 1.6,
    maxHp: 140,
    halfWidth: 0.98,
    halfLength: 2.38,
    defaultColor: 0x24628c,
    unlockCost: 1500,
    enginePitchBase: 58,
  },
  police: {
    id: 'police',
    name: 'SBPD Interceptor',
    modelKey: 'car_police',
    maxSpeed: 40,
    accel: 20,
    brake: 34,
    turnRate: 2.4,
    grip: 8.2,
    driftGrip: 2.6,
    mass: 1.8,
    maxHp: 180,
    halfWidth: 1.02,
    halfLength: 2.44,
    defaultColor: 0x131720,
    unlockCost: 999999,
    enginePitchBase: 66,
  },
  truck: {
    id: 'truck',
    name: 'Baya Hauler',
    modelKey: 'car_truck',
    maxSpeed: 28,
    accel: 12.5,
    brake: 24,
    turnRate: 1.85,
    grip: 6.8,
    driftGrip: 2.8,
    mass: 2.5,
    maxHp: 220,
    halfWidth: 1.1,
    halfLength: 2.62,
    defaultColor: 0x2e6b52,
    unlockCost: 2200,
    enginePitchBase: 46,
  },
  compact: {
    id: 'compact',
    name: 'Veloce Hatch',
    modelKey: 'car_compact',
    maxSpeed: 33,
    accel: 16.5,
    brake: 29,
    turnRate: 2.65,
    grip: 8.4,
    driftGrip: 2.4,
    mass: 1.1,
    maxHp: 110,
    halfWidth: 0.92,
    halfLength: 1.95,
    defaultColor: 0xe6ad24,
    unlockCost: 1000,
    enginePitchBase: 82,
  },
  hyper: {
    id: 'hyper',
    name: 'Apex Hyper',
    modelKey: 'car_hyper',
    maxSpeed: 48,
    accel: 25,
    brake: 38,
    turnRate: 2.55,
    grip: 9.0,
    driftGrip: 2.0,
    mass: 1.35,
    maxHp: 145,
    halfWidth: 1.06,
    halfLength: 2.36,
    defaultColor: 0x12bcc2,
    unlockCost: 6500,
    enginePitchBase: 92,
  },
};

export interface GameSettings {
  quality: QualityPreset;
  bloom: boolean;
  masterVolume: number;
  sfxVolume: number;
  radioVolume: number;
  mouseSensitivity: number;
  invertY: boolean;
}

export interface UpgradeState {
  engineLevel: number; // 0..3
  handlingLevel: number; // 0..3
  armorLevel: number; // 0..3
  nitrousUnlocked: boolean;
}

export interface SaveData {
  version: number;
  cash: number;
  rep: number;
  completedMissions: string[];
  collectedRelics: number[];
  completedStunts: number[];
  unlockedVehicles: VehicleClass[];
  upgrades: UpgradeState;
  garagePaintColor: number;
  stats: {
    distanceDriven: number;
    stuntsLanded: number;
    missionsDone: number;
    sideJobsDone: number;
  };
  settings: GameSettings;
}

export interface AABBCollider {
  id: string;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  kind: 'building' | 'prop' | 'wall' | 'pier';
}

export interface RampVolume {
  id: number;
  name: string;
  x: number;
  z: number;
  width: number;
  length: number;
  height: number;
  yaw: number; // direction ramp climbs toward (+Z local)
}

export interface RoadNode {
  id: number;
  x: number;
  z: number;
  neighbors: number[];
  isIntersection: boolean;
}

export interface MinimapBlip {
  x: number;
  z: number;
  color: string;
  size: number;
  kind: 'mission' | 'police' | 'garage' | 'enemy' | 'relic' | 'sidejob' | 'racer' | 'vehicle';
  pulse?: boolean;
}

export interface HUDState {
  health: number;
  maxHealth: number;
  armor: number;
  maxArmor: number;
  cash: number;
  rep: number;
  wantedStars: number;
  wantedEvading: boolean;
  districtName: string;
  districtSub: string;
  timeString: string;
  weather: WeatherType;
  weapon: WeaponType;
  ammo: number;
  inVehicle: boolean;
  vehicleName: string;
  speedKmh: number;
  gear: string;
  vehicleHpPct: number;
  nitrousPct: number;
  radioStation: string;
  cameraMode: CameraMode;
  promptText: string;
  missionTitle: string;
  missionObjective: string;
  missionTimer: number | null;
  missionProgressText: string;
  commsSpeaker: string;
  commsText: string;
  relicsFound: number;
  relicsTotal: number;
  fps: number;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  cameraYaw: number;
  gpsTarget: THREE.Vector3 | null;
  blips: MinimapBlip[];
}
