import * as THREE from 'three';
import { AudioSystem } from '../engine/AudioSystem';
import { NPCManager } from '../entities/NPCManager';
import { Vehicle, VehicleManager } from '../entities/VehicleManager';
import { VehicleClass } from '../types';
import { CityBuilder } from '../world/CityBuilder';
import { PoliceSystem } from './PoliceSystem';
import { SaveSystem } from './SaveSystem';

export interface StoryMissionDef {
  id: string;
  title: string;
  district: string;
  speaker: string;
  briefing: string;
  rewardCash: number;
  rewardRep: number;
  unlockVehicle?: VehicleClass;
  startPos: THREE.Vector3;
}

export const STORY_MISSIONS: StoryMissionDef[] = [
  {
    id: 'm1_reclaim',
    title: '01 • RECLAIM THE CHROME',
    district: 'Port Solaris',
    speaker: 'SOFIA VEGA',
    briefing: 'Maré Negra towed our custom coupe to Port Solaris docks. Grab the marked Vega GT-R and bring it home to Vega Bay Garage!',
    rewardCash: 1500,
    rewardRep: 150,
    unlockVehicle: 'sedan',
    startPos: new THREE.Vector3(-54, 0, 191),
  },
  {
    id: 'm2_blitz',
    title: '02 • BOARDWALK BLITZ',
    district: 'Playa Solaris',
    speaker: 'KAI MORENO',
    briefing: 'Think you still own Solaris streets? Beat my crew through all 8 coastal checkpoints — first to the finish takes the pot!',
    rewardCash: 2200,
    rewardRep: 220,
    unlockVehicle: 'truck',
    startPos: new THREE.Vector3(-100, 0, 200),
  },
  {
    id: 'm3_intercept',
    title: '03 • DOCKSIDE INTERCEPT',
    district: 'Port Solaris',
    speaker: 'SOFIA VEGA',
    briefing: 'Syndicate enforcers are guarding our harbor manifests at Warehouse 2. Take out all 5 guards and shake off the SBPD response!',
    rewardCash: 2800,
    rewardRep: 300,
    startPos: new THREE.Vector3(110, 0, 100),
  },
  {
    id: 'm4_hotwheels',
    title: '04 • HOT WHEELS, COLD PAINT',
    district: 'Vista Heights',
    speaker: 'SOFIA VEGA',
    briefing: 'A cartel lieutenant parked an exotic Apex Hyper up at Vista Heights Overlook. Boost it, outrun SBPD, and pull into Vega Bay Garage!',
    rewardCash: 3500,
    rewardRep: 400,
    unlockVehicle: 'hyper',
    startPos: new THREE.Vector3(0, 0, -195),
  },
  {
    id: 'm5_express',
    title: '05 • MIDNIGHT EXPRESS',
    district: 'Downtown Core',
    speaker: 'KAI MORENO',
    briefing: 'Four urgent harbor courier drops across Solaris Bay before the syndicate closes the docks. Beat the clock — 140 seconds!',
    rewardCash: 4200,
    rewardRep: 450,
    startPos: new THREE.Vector3(-100, 0, 0),
  },
  {
    id: 'm6_showdown',
    title: '06 • SYNDICATE SHOWDOWN',
    district: 'Port Solaris Pier',
    speaker: 'SOFIA VEGA',
    briefing: 'Vargas himself is at the Port Solaris Gantry Pier. End Maré Negra’s grip on our bay — neutralize his guards and take down Vargas!',
    rewardCash: 10000,
    rewardRep: 1000,
    startPos: new THREE.Vector3(180, 0, 170),
  },
];

interface ActiveStep {
  kind: 'goto' | 'enter_vehicle' | 'checkpoints' | 'eliminate' | 'lose_wanted' | 'deliver_garage';
  label: string;
  targetPos: THREE.Vector3;
  checkpoints?: THREE.Vector3[];
  cpIndex?: number;
  targetVehicle?: Vehicle | null;
  enemyTag?: string;
}

export class MissionSystem {
  public activeMission: StoryMissionDef | null = null;
  public activeStepIndex = 0;
  private steps: ActiveStep[] = [];
  public timer: number | null = null;

  // Repeatable Express Side Job
  public sideJobActive = false;
  public sideJobTarget: THREE.Vector3 | null = null;
  public sideJobTimer = 0;
  public sideJobReward = 0;

  // 3D glowing objective beacon & checkpoint ring in world
  private beaconGroup: THREE.Group;
  private beaconBeam: THREE.Mesh;
  private beaconRing: THREE.Mesh;
  private missionStartBeacon: THREE.Group;

