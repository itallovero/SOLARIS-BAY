import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AssetLoader } from './engine/AssetLoader';
import { AudioSystem } from './engine/AudioSystem';
import { ParticleSystem } from './engine/ParticleSystem';
import { PhysicsWorld } from './engine/PhysicsWorld';
import { NPCManager } from './entities/NPCManager';
import { PlayerController } from './entities/PlayerController';
import { VehicleManager } from './entities/VehicleManager';
import { GarageSystem } from './systems/GarageSystem';
import { MissionSystem } from './systems/MissionSystem';
import { PoliceSystem } from './systems/PoliceSystem';
import { SaveSystem } from './systems/SaveSystem';
import { CameraMode, GameSettings, MinimapBlip, QualityPreset, WeatherType } from './types';
import { UIManager } from './ui/UIManager';
import { CityBuilder } from './world/CityBuilder';

const CAMERA_MODES: CameraMode[] = ['third_person', 'wide', 'hood', 'cinematic'];

export class Game {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  private assets = new AssetLoader();
  private physics = new PhysicsWorld();
  private audio = new AudioSystem();
  private save = new SaveSystem();
  private city = new CityBuilder();
  private particles!: ParticleSystem;
  private player!: PlayerController;
  private vehicles!: VehicleManager;
  private npcs!: NPCManager;
  private police = new PoliceSystem();
  private missions!: MissionSystem;
  private garage = new GarageSystem();
  private ui!: UIManager;

  // Game Loop & State
  private started = false;
  private paused = false;
  private photoMode = false;
  private keys = new Set<string>();
  private mouseDownL = false;
  private mouseDownR = false;
  private cameraYaw = Math.PI;
  private cameraPitch = 0.24;
  private cameraMode: CameraMode = 'third_person';
  private cinematicCutTimer = 0;
  private cinematicAngleIndex = 0;

  private lastTime = performance.now();
  private elapsed = 0;
  private fps = 60;
  private fountainSprayTimer = 0;
  private autoSaveTimer = 0;

  constructor(canvas: HTMLCanvasElement, uiLayer: HTMLElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.25, 1300);