  // Mission-spawned actors to clean up on finish/fail
  private missionVehicles: Vehicle[] = [];
  private currentMissionTag = '';

  public commsSpeaker = '';
  public commsText = '';
  public commsTimer = 0;

  public onBanner: ((title: string, subtitle: string, kind: 'success' | 'fail' | 'info') => void) | null = null;

  constructor(scene: THREE.Scene) {
    // Active objective glowing golden/cyan pillar + ground ring
    this.beaconGroup = new THREE.Group();
    this.beaconBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 1.35, 38, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffc633,
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.beaconBeam.position.y = 19;
    this.beaconRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.24, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd24d, transparent: true, opacity: 0.92 })
    );
    this.beaconRing.rotation.x = Math.PI / 2;
    this.beaconRing.position.y = 0.45;
    this.beaconGroup.add(this.beaconBeam, this.beaconRing);
    this.beaconGroup.visible = false;
    scene.add(this.beaconGroup);

    // Next available story mission start marker (floating teal-gold chevron ring)
    this.missionStartBeacon = new THREE.Group();
    const startRing = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.8, 28),
      new THREE.MeshBasicMaterial({ color: 0xffb833, side: THREE.DoubleSide, transparent: true, opacity: 0.88 })
    );
    startRing.rotation.x = -Math.PI / 2;
    startRing.position.y = 0.35;
    const startPillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.75, 16, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffb833, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
    );
    startPillar.position.y = 8;
    this.missionStartBeacon.add(startRing, startPillar);
    scene.add(this.missionStartBeacon);
  }

  public showComms(speaker: string, text: string, duration = 7.0): void {
    this.commsSpeaker = speaker;
    this.commsText = text;
    this.commsTimer = duration;
  }

  public getNextAvailableMission(save: SaveSystem): StoryMissionDef | null {
    for (const m of STORY_MISSIONS) {
      if (!save.data.completedMissions.includes(m.id)) return m;
    }
    return null;
  }

  public startStoryMission(
    missionId: string,
    vehicles: VehicleManager,
    npcs: NPCManager,
    police: PoliceSystem,
    city: CityBuilder,
    audio: AudioSystem
  ): void {
    const def = STORY_MISSIONS.find((m) => m.id === missionId);
    if (!def) return;

    this.cleanupActive(vehicles, npcs);
    this.sideJobActive = false;
    this.activeMission = def;
    this.activeStepIndex = 0;
    this.timer = null;
    this.currentMissionTag = def.id;
    this.steps = [];

    this.showComms(def.speaker, def.briefing, 8.5);
    audio.playUIClick();

    if (def.id === 'm1_reclaim') {
      const targetCar = vehicles.spawnVehicle('sports', new THREE.Vector3(188, 0.2, 126), -Math.PI * 0.5, 'mission', 0xff9224);
      this.missionVehicles.push(targetCar);
      this.steps = [
        { kind: 'enter_vehicle', label: 'Steal back Mateo’s custom Vega GT-R at Port Solaris', targetPos: targetCar.position, targetVehicle: targetCar },
        { kind: 'deliver_garage', label: 'Drive the Vega GT-R into Vega Bay Garage', targetPos: city.garagePos.clone() },
      ];
    } else if (def.id === 'm2_blitz') {
      const cps = [
        new THREE.Vector3(0, 0, 200),
        new THREE.Vector3(100, 0, 200),
        new THREE.Vector3(100, 0, 100),
        new THREE.Vector3(100, 0, 0),
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(-100, 0, 0),
        new THREE.Vector3(-100, 0, 100),
        new THREE.Vector3(-100, 0, 200),
      ];
      // Spawn 3 live AI street racers!
      const racerClasses: VehicleClass[] = ['sports', 'compact', 'sedan'];
      const racerColors = [0x24e0d8, 0xff427b, 0xffe033];
      for (let i = 0; i < 3; i++) {
        const rv = vehicles.spawnVehicle(
          racerClasses[i],
          new THREE.Vector3(-90 + i * 7, 0.1, 196 + (i % 2) * 5),
          Math.PI * 0.5,
          'racer',
          racerColors[i]
        );
        rv.racerWaypoints = cps;
        rv.racerWpIndex = 0;
        this.missionVehicles.push(rv);
      }
      this.timer = 135;
      this.steps = [
        { kind: 'checkpoints', label: 'Complete all 8 coastal race checkpoints', targetPos: cps[0], checkpoints: cps, cpIndex: 0 },
      ];
    } else if (def.id === 'm3_intercept') {
      const spots = [
        new THREE.Vector3(178, 0.2, 138),
        new THREE.Vector3(186, 0.2, 152),
        new THREE.Vector3(168, 0.2, 160),
        new THREE.Vector3(195, 0.2, 148),
        new THREE.Vector3(182, 0.2, 166),
      ];
      spots.forEach((p) => npcs.spawnNPC('enemy', p, def.id));
      this.steps = [
        { kind: 'eliminate', label: 'Neutralize all 5 Maré Negra Enforcers at Port Solaris', targetPos: spots[0], enemyTag: def.id },
        { kind: 'lose_wanted', label: 'Lose the SBPD pursuit (break sight or respray at Garage)', targetPos: city.garagePos.clone() },
      ];
    } else if (def.id === 'm4_hotwheels') {
      const hyper = vehicles.spawnVehicle('hyper', new THREE.Vector3(24, 4.1, -236), Math.PI, 'mission', 0x16f0e4);
      this.missionVehicles.push(hyper);
      this.steps = [
        { kind: 'enter_vehicle', label: 'Steal the syndicate Apex Hyper at Vista Heights Overlook', targetPos: hyper.position, targetVehicle: hyper },
        { kind: 'deliver_garage', label: 'Outrun SBPD and deliver the Apex Hyper to Vega Bay Garage', targetPos: city.garagePos.clone() },
      ];
      void police;
    } else if (def.id === 'm5_express') {
      const drops = [
        new THREE.Vector3(-100, 0, -100),
        new THREE.Vector3(50, 0, 12),
        new THREE.Vector3(0, 1.15, 295),
        new THREE.Vector3(-48, 0, 192),
      ];
      this.timer = 140;
      this.steps = [
        { kind: 'checkpoints', label: 'Hit all 4 express courier drop zones before time runs out', targetPos: drops[0], checkpoints: drops, cpIndex: 0 },
      ];
    } else if (def.id === 'm6_showdown') {
      const guardSpots = [
        new THREE.Vector3(224, 0.2, 174),
        new THREE.Vector3(236, 0.2, 172),
        new THREE.Vector3(228, 0.2, 188),
        new THREE.Vector3(240, 0.2, 192),
        new THREE.Vector3(218, 0.2, 182),
      ];
      guardSpots.forEach((p) => npcs.spawnNPC('enemy', p, def.id));
      npcs.spawnNPC('boss', new THREE.Vector3(234, 0.2, 184), def.id);
      this.steps = [
        { kind: 'eliminate', label: 'Defeat Vargas & the Maré Negra Guard at Port Gantry Pier', targetPos: new THREE.Vector3(234, 0.2, 184), enemyTag: def.id },
        { kind: 'deliver_garage', label: 'Return to Vega Bay Garage to claim Solaris Bay!', targetPos: city.garagePos.clone() },
      ];
    }

    if (this.onBanner) {
      this.onBanner(def.title, def.district, 'info');
    }
  }

  public startSideJob(playerPos: THREE.Vector3, audio: AudioSystem): void {
    if (this.activeMission) return;
    const candidates = [
      new THREE.Vector3(-100, 0, -100),
      new THREE.Vector3(100, 0, -100),
      new THREE.Vector3(100, 0, 100),
      new THREE.Vector3(0, 1.15, 285),
      new THREE.Vector3(20, 4.0, -234),
      new THREE.Vector3(190, 0, 120),
      new THREE.Vector3(-160, 0, 190),
      new THREE.Vector3(50, 0, 88),
    ].filter((p) => p.distanceTo(playerPos) > 120);

    const target = candidates[Math.floor(Math.random() * candidates.length)] ?? new THREE.Vector3(100, 0, 100);
    this.sideJobActive = true;
    this.sideJobTarget = target;
    this.sideJobTimer = 55;
    this.sideJobReward = 550 + Math.floor(target.distanceTo(playerPos) * 1.4);
    this.showComms('SOLARIS COURIER', `Express package hot! Reach the cyan drop zone within 55s for S$${this.sideJobReward}.`, 5.5);
    audio.playUIClick();
  }

  public cancelActive(vehicles: VehicleManager, npcs: NPCManager, reason?: string): void {
    if (!this.activeMission && !this.sideJobActive) return;
    const title = this.activeMission?.title ?? 'COURIER JOB';
    this.cleanupActive(vehicles, npcs);
    this.activeMission = null;
    this.sideJobActive = false;
    this.sideJobTarget = null;
    this.timer = null;
    if (reason && this.onBanner) {
      this.onBanner('MISSION FAILED', `${title} — ${reason}`, 'fail');
    }
  }

  private cleanupActive(vehicles: VehicleManager, npcs: NPCManager): void {
    for (const v of this.missionVehicles) {
      if (v !== vehicles.playerVehicle) {
        vehicles.removeVehicle(v);
      }
    }
    this.missionVehicles = [];
    if (this.currentMissionTag) {
      npcs.removeByMissionTag(this.currentMissionTag);
    }
  }

  public getActiveTargetPos(save: SaveSystem): THREE.Vector3 | null {
    if (this.activeMission && this.steps[this.activeStepIndex]) {
      const s = this.steps[this.activeStepIndex];
      if (s.kind === 'enter_vehicle' && s.targetVehicle) return s.targetVehicle.position;
      if (s.kind === 'checkpoints' && s.checkpoints) return s.checkpoints[s.cpIndex ?? 0];
      return s.targetPos;
    }
    if (this.sideJobActive && this.sideJobTarget) return this.sideJobTarget;
    const next = this.getNextAvailableMission(save);
    return next ? next.startPos : null;
  }

  public getObjectiveText(save: SaveSystem, npcs: NPCManager): { title: string; objective: string; progress: string } {
    if (this.activeMission && this.steps[this.activeStepIndex]) {
      const s = this.steps[this.activeStepIndex];
      let progress = '';
      if (s.kind === 'checkpoints' && s.checkpoints) {
        progress = `Checkpoint ${(s.cpIndex ?? 0) + 1} / ${s.checkpoints.length}`;
      } else if (s.kind === 'eliminate' && s.enemyTag) {
        const rem = npcs.npcs.filter((n) => n.missionTag === s.enemyTag && n.alive).length;
        progress = `Hostiles remaining: ${rem}`;
      }
      return { title: this.activeMission.title, objective: s.label, progress };
    }
    if (this.sideJobActive) {
      return {
        title: 'EXPRESS COURIER RUN',
        objective: 'Deliver the package to the glowing cyan marker',
        progress: `Reward: S$${this.sideJobReward}`,
      };
    }
    const next = this.getNextAvailableMission(save);
    if (next) {
      return {
        title: 'FREE ROAM • SOLARIS BAY',
        objective: `Head to golden marker to start ${next.title} (or press J for Courier Run)`,
        progress: `Story ${save.data.completedMissions.length} / ${STORY_MISSIONS.length}`,
      };
    }
    return {
      title: 'CHAMPION OF SOLARIS BAY',
      objective: 'Explore, hunt Relics, hit Stunt Ramps, or press J for Express Courier Jobs!',
      progress: `Story Complete (${STORY_MISSIONS.length}/${STORY_MISSIONS.length})`,
    };
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    vehicles: VehicleManager,
    npcs: NPCManager,
    police: PoliceSystem,
    save: SaveSystem,
    audio: AudioSystem
  ): void {
    if (this.commsTimer > 0) {
      this.commsTimer -= dt;
      if (this.commsTimer <= 0) {
        this.commsSpeaker = '';
        this.commsText = '';
      }
    }

    // Update next-mission start beacon when in Free Roam
    const nextMission = !this.activeMission && !this.sideJobActive ? this.getNextAvailableMission(save) : null;
    if (nextMission) {
      this.missionStartBeacon.visible = true;
      this.missionStartBeacon.position.set(nextMission.startPos.x, nextMission.startPos.y, nextMission.startPos.z);
      this.missionStartBeacon.rotation.y = elapsed * 1.4;
    } else {
      this.missionStartBeacon.visible = false;
    }

    // Side Job active loop
    if (this.sideJobActive && this.sideJobTarget) {
      this.beaconGroup.visible = true;
      this.beaconGroup.position.copy(this.sideJobTarget);
      (this.beaconBeam.material as THREE.MeshBasicMaterial).color.setHex(0x26f0df);
      (this.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(0x26f0df);
      this.beaconRing.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.12);

      this.sideJobTimer -= dt;
      this.timer = this.sideJobTimer;
      if (playerPos.distanceTo(this.sideJobTarget) < 7.5) {
        save.data.cash += this.sideJobReward;
        save.data.rep += 50;
        save.data.stats.sideJobsDone++;
        save.save();
        audio.playCashChime();
        if (this.onBanner) this.onBanner('COURIER COMPLETE', `+S$${this.sideJobReward}  •  +50 REP`, 'success');
        this.sideJobActive = false;
        this.sideJobTarget = null;
        this.timer = null;
      } else if (this.sideJobTimer <= 0) {
        this.sideJobActive = false;
        this.sideJobTarget = null;
        this.timer = null;
        if (this.onBanner) this.onBanner('COURIER EXPIRED', 'Out of time — press J to take another contract.', 'fail');
      }
      return;
    }

    // Story Mission active loop
    if (!this.activeMission) {
      this.beaconGroup.visible = false;
      return;
    }

    if (this.timer !== null) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.cancelActive(vehicles, npcs, 'Time expired');
        return;
      }
    }

    const step = this.steps[this.activeStepIndex];
    if (!step) {
      this.completeMission(vehicles, npcs, save, audio);
      return;
    }

    const targetPos =
      step.kind === 'enter_vehicle' && step.targetVehicle
        ? step.targetVehicle.position
        : step.kind === 'checkpoints' && step.checkpoints
          ? step.checkpoints[step.cpIndex ?? 0]
          : step.targetPos;

    this.beaconGroup.visible = step.kind !== 'lose_wanted';
    this.beaconGroup.position.set(targetPos.x, targetPos.y, targetPos.z);
    (this.beaconBeam.material as THREE.MeshBasicMaterial).color.setHex(0xffc633);
    (this.beaconRing.material as THREE.MeshBasicMaterial).color.setHex(0xffd24d);
    this.beaconRing.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.12);

    let advance = false;

    if (step.kind === 'enter_vehicle' && step.targetVehicle) {
      if (step.targetVehicle.destroyed) {
        this.cancelActive(vehicles, npcs, 'Target vehicle destroyed');
        return;
      }
      if (vehicles.playerVehicle === step.targetVehicle) {
        advance = true;
        if (this.activeMission.id === 'm4_hotwheels') {
          police.setStars(3, audio);
          this.showComms('SBPD DISPATCH', 'All units: Stolen exotic Hypercar fleeing Vista Heights! Intercept immediately!', 6.0);
        }
      }
    } else if (step.kind === 'deliver_garage' || step.kind === 'goto') {
      if (playerPos.distanceTo(targetPos) < 9.5) {
        if (step.kind === 'deliver_garage') {
          police.clearWanted(vehicles, npcs);
        }
        advance = true;
      }
    } else if (step.kind === 'checkpoints' && step.checkpoints) {
      const cp = step.checkpoints[step.cpIndex ?? 0];
      if (playerPos.distanceTo(cp) < 10.5) {
        audio.playCashChime();
        step.cpIndex = (step.cpIndex ?? 0) + 1;
        if (step.cpIndex >= step.checkpoints.length) {
          advance = true;
        }
      }
    } else if (step.kind === 'eliminate' && step.enemyTag) {
      const remaining = npcs.npcs.filter((n) => n.missionTag === step.enemyTag && n.alive);
      if (remaining.length > 0) {
        step.targetPos.copy(remaining[0].position);
      } else {
        advance = true;
        if (this.activeMission.id === 'm3_intercept') {
          police.setStars(2, audio);
          this.showComms('SOFIA VEGA', 'Manifests secured! SBPD cruisers are rolling in — shake them off!', 6.0);
        }
      }
    } else if (step.kind === 'lose_wanted') {
      if (police.wantedStars === 0) advance = true;
    }

    if (advance) {
      this.activeStepIndex++;
      audio.playUIClick();
      if (this.activeStepIndex >= this.steps.length) {
        this.completeMission(vehicles, npcs, save, audio);
      }
    }
  }

  private completeMission(
    vehicles: VehicleManager,
    npcs: NPCManager,
    save: SaveSystem,
    audio: AudioSystem
  ): void {
    if (!this.activeMission) return;
    const def = this.activeMission;
    if (!save.data.completedMissions.includes(def.id)) {
      save.data.completedMissions.push(def.id);
    }
    save.data.cash += def.rewardCash;
    save.data.rep += def.rewardRep;
    save.data.stats.missionsDone++;
    if (def.unlockVehicle && !save.data.unlockedVehicles.includes(def.unlockVehicle)) {
      save.data.unlockedVehicles.push(def.unlockVehicle);
    }
    save.save();

    audio.playMissionFanfare();
    const unlockMsg = def.unlockVehicle ? ` • Unlocked ${def.unlockVehicle.toUpperCase()}!` : '';
    if (this.onBanner) {
      this.onBanner('MISSION PASSED', `+S$${def.rewardCash}  •  +${def.rewardRep} REP${unlockMsg}`, 'success');
    }
    this.cleanupActive(vehicles, npcs);
    this.activeMission = null;
    this.timer = null;
  }
}