    // Post-processing with subtle UnrealBloomPass for neon signs, headlights & sunset sun
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.34,
      0.55,
      0.86
    );
    this.composer.addPass(this.bloomPass);

    this.ui = new UIManager(uiLayer, this.save.hasExistingSave(), {
      onStartGame: (isNew) => this.handleStartGame(isNew),
      onResume: () => this.togglePause(false),
      onStartMission: (id) => {
        this.togglePause(false);
        this.missions.startStoryMission(id, this.vehicles, this.npcs, this.police, this.city, this.audio);
      },
      onSetWeather: (w) => this.setWeather(w),
      onSetTimeOfDay: (h) => {
        this.city.timeOfDay = h;
        this.city.autoCycleTime = false;
      },
      onUpdateSettings: (partial) => this.applySettings(partial),
      onSaveGame: () => this.save.save(),
      onGarageClose: () => this.closeGarage(),
      onGaragePaint: (p) => {
        if (this.garage.applyPaint(p, this.vehicles, this.save, this.audio)) {
          this.refreshGarageUI();
        }
      },
      onGarageRepair: () => {
        if (this.garage.repairAndArmor(this.vehicles, this.save, this.audio)) {
          this.refreshGarageUI();
        }
      },
      onGarageUpgrade: (kind) => {
        if (this.garage.buyUpgrade(kind, this.vehicles, this.save, this.audio)) {
          this.refreshGarageUI();
        }
      },
      onGarageVehicle: (cls) => {
        if (this.garage.selectOrBuyVehicle(cls, this.vehicles, this.city, this.save, this.audio)) {
          this.refreshGarageUI();
        }
      },
    });

    this.bindInputs();
    this.init();
  }

  private async init(): Promise<void> {
    await this.assets.loadAll(this.renderer, (ratio, label) => {
      this.ui.setLoadingProgress(ratio, label);
    });

    if (this.assets.envMap) {
      this.scene.environment = this.assets.envMap;
    }

    this.particles = new ParticleSystem(this.scene);
    this.city.build(this.scene, this.assets, this.physics);

    // Sync already-collected relics from save data
    for (const r of this.city.relics) {
      if (this.save.data.collectedRelics.includes(r.id)) {
        r.collected = true;
        r.mesh.visible = false;
      }
    }

    this.player = new PlayerController(this.scene, this.assets, this.city.playerSpawnPos);
    this.vehicles = new VehicleManager(this.scene, this.assets);
    this.vehicles.spawnInitialFleet(this.city);
    this.npcs = new NPCManager(this.scene, this.assets);
    this.npcs.spawnInitialCivilians();
    this.missions = new MissionSystem(this.scene);

    this.wireSystemEvents();
    // Auto-detect software WebGL renderer (e.g. SwiftShader/llvmpipe) to ensure smooth FPS by default
    const gl = this.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    if (/swiftshader|llvmpipe|software/i.test(rendererName)) {
      this.save.data.settings.bloom = false;
      this.save.data.settings.quality = 'medium';
    }
    this.applySettings(this.save.data.settings);

    // Render one initial frame, then display Title Screen cleanly without saturating CPU before play
    this.renderer.render(this.scene, this.camera);
    this.ui.showTitle();
    this.animate();
  }

  private wireSystemEvents(): void {
    this.missions.onBanner = (title, sub, kind) => this.ui.showBanner(title, sub, kind);

    this.vehicles.onStuntLanded = (rampId, dist, airTime) => {
      const bonus = 250 + Math.round(dist * 12);
      this.save.data.cash += bonus;
      this.save.data.rep += 45;
      this.save.data.stats.stuntsLanded++;
      if (!this.save.data.completedStunts.includes(rampId)) {
        this.save.data.completedStunts.push(rampId);
      }
      this.save.save();
      this.audio.playCashChime();
      this.ui.showBanner('INSANE STUNT BONUS!', `${dist.toFixed(1)}m • ${airTime.toFixed(1)}s Airtime • +S$${bonus}`, 'success');
    };

    this.vehicles.onVehicleCrash = (_v, impact, other) => {
      if (other && other.role === 'police' && impact > 6) {
        this.police.addHeat(110, this.audio);
      } else if (other && other.role === 'traffic' && impact > 14) {
        this.police.addHeat(45, this.audio);
      }
    };

    this.vehicles.onVehicleDestroyed = (v) => {
      if (v === this.vehicles.playerVehicle) {
        // Auto-eject player with damage
        this.exitVehicle();
        const dead = this.player.applyDamage(55);
        if (dead) this.handleWasted();
      }
    };

    this.npcs.onCivilianHarmed = () => {
      this.police.addHeat(85, this.audio);
    };

    this.npcs.onPoliceDefeated = () => {
      this.police.addHeat(140, this.audio);
    };

    this.npcs.onEnemyDefeated = () => {
      this.save.data.cash += 150;
      this.save.data.rep += 25;
      this.audio.playCashChime();
    };

    this.npcs.onPlayerShot = (dmg) => {
      if (this.vehicles.playerVehicle) {
        this.vehicles.damageVehicle(this.vehicles.playerVehicle, dmg * 0.5, this.particles, this.audio);
        dmg *= 0.35;
      }
      const dead = this.player.applyDamage(dmg);
      if (dead) this.handleWasted();
    };

    this.police.onBusted = () => {
      this.handleBusted();
    };
  }

  private handleStartGame(isNew: boolean): void {
    this.audio.unlock();
    this.audio.playUIClick();
    if (isNew) {
      this.save.resetNewGame();
      for (const r of this.city.relics) {
        r.collected = false;
        r.mesh.visible = true;
      }
    }
    this.started = true;
    this.paused = false;
    this.photoMode = false;
    // Frame Mateo, Vega GT-R, palm boulevard, skyline, and golden sunset horizon cleanly on start!
    this.cameraYaw = -Math.PI * 0.42;
    this.cameraPitch = 0.12;
    this.player.yaw = Math.PI * 0.58;
    const p = this.player.position;
    this.camera.position.set(
      p.x + Math.sin(this.cameraYaw) * 5.2,
      p.y + 2.0,
      p.z + Math.cos(this.cameraYaw) * 5.2
    );
    this.camera.lookAt(p.x - Math.sin(this.cameraYaw) * 14, p.y + 1.85, p.z - Math.cos(this.cameraYaw) * 14);

    this.ui.startGameplayHUD();
    this.missions.showComms(
      'SOFIA VEGA',
      'Welcome back to Solaris Bay, Mateo! Your Vega GT-R is right beside you. Press [F] to drive or [E] at the golden marker for Mission 1!',
      7.5
    );
    this.requestPointerLockSafe();
  }

  private requestPointerLockSafe(): void {
    try {
      if (document.pointerLockElement !== this.canvas && !this.paused && !this.garage.isOpen) {
        this.canvas.requestPointerLock?.();
      }
    } catch {
      // Headless or restricted iframe fallback works cleanly with drag-look too
    }
  }

  private bindInputs(): void {
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
      this.composer.setSize(w, h);
    });

    window.addEventListener('keydown', (e) => {
      const code = e.code;
      this.keys.add(code);

      if (!this.started) return;

      if (code === 'Escape' || code === 'KeyP') {
        if (this.garage.isOpen) {
          this.closeGarage();
        } else {
          this.togglePause(!this.paused);
        }
        return;
      }

      if (this.paused || this.garage.isOpen) return;

      if (code === 'KeyF' || code === 'KeyE') {
        this.handleInteract(code === 'KeyF');
      } else if (code === 'KeyC') {
        const idx = (CAMERA_MODES.indexOf(this.cameraMode) + 1) % CAMERA_MODES.length;
        this.cameraMode = CAMERA_MODES[idx];
        this.audio.playUIClick();
      } else if (code === 'KeyR' && this.vehicles.playerVehicle) {
        const station = this.audio.cycleRadio();
        this.ui.showBanner('CAR RADIO', station, 'info');
      } else if (code === 'Digit1') {
        this.player.setWeapon('fists');
        this.audio.playUIClick();
      } else if (code === 'Digit2') {
        this.player.setWeapon('pistol');
        this.audio.playUIClick();
      } else if (code === 'Digit3') {
        this.player.setWeapon('smg');
        this.audio.playUIClick();
      } else if (code === 'KeyJ') {
        if (!this.missions.activeMission && !this.missions.sideJobActive) {
          this.missions.startSideJob(this.getFocusPosition(), this.audio);
        }
      } else if (code === 'KeyO') {
        this.photoMode = !this.photoMode;
        if (this.photoMode) {
          this.renderer.render(this.scene, this.camera);
        }
        this.audio.playUIClick();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.started || this.paused || this.garage.isOpen) return;
      this.audio.unlock();
      if (e.button === 0) this.mouseDownL = true;
      if (e.button === 2) this.mouseDownR = true;
      this.requestPointerLockSafe();
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseDownL = false;
      if (e.button === 2) this.mouseDownR = false;
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('mousemove', (e) => {
      if (!this.started || this.paused || this.garage.isOpen) return;
      const locked = document.pointerLockElement === this.canvas;
      if (!locked && !this.mouseDownR) return;
      const sens = 0.0022 * this.save.data.settings.mouseSensitivity;
      const inv = this.save.data.settings.invertY ? -1 : 1;
      this.cameraYaw -= e.movementX * sens;
      this.cameraPitch = THREE.MathUtils.clamp(this.cameraPitch + e.movementY * sens * inv, -0.14, 0.52);
    });
  }

  private togglePause(pause: boolean): void {
    this.paused = pause;
    if (pause && document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.ui.setPauseVisible(pause, this.save.data, this.city.weather, this.city.timeOfDay);
  }

  private closeGarage(): void {
    this.garage.close(this.city, this.audio);
    this.ui.renderGarage(false, this.save.data, null);
    this.requestPointerLockSafe();
  }

  private refreshGarageUI(): void {
    this.ui.renderGarage(true, this.save.data, this.vehicles.playerVehicle?.spec.id ?? null);
  }

  private setWeather(w: WeatherType): void {
    this.city.weather = w;
    if (w === 'sunset') {
      this.city.timeOfDay = 17.6;
      this.city.autoCycleTime = false;
    }
    this.particles.setRain(w === 'rain');
    this.city.updateAtmosphere(this.elapsed, this.scene);
    if (this.paused) this.renderer.render(this.scene, this.camera);
  }

  private applySettings(partial: Partial<GameSettings>): void {
    this.save.data.settings = { ...this.save.data.settings, ...partial };
    const s = this.save.data.settings;
    this.audio.setVolumes(s.masterVolume, s.sfxVolume, s.radioVolume);
    this.bloomPass.enabled = s.bloom;

    const qualityMap: Record<QualityPreset, { pr: number; shadow: boolean }> = {
      low: { pr: 0.85, shadow: false },
      medium: { pr: 1.0, shadow: true },
      high: { pr: Math.min(1.5, window.devicePixelRatio), shadow: true },
      ultra: { pr: Math.min(2.0, window.devicePixelRatio), shadow: true },
    };
    const cfg = qualityMap[s.quality];
    this.renderer.setPixelRatio(cfg.pr);
    this.renderer.shadowMap.enabled = cfg.shadow;
    this.save.save();
  }

  private handleInteract(preferVehicleKey: boolean): void {
    const pos = this.getFocusPosition();

    // 1. Inside Vega Bay Garage pad while driving -> Open live 3D Customizer!
    if (this.vehicles.playerVehicle && pos.distanceTo(this.city.garagePos) < 9.5 && !preferVehicleKey) {
      if (this.garage.open(this.vehicles, this.city, this.police, this.npcs, this.audio)) {
        if (document.pointerLockElement) document.exitPointerLock?.();
        this.refreshGarageUI();
        return;
      }
    }

    // 2. Story Mission Start Marker nearby (when in free roam)
    if (!this.missions.activeMission && !this.missions.sideJobActive && !preferVehicleKey) {
      const next = this.missions.getNextAvailableMission(this.save);
      if (next && pos.distanceTo(next.startPos) < 8.5) {
        this.missions.startStoryMission(next.id, this.vehicles, this.npcs, this.police, this.city, this.audio);
        return;
      }
    }

    // 3. Enter or Exit Vehicle
    if (this.vehicles.playerVehicle) {
      this.exitVehicle();
    } else {
      const nearVeh = this.vehicles.findNearestVehicle(this.player.position, 6.8);
      if (nearVeh) {
        this.enterVehicle(nearVeh);
      }
    }
  }

  private enterVehicle(v: import('./entities/VehicleManager').Vehicle): void {
    // Stealing a moving traffic or police car draws SBPD attention!
    if (v.role === 'police') {
      this.police.addHeat(140, this.audio);
    } else if (v.role === 'traffic') {
      this.police.addHeat(65, this.audio);
    }
    v.role = 'player';
    this.vehicles.playerVehicle = v;
    this.player.setInVehicle(true);
    this.cameraYaw = v.yaw + Math.PI;
    this.cameraPitch = 0.13;
    this.audio.playDoor();
  }

  private exitVehicle(): void {
    const v = this.vehicles.playerVehicle;
    if (!v) return;
    const rightX = Math.cos(v.yaw);
    const rightZ = -Math.sin(v.yaw);
    this.player.position.set(v.position.x - rightX * 2.1, v.position.y + 0.15, v.position.z - rightZ * 2.1);
    this.player.yaw = v.yaw;
    this.player.velocity.set(0, 0, 0);
    this.player.setInVehicle(false);
    v.role = 'parked';
    this.vehicles.playerVehicle = null;
    this.audio.playDoor();
  }

  private handleWasted(): void {
    if (this.vehicles.playerVehicle) this.exitVehicle();
    this.missions.cancelActive(this.vehicles, this.npcs, 'Mateo was incapacitated');
    this.police.clearWanted(this.vehicles, this.npcs);
    const fee = Math.min(this.save.data.cash, 250);
    this.save.data.cash -= fee;
    this.save.save();
    this.player.respawnAt(this.city.hospitalPos);
    this.ui.showBanner('WASTED', `Discharged from Solaris MedCenter (-S$${fee})`, 'fail');
  }

  private handleBusted(): void {
    if (this.vehicles.playerVehicle) this.exitVehicle();
    this.missions.cancelActive(this.vehicles, this.npcs, 'Apprehended by SBPD');
    const fine = Math.min(this.save.data.cash, 350);
    this.save.data.cash -= fine;
    this.save.save();
    this.player.respawnAt(this.city.policeHQPos);
    this.ui.showBanner('BUSTED', `Released from SBPD Precinct HQ (-S$${fine} Bail)`, 'fail');
  }

  private getFocusPosition(): THREE.Vector3 {
    return this.vehicles.playerVehicle ? this.vehicles.playerVehicle.position : this.player.position;
  }

  private computePrompt(): string {
    const pos = this.getFocusPosition();
    const parts: string[] = [];
    if (this.vehicles.playerVehicle) {
      if (pos.distanceTo(this.city.garagePos) < 9.5) {
        parts.push('[E] ENTER VEGA BAY GARAGE (RESPRAY • UPGRADE • FLEET)');
      }
      if (!this.missions.activeMission && !this.missions.sideJobActive) {
        const next = this.missions.getNextAvailableMission(this.save);
        if (next && pos.distanceTo(next.startPos) < 8.5) {
          parts.push(`[E] START MISSION: ${next.title}`);
        }
      }
      return parts.join('   •   ');
    }

    const nearVeh = this.vehicles.findNearestVehicle(this.player.position, 6.8);
    if (nearVeh) {
      parts.push(`[F] ENTER ${nearVeh.spec.name.toUpperCase()}`);
    }
    if (!this.missions.activeMission && !this.missions.sideJobActive) {
      const next = this.missions.getNextAvailableMission(this.save);
      if (next && pos.distanceTo(next.startPos) < 8.5) {
        parts.push(`[E] START MISSION: ${next.title}`);
      }
    }
    return parts.join('   •   ');
  }

  private updateCamera(dt: number): void {
    if (!this.started) {
      // Sweeping scenic aerial preview of Solaris Bay behind Title Screen!
      const ang = this.elapsed * 0.14;
      this.camera.position.set(Math.sin(ang) * 145, 42, 165 + Math.cos(ang) * 95);
      this.camera.lookAt(0, 8, 60);
      return;
    }

    if (this.garage.isOpen) {
      this.garage.updateCamera(dt, this.camera, this.city);
      return;
    }

    const v = this.vehicles.playerVehicle;
    if (v) {
      const spd = Math.hypot(v.velocity.x, v.velocity.z);
      // Dynamic speed FOV kick
      const targetFov = 62 + Math.min(18, spd * 0.42);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 6));
      this.camera.updateProjectionMatrix();

      if (this.cameraMode === 'hood') {
        const fwd = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw));
        this.camera.position.copy(v.position).add(new THREE.Vector3(0, 1.45, 0)).addScaledVector(fwd, 0.75);
        this.camera.lookAt(this.camera.position.clone().addScaledVector(fwd, 25));
        return;
      }

      if (this.cameraMode === 'cinematic') {
        this.cinematicCutTimer -= dt;
        if (this.cinematicCutTimer <= 0) {
          this.cinematicCutTimer = 4.2;
          this.cinematicAngleIndex = (this.cinematicAngleIndex + 1) % 3;
        }
        const fwd = new THREE.Vector3(Math.sin(v.yaw), 0, Math.cos(v.yaw));
        const right = new THREE.Vector3(Math.cos(v.yaw), 0, -Math.sin(v.yaw));
        const offsets = [
          fwd.clone().multiplyScalar(-9.5).add(right.clone().multiplyScalar(4.2)).add(new THREE.Vector3(0, 2.3, 0)),
          fwd.clone().multiplyScalar(8.5).add(right.clone().multiplyScalar(-3.8)).add(new THREE.Vector3(0, 1.6, 0)),
          fwd.clone().multiplyScalar(-12).add(new THREE.Vector3(0, 6.2, 0)),
        ];
        const desired = v.position.clone().add(offsets[this.cinematicAngleIndex]);
        this.camera.position.lerp(desired, Math.min(1, dt * 5));
        this.camera.lookAt(v.position.clone().add(new THREE.Vector3(0, 1.0, 0)));
        return;
      }

      // Gently auto-align camera behind vehicle when moving and mouse isn't dragging
      if (spd > 1.5 && !this.mouseDownR) {
        const behindYaw = v.yaw + Math.PI;
        let diff = behindYaw - this.cameraYaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.cameraYaw += diff * Math.min(1, dt * 3.2);
        this.cameraPitch = THREE.MathUtils.lerp(this.cameraPitch, 0.13, Math.min(1, dt * 2.5));
      }

      const dist = this.cameraMode === 'wide' ? 9.6 : 7.0;
      const baseHeight = this.cameraMode === 'wide' ? 2.55 : 2.15;
      const horizDist = Math.cos(this.cameraPitch) * dist;
      const targetPos = new THREE.Vector3(
        v.position.x + Math.sin(this.cameraYaw) * horizDist,
        v.position.y + baseHeight + Math.sin(this.cameraPitch) * dist * 0.45,
        v.position.z + Math.cos(this.cameraYaw) * horizDist
      );
      this.camera.position.lerp(targetPos, Math.min(1, dt * 11));
      // Look forward past the roof toward the boulevard horizon & skyline!
      const lookAheadX = v.position.x - Math.sin(this.cameraYaw) * 9.0;
      const lookAheadZ = v.position.z - Math.cos(this.cameraYaw) * 9.0;
      this.camera.lookAt(lookAheadX, v.position.y + 1.55, lookAheadZ);
    } else {
      // On-Foot 3rd-Person Over-Shoulder Horizon Camera
      const aiming = this.mouseDownR;
      const targetFov = aiming ? 48 : 62;
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, Math.min(1, dt * 10));
      this.camera.updateProjectionMatrix();

      const dist = aiming ? 2.9 : 4.8;
      const shoulder = aiming ? 0.65 : 0.42;
      const rightX = Math.cos(this.cameraYaw);
      const rightZ = -Math.sin(this.cameraYaw);
      const horizDist = Math.cos(this.cameraPitch) * dist;

      const desired = new THREE.Vector3(
        this.player.position.x + rightX * shoulder + Math.sin(this.cameraYaw) * horizDist,
        Math.max(this.player.position.y + 1.0, this.player.position.y + 1.9 + Math.sin(this.cameraPitch) * dist * 0.45),
        this.player.position.z + rightZ * shoulder + Math.cos(this.cameraYaw) * horizDist
      );
      this.camera.position.lerp(desired, Math.min(1, dt * 15));
      const lookX = this.player.position.x + rightX * shoulder - Math.sin(this.cameraYaw) * 10.0;
      const lookZ = this.player.position.z + rightZ * shoulder - Math.cos(this.cameraYaw) * 10.0;
      this.camera.lookAt(lookX, this.player.position.y + 1.68, lookZ);
    }
  }

  private collectWorldItems(focusPos: THREE.Vector3): void {
    // Golden Solaris Relics
    for (const r of this.city.relics) {
      if (!r.collected && focusPos.distanceTo(r.position) < 3.6) {
        r.collected = true;
        r.mesh.visible = false;
        this.save.data.collectedRelics.push(r.id);
        this.save.data.cash += 500;
        this.save.data.rep += 75;
        this.save.save();
        this.audio.playMissionFanfare();
        this.ui.showBanner(
          'SOLARIS RELIC FOUND!',
          `${r.name} (${this.save.data.collectedRelics.length}/${this.city.relics.length}) • +S$500`,
          'success'
        );
      }
    }

    // Health & Armor Pickups
    for (const p of this.city.pickups) {
      if (p.cooldown <= 0 && focusPos.distanceTo(p.position) < 2.6) {
        p.cooldown = 30;
        p.mesh.visible = false;
        if (p.kind === 'health') this.player.heal(50, 0);
        else this.player.heal(0, 50);
        this.audio.playCashChime();
      }
    }
  }

  private buildMinimapBlips(): MinimapBlip[] {
    const blips: MinimapBlip[] = [];
    // Vega Bay Garage marker (Cyan)
    blips.push({ x: this.city.garagePos.x, z: this.city.garagePos.z, color: '#24e0d4', size: 5.2, kind: 'garage' });

    // Uncollected Relics (Soft gold dots)
    for (const r of this.city.relics) {
      if (!r.collected) blips.push({ x: r.position.x, z: r.position.z, color: '#ffe58f', size: 2.5, kind: 'relic' });
    }

    // Police Cruisers (Pulsing red/blue)
    const policeCol = Math.sin(this.elapsed * 14) > 0 ? '#ff3b3b' : '#3b9eff';
    for (const c of this.police.activeCruisers) {
      blips.push({ x: c.position.x, z: c.position.z, color: policeCol, size: 4.5, kind: 'police', pulse: true });
    }

    // Hostile Mission Enemies (Red)
    for (const n of this.npcs.npcs) {
      if (n.alive && (n.role === 'enemy' || n.role === 'boss')) {
        blips.push({ x: n.position.x, z: n.position.z, color: '#ff4444', size: n.role === 'boss' ? 5.5 : 3.8, kind: 'enemy' });
      }
    }

    // Active Mission / Next Mission / Side Job Beacon
    const target = this.missions.getActiveTargetPos(this.save);
    if (target) {
      blips.push({
        x: target.x,
        z: target.z,
        color: this.missions.sideJobActive ? '#24e0d4' : '#ffd147',
        size: 5.5,
        kind: 'mission',
        pulse: true,
      });
    }
    return blips;
  }

  private animate = (): void => {
    requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    if (dt > 0) this.fps = this.fps * 0.92 + (1 / dt) * 0.08;

    if (!this.paused && !this.photoMode) {
      this.elapsed += dt;
      const focusPos = this.getFocusPosition();

      if (this.started && !this.garage.isOpen) {
        // Player on-foot or driving inputs
        const fwd = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
        const right = (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);

        if (!this.vehicles.playerVehicle) {
          this.player.update(
            dt,
            {
              forward: fwd,
              right,
              sprint: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
              jump: this.keys.has('Space'),
              aim: this.mouseDownR,
            },
            this.cameraYaw,
            this.physics,
            this.audio
          );

          // Weapon Combat Fire!
          if (this.mouseDownL) {
            const lookDir = new THREE.Vector3();
            this.camera.getWorldDirection(lookDir);
            const shot = this.player.tryFire(this.camera.position, lookDir, this.physics, this.particles, this.audio);
            if (shot) {
              this.npcs.alertCivilians(this.player.position, 36);
              this.vehicles.alertTrafficPanic(this.player.position, 42);
              if (this.player.weapon !== 'fists') {
                this.police.addHeat(16, this.audio);
              }
              const hitNpc = this.npcs.checkShotHit(shot.origin, shot.dir, shot.range, shot.damage, this.particles);
              if (!hitNpc) {
                // Check vehicle damage hit!
                for (const v of this.vehicles.vehicles) {
                  if (v.position.distanceTo(shot.hitPoint) < 3.0) {
                    this.vehicles.damageVehicle(v, shot.damage * 0.65, this.particles, this.audio);
                  }
                }
              }
            }
          }
        }

        const distDriven = this.vehicles.update(
          dt,
          this.elapsed,
          {
            throttle: fwd,
            steer: -right, // A (+1 left), D (-1 right)
            handbrake: this.keys.has('Space'),
            nitrous: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
            horn: this.keys.has('KeyH'),
          },
          this.save.data.upgrades,
          this.physics,
          this.city,
          this.particles,
          this.audio,
          focusPos
        );
        this.save.data.stats.distanceDriven += distDriven;

        this.npcs.update(dt, focusPos, this.vehicles.vehicles, this.physics, this.particles, this.audio);

        const playerSpeed = this.vehicles.playerVehicle
          ? Math.hypot(this.vehicles.playerVehicle.velocity.x, this.vehicles.playerVehicle.velocity.z)
          : Math.hypot(this.player.velocity.x, this.player.velocity.z);

        this.police.update(dt, focusPos, playerSpeed, this.vehicles, this.npcs, this.physics);
        this.missions.update(dt, this.elapsed, focusPos, this.vehicles, this.npcs, this.police, this.save, this.audio);
        this.collectWorldItems(focusPos);

        // Continuous Engine + Siren + Live Radio Audio!
        const pv = this.vehicles.playerVehicle;
        const speedRatio = pv ? Math.min(1.2, Math.hypot(pv.velocity.x, pv.velocity.z) / pv.spec.maxSpeed) : 0;
        this.audio.updateContinuous(
          dt,
          this.elapsed,
          pv !== null,
          speedRatio,
          pv ? pv.spec.enginePitchBase : 60,
          fwd > 0,
          (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && pv !== null && pv.nitrous > 1,
          this.police.getNearestPoliceDistance(focusPos),
          this.police.wantedStars
        );

        // Periodic auto-save every 25s
        this.autoSaveTimer += dt;
        if (this.autoSaveTimer > 25) {
          this.autoSaveTimer = 0;
          this.save.save();
        }
      }

      // Palma Park Fountain animated water sparkle spray
      this.fountainSprayTimer += dt;
      if (this.fountainSprayTimer > 0.08 && focusPos.distanceTo(this.city.fountainPos) < 95) {
        this.fountainSprayTimer = 0;
        this.particles.emit(
          new THREE.Vector3(50, 5.2, 50),
          new THREE.Vector3((Math.random() - 0.5) * 2.4, 3.8 + Math.random() * 1.4, (Math.random() - 0.5) * 2.4),
          0xbaf6ff,
          0.95,
          0.14,
          0.05,
          -9.5
        );
      }

      this.city.update(dt, this.elapsed, this.scene, focusPos);
      this.particles.update(dt, focusPos);
      this.updateCamera(dt);

      if (this.started) {
        this.pushHUDState(focusPos);
      }
    }

    if (!this.started || this.paused || this.photoMode) {
      return;
    }

    if (this.bloomPass.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  };

  private pushHUDState(focusPos: THREE.Vector3): void {
    const pv = this.vehicles.playerVehicle;
    const speedMs = pv ? Math.hypot(pv.velocity.x, pv.velocity.z) : 0;
    const speedKmh = speedMs * 3.6;
    const fwdDot = pv ? pv.velocity.x * Math.sin(pv.yaw) + pv.velocity.z * Math.cos(pv.yaw) : 0;
    const gear = !pv ? 'N' : fwdDot < -0.5 ? 'R' : speedKmh < 24 ? '1' : speedKmh < 55 ? '2' : speedKmh < 90 ? '3' : speedKmh < 125 ? '4' : '5';

    const distInfo = this.city.getDistrictAt(focusPos.x, focusPos.z);
    const obj = this.missions.getObjectiveText(this.save, this.npcs);

    this.ui.updateHUD({
      health: this.player.health,
      maxHealth: this.player.maxHealth,
      armor: this.player.armor,
      maxArmor: this.player.maxArmor,
      cash: this.save.data.cash,
      rep: this.save.data.rep,
      wantedStars: this.police.wantedStars,
      wantedEvading: this.police.isEvading,
      districtName: distInfo.name,
      districtSub: distInfo.subtitle,
      timeString: this.city.getFormattedTime(),
      weather: this.city.weather,
      weapon: this.player.weapon,
      ammo: this.player.ammo,
      inVehicle: pv !== null,
      vehicleName: pv ? pv.spec.name : '',
      speedKmh,
      gear,
      vehicleHpPct: pv ? pv.hp / pv.maxHp : 1,
      nitrousPct: pv ? pv.nitrous : 100,
      radioStation: this.audio.getRadioStationName(),
      cameraMode: this.cameraMode,
      promptText: this.computePrompt(),
      missionTitle: obj.title,
      missionObjective: obj.objective,
      missionTimer: this.missions.timer,
      missionProgressText: obj.progress,
      commsSpeaker: this.missions.commsSpeaker,
      commsText: this.missions.commsText,
      relicsFound: this.save.data.collectedRelics.length,
      relicsTotal: this.city.relics.length,
      fps: this.fps,
      playerX: focusPos.x,
      playerZ: focusPos.z,
      playerYaw: pv ? pv.yaw : this.player.yaw,
      cameraYaw: this.cameraYaw,
      gpsTarget: this.missions.getActiveTargetPos(this.save),
      blips: this.buildMinimapBlips(),
    });
  }
}
