import { GARAGE_PAINTS, PaintOption } from '../systems/GarageSystem';
import { STORY_MISSIONS } from '../systems/MissionSystem';
import { GameSettings, HUDState, QualityPreset, SaveData, VEHICLE_SPECS, VehicleClass, WeatherType } from '../types';
import { ROAD_COORDS } from '../world/CityBuilder';

export interface UICallbacks {
  onStartGame: (isNew: boolean) => void;
  onResume: () => void;
  onStartMission: (missionId: string) => void;
  onSetWeather: (w: WeatherType) => void;
  onSetTimeOfDay: (h: number) => void;
  onUpdateSettings: (partial: Partial<GameSettings>) => void;
  onSaveGame: () => void;
  onGarageClose: () => void;
  onGaragePaint: (p: PaintOption) => void;
  onGarageRepair: () => void;
  onGarageUpgrade: (kind: 'engine' | 'handling' | 'armor' | 'nitrous') => void;
  onGarageVehicle: (cls: VehicleClass) => void;
}

export class UIManager {
  private root: HTMLElement;
  private cb: UICallbacks;

  private loadingEl!: HTMLElement;
  private loadingFill!: HTMLElement;
  private loadingStatus!: HTMLElement;
  private titleEl!: HTMLElement;
  private hudEl!: HTMLElement;
  private pauseEl!: HTMLElement;
  private garageEl!: HTMLElement;

  // Live HUD refs
  private minimapCanvas!: HTMLCanvasElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private elCash!: HTMLElement;
  private elRep!: HTMLElement;
  private elDistrict!: HTMLElement;
  private elTime!: HTMLElement;
  private elWanted!: HTMLElement;
  private elWeapon!: HTMLElement;
  private elHpFill!: HTMLElement;
  private elArmorFill!: HTMLElement;
  private elMissionTitle!: HTMLElement;
  private elMissionObj!: HTMLElement;
  private elMissionMeta!: HTMLElement;
  private elComms!: HTMLElement;
  private elCommsSpeaker!: HTMLElement;
  private elCommsText!: HTMLElement;
  private elPrompt!: HTMLElement;
  private elVehiclePanel!: HTMLElement;
  private elVehName!: HTMLElement;
  private elVehGear!: HTMLElement;
  private elVehSpeed!: HTMLElement;
  private elVehHp!: HTMLElement;
  private elVehNos!: HTMLElement;
  private elVehRadio!: HTMLElement;
  private elCrosshair!: HTMLElement;
  private elFpsChip!: HTMLElement;
  private elRelicChip!: HTMLElement;
  private elBanner!: HTMLElement;
  private elBannerTitle!: HTMLElement;
  private elBannerSub!: HTMLElement;
  private bannerTimeout = 0;

  constructor(container: HTMLElement, hasSave: boolean, cb: UICallbacks) {
    this.root = container;
    this.cb = cb;
    this.buildDOM(hasSave);
  }

  private buildDOM(hasSave: boolean): void {
    this.root.innerHTML = `
      <!-- LOADING SCREEN -->
      <div id="loading-screen" class="loading-screen interactive">
        <div class="title-eyebrow">VERO BATTLE • ORIGINAL OPEN-WORLD 3D</div>
        <div class="loading-title">SOLARIS BAY</div>
        <div class="loading-bar-wrap"><div id="loading-fill" class="loading-bar-fill"></div></div>
        <div id="loading-status" class="loading-status">INITIALIZING ENGINE...</div>
      </div>

      <!-- TITLE SCREEN -->
      <div id="title-screen" class="title-screen interactive" style="display:none;">
        <div class="title-left">
          <div class="title-eyebrow">OPEN-WORLD COASTAL ACTION SANDBOX</div>
          <h1 class="title-logo">SOLARIS BAY</h1>
          <div class="title-tagline">Sun, Chrome &amp; Syndicate</div>
          <p class="title-desc">
            Return to a sun-drenched coastal metropolis. Drive custom Blender-crafted vehicles across 6 districts,
            outrun the 5-star SBPD response, tune rides at Vega Bay Garage, and dismantle the Maré Negra syndicate.
          </p>
          <div class="title-actions">
            ${hasSave ? `<button id="btn-continue" class="btn btn-primary"><span>Continue Career</span><span>→</span></button>` : ''}
            <button id="btn-newgame" class="btn ${hasSave ? 'btn-teal' : 'btn-primary'}"><span>${hasSave ? 'New Game' : 'Enter Solaris Bay'}</span><span>▶</span></button>
          </div>
        </div>
        <div class="title-right">
          <h3>Controls Quick Guide</h3>
          <div class="controls-mini">
            <span class="keycap">W A S D</span><span>Move / Drive</span>
            <span class="keycap">MOUSE</span><span>Camera / Aim &amp; Shoot</span>
            <span class="keycap">F / E</span><span>Enter Vehicle / Interact</span>
            <span class="keycap">SPACE</span><span>Jump / Handbrake Drift</span>
            <span class="keycap">SHIFT</span><span>Sprint / Nitrous Boost</span>
            <span class="keycap">1 / 2 / 3</span><span>Fists / Pistol / SMG</span>
            <span class="keycap">C / R</span><span>Camera View / Car Radio</span>
            <span class="keycap">J / ESC</span><span>Courier Job / Pause Menu</span>
          </div>
        </div>
      </div>

      <!-- LIVE HUD -->
      <div id="hud-root" class="hud-root">
        <div class="letterbox-top"></div>
        <div class="letterbox-bottom"></div>

        <div class="hud-top-left">
          <div id="hud-fps" class="hud-chip">60 FPS • ESC PAUSE</div>
          <div id="hud-relics" class="hud-chip">RELICS 0 / 10</div>
        </div>

        <div class="hud-top-center">
          <div class="hud-mission-box">
            <div id="hud-mission-title" class="hud-mission-title">FREE ROAM</div>
            <div id="hud-mission-obj" class="hud-mission-obj">Explore Solaris Bay</div>
            <div id="hud-mission-meta" class="hud-mission-meta"></div>
          </div>
          <div id="hud-comms" class="hud-comms">
            <div id="hud-comms-speaker" class="hud-comms-speaker"></div>
            <div id="hud-comms-text"></div>
          </div>
        </div>

        <div class="hud-top-right">
          <div class="hud-money-row">
            <div id="hud-cash" class="hud-cash">S$1,200</div>
            <div id="hud-rep" class="hud-rep">0 REP</div>
          </div>
          <div class="hud-meta-pill">
            <span id="hud-district" class="hud-district">OLD QUARTER</span>
            <span>•</span>
            <span id="hud-time">16:36</span>
          </div>
          <div id="hud-wanted" class="hud-wanted">
            <span class="star">★</span><span class="star">★</span><span class="star">★</span><span class="star">★</span><span class="star">★</span>
          </div>
          <div id="hud-weapon" class="hud-weapon">PULSE PISTOL • 120</div>
        </div>

        <div id="hud-banner" class="hud-banner">
          <div id="hud-banner-title" class="hud-banner-title"></div>
          <div id="hud-banner-sub" class="hud-banner-sub"></div>
        </div>

        <div id="hud-crosshair" class="crosshair"></div>

        <div class="hud-bottom-left">
          <div class="minimap-frame">
            <canvas id="minimap-canvas" width="220" height="220"></canvas>
          </div>
          <div class="vitals-bars">
            <div class="vital-track"><div id="hp-fill" class="vital-fill-hp" style="width:100%"></div></div>
            <div class="vital-track"><div id="armor-fill" class="vital-fill-armor" style="width:50%"></div></div>
          </div>
        </div>

        <div id="hud-prompt" class="hud-prompt"></div>

        <div id="hud-vehicle" class="hud-vehicle">
          <div class="veh-header">
            <span id="veh-name" class="veh-name">VEGA GT-R</span>
            <span id="veh-gear" class="veh-gear">1</span>
          </div>
          <div class="veh-speed-row">
            <span id="veh-speed" class="veh-speed-num">0</span>
            <span class="veh-speed-unit">KM/H</span>
          </div>
          <div class="veh-bars">
            <div>
              <div class="veh-bar-label"><span>CHASSIS</span><span>NITROUS [SHIFT]</span></div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
                <div class="vital-track"><div id="veh-hp-fill" class="vital-fill-hp" style="width:100%"></div></div>
                <div class="vital-track"><div id="veh-nos-fill" class="vital-fill-armor" style="width:100%"></div></div>
              </div>
            </div>
          </div>
          <div id="veh-radio" class="veh-radio">[R] SOLARIS FM • Synthwave</div>
        </div>
      </div>

      <!-- PAUSE MENU -->
      <div id="pause-overlay" class="modal-overlay interactive">
        <div class="modal-panel">
          <div class="modal-header">
            <div class="modal-title">SOLARIS BAY • PAUSE</div>
            <div style="display:flex;gap:8px;">
              <button id="btn-save-now" class="btn btn-teal btn-sm">Save Progress</button>
              <button id="btn-resume" class="btn btn-primary btn-sm">Resume [ESC]</button>
            </div>
          </div>
          <div class="pause-grid">
            <div class="section-card">
              <h4>Story Missions</h4>
              <div id="pause-missions" class="mission-list"></div>
            </div>
            <div class="section-card">
              <h4>Atmosphere &amp; Graphics</h4>
              <div class="setting-row">
                <span>Weather</span>
                <div class="pill-group" id="weather-pills">
                  <button class="pill-btn" data-w="clear">Clear</button>
                  <button class="pill-btn" data-w="sunset">Golden</button>
                  <button class="pill-btn" data-w="rain">Rain</button>
                </div>
              </div>
              <div class="setting-row">
                <span>Time of Day</span>
                <input id="slider-time" type="range" min="0" max="23.9" step="0.2" value="16.6" />
              </div>
              <div class="setting-row">
                <span>Quality</span>
                <div class="pill-group" id="quality-pills">
                  <button class="pill-btn" data-q="low">Low</button>
                  <button class="pill-btn" data-q="medium">Med</button>
                  <button class="pill-btn" data-q="high">High</button>
                  <button class="pill-btn" data-q="ultra">Ultra</button>
                </div>
              </div>
              <div class="setting-row">
                <span>Neon Bloom</span>
                <button id="btn-toggle-bloom" class="pill-btn active">ON</button>
              </div>
              <h4 style="margin-top:14px;">Audio</h4>
              <div class="setting-row"><span>Master</span><input id="slider-master" type="range" min="0" max="1" step="0.05" /></div>
              <div class="setting-row"><span>SFX</span><input id="slider-sfx" type="range" min="0" max="1" step="0.05" /></div>
              <div class="setting-row"><span>Radio</span><input id="slider-radio" type="range" min="0" max="1" step="0.05" /></div>
            </div>
          </div>
        </div>
      </div>

      <!-- VEGA BAY GARAGE CUSTOMIZER DRAWER -->
      <div id="garage-drawer" class="garage-drawer interactive"></div>
    `;

    this.loadingEl = this.q('#loading-screen');
    this.loadingFill = this.q('#loading-fill');
    this.loadingStatus = this.q('#loading-status');
    this.titleEl = this.q('#title-screen');
    this.hudEl = this.q('#hud-root');
    this.pauseEl = this.q('#pause-overlay');
    this.garageEl = this.q('#garage-drawer');

    this.minimapCanvas = this.q('#minimap-canvas') as HTMLCanvasElement;
    this.minimapCtx = this.minimapCanvas.getContext('2d')!;
    this.elCash = this.q('#hud-cash');
    this.elRep = this.q('#hud-rep');
    this.elDistrict = this.q('#hud-district');
    this.elTime = this.q('#hud-time');
    this.elWanted = this.q('#hud-wanted');
    this.elWeapon = this.q('#hud-weapon');
    this.elHpFill = this.q('#hp-fill');
    this.elArmorFill = this.q('#armor-fill');
    this.elMissionTitle = this.q('#hud-mission-title');
    this.elMissionObj = this.q('#hud-mission-obj');
    this.elMissionMeta = this.q('#hud-mission-meta');
    this.elComms = this.q('#hud-comms');
    this.elCommsSpeaker = this.q('#hud-comms-speaker');
    this.elCommsText = this.q('#hud-comms-text');
    this.elPrompt = this.q('#hud-prompt');
    this.elVehiclePanel = this.q('#hud-vehicle');
    this.elVehName = this.q('#veh-name');
    this.elVehGear = this.q('#veh-gear');
    this.elVehSpeed = this.q('#veh-speed');
    this.elVehHp = this.q('#veh-hp-fill');
    this.elVehNos = this.q('#veh-nos-fill');
    this.elVehRadio = this.q('#veh-radio');
    this.elCrosshair = this.q('#hud-crosshair');
    this.elFpsChip = this.q('#hud-fps');
    this.elRelicChip = this.q('#hud-relics');
    this.elBanner = this.q('#hud-banner');
    this.elBannerTitle = this.q('#hud-banner-title');
    this.elBannerSub = this.q('#hud-banner-sub');

    // Bind Title buttons
    const btnCont = this.root.querySelector('#btn-continue');
    btnCont?.addEventListener('click', () => this.cb.onStartGame(false));
    this.q('#btn-newgame').addEventListener('click', () => this.cb.onStartGame(hasSave));

    // Bind Pause controls
    this.q('#btn-resume').addEventListener('click', () => this.cb.onResume());
    this.q('#btn-save-now').addEventListener('click', () => {
      this.cb.onSaveGame();
      this.showBanner('PROGRESS SAVED', 'Local browser profile updated', 'success');
    });

    this.root.querySelectorAll('#weather-pills .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = (btn as HTMLElement).dataset.w as WeatherType;
        this.cb.onSetWeather(w);
        this.root.querySelectorAll('#weather-pills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    (this.q('#slider-time') as HTMLInputElement).addEventListener('input', (e) => {
      this.cb.onSetTimeOfDay(parseFloat((e.target as HTMLInputElement).value));
    });

    this.root.querySelectorAll('#quality-pills .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const q = (btn as HTMLElement).dataset.q as QualityPreset;
        this.cb.onUpdateSettings({ quality: q });
        this.root.querySelectorAll('#quality-pills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
      });
    });

    this.q('#btn-toggle-bloom').addEventListener('click', (e) => {
      const btn = e.currentTarget as HTMLElement;
      const next = !btn.classList.contains('active');
      btn.classList.toggle('active', next);
      btn.textContent = next ? 'ON' : 'OFF';
      this.cb.onUpdateSettings({ bloom: next });
    });

    const bindVol = (sel: string, key: 'masterVolume' | 'sfxVolume' | 'radioVolume') => {
      (this.q(sel) as HTMLInputElement).addEventListener('input', (e) => {
        this.cb.onUpdateSettings({ [key]: parseFloat((e.target as HTMLInputElement).value) });
      });
    };
    bindVol('#slider-master', 'masterVolume');
    bindVol('#slider-sfx', 'sfxVolume');
    bindVol('#slider-radio', 'radioVolume');
  }

  private q(sel: string): HTMLElement {
    return this.root.querySelector(sel)!;
  }

  public setLoadingProgress(ratio: number, label: string): void {
    this.loadingFill.style.width = `${Math.round(ratio * 100)}%`;
    this.loadingStatus.textContent = label;
  }

  public showTitle(): void {
    this.loadingEl.style.display = 'none';
    this.titleEl.style.display = 'flex';
  }

  public startGameplayHUD(): void {
    this.loadingEl.style.display = 'none';
    this.titleEl.style.display = 'none';
    this.hudEl.classList.add('visible');
  }

  public showBanner(title: string, subtitle: string, kind: 'success' | 'fail' | 'info' = 'info'): void {
    this.elBannerTitle.textContent = title;
    this.elBannerSub.textContent = subtitle;
    this.elBanner.classList.toggle('fail', kind === 'fail');
    this.elBanner.classList.add('visible');
    window.clearTimeout(this.bannerTimeout);
    this.bannerTimeout = window.setTimeout(() => {
      this.elBanner.classList.remove('visible');
    }, 3400);
  }

  public setPauseVisible(visible: boolean, save: SaveData, weather: WeatherType, timeOfDay: number): void {
    this.pauseEl.classList.toggle('visible', visible);
    if (!visible) return;

    // Sync sliders & active buttons
    (this.q('#slider-time') as HTMLInputElement).value = String(timeOfDay);
    (this.q('#slider-master') as HTMLInputElement).value = String(save.settings.masterVolume);
    (this.q('#slider-sfx') as HTMLInputElement).value = String(save.settings.sfxVolume);
    (this.q('#slider-radio') as HTMLInputElement).value = String(save.settings.radioVolume);

    this.root.querySelectorAll('#weather-pills .pill-btn').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.w === weather);
    });
    this.root.querySelectorAll('#quality-pills .pill-btn').forEach((b) => {
      b.classList.toggle('active', (b as HTMLElement).dataset.q === save.settings.quality);
    });
    const bloomBtn = this.q('#btn-toggle-bloom');
    bloomBtn.classList.toggle('active', save.settings.bloom);
    bloomBtn.textContent = save.settings.bloom ? 'ON' : 'OFF';

    // Populate Story Missions launcher
    const list = this.q('#pause-missions');
    list.innerHTML = '';
    for (const m of STORY_MISSIONS) {
      const done = save.completedMissions.includes(m.id);
      const item = document.createElement('div');
      item.className = `mission-item ${done ? 'done' : ''}`;
      item.innerHTML = `
        <div>
          <div style="font-weight:700;color:${done ? '#2ed47a' : '#fff'}">${m.title}</div>
          <div style="font-size:11px;color:#9aa7b8">${m.district} • Reward S$${m.rewardCash}</div>
        </div>
        <button class="pill-btn">${done ? 'Replay' : 'Launch'}</button>
      `;
      item.querySelector('button')!.addEventListener('click', () => {
        this.cb.onStartMission(m.id);
      });
      list.appendChild(item);
    }
  }

  public renderGarage(visible: boolean, save: SaveData, currentVehicleClass: VehicleClass | null): void {
    this.garageEl.classList.toggle('visible', visible);
    if (!visible) return;

    const u = save.upgrades;
    const fleetClasses: VehicleClass[] = ['sports', 'compact', 'sedan', 'truck', 'hyper'];

    this.garageEl.innerHTML = `
      <div class="modal-header" style="margin-bottom:4px;padding-bottom:10px;">
        <div>
          <div class="modal-title" style="font-size:20px;">VEGA BAY GARAGE</div>
          <div style="font-size:12px;color:#2ed47a;font-family:var(--font-display);font-weight:700;">CASH: S$${save.cash.toLocaleString()} • WANTED CLEARED</div>
        </div>
      </div>

      <div class="section-card">
        <h4>Metallic Respray (S$250–350)</h4>
        <div class="paint-grid" id="garage-paints"></div>
      </div>

      <div class="section-card">
        <h4>Tuning &amp; Repair</h4>
        <div style="display:flex;flex-direction:column;gap:7px;">
          <button id="g-repair" class="btn btn-teal btn-sm"><span>Full Chassis Repair</span><span>S$200</span></button>
          <button id="g-engine" class="btn btn-sm"><span>Engine Tune (Lvl ${u.engineLevel}/3)</span><span>${u.engineLevel >= 3 ? 'MAX' : `S$${750 * (u.engineLevel + 1)}`}</span></button>
          <button id="g-handling" class="btn btn-sm"><span>Sport Tires (Lvl ${u.handlingLevel}/3)</span><span>${u.handlingLevel >= 3 ? 'MAX' : `S$${650 * (u.handlingLevel + 1)}`}</span></button>
          <button id="g-armor" class="btn btn-sm"><span>Reinforced Frame (Lvl ${u.armorLevel}/3)</span><span>${u.armorLevel >= 3 ? 'MAX' : `S$${700 * (u.armorLevel + 1)}`}</span></button>
          <button id="g-nitrous" class="btn btn-sm"><span>Turbo Nitrous Kit</span><span>${u.nitrousUnlocked ? 'INSTALLED' : 'S$1200'}</span></button>
        </div>
      </div>

      <div class="section-card">
        <h4>Solaris Fleet Showroom</h4>
        <div id="garage-fleet" style="display:flex;flex-direction:column;gap:6px;"></div>
      </div>

      <button id="g-exit" class="btn btn-primary"><span>Drive Out of Garage</span><span>[ESC]</span></button>
    `;

    const pGrid = this.garageEl.querySelector('#garage-paints')!;
    for (const p of GARAGE_PAINTS) {
      const sw = document.createElement('button');
      sw.className = 'paint-swatch';
      sw.style.background = p.css;
      sw.title = `${p.name} (S$${p.cost})`;
      sw.addEventListener('click', () => this.cb.onGaragePaint(p));
      pGrid.appendChild(sw);
    }

    this.garageEl.querySelector('#g-repair')!.addEventListener('click', () => this.cb.onGarageRepair());
    this.garageEl.querySelector('#g-engine')!.addEventListener('click', () => this.cb.onGarageUpgrade('engine'));
    this.garageEl.querySelector('#g-handling')!.addEventListener('click', () => this.cb.onGarageUpgrade('handling'));
    this.garageEl.querySelector('#g-armor')!.addEventListener('click', () => this.cb.onGarageUpgrade('armor'));
    this.garageEl.querySelector('#g-nitrous')!.addEventListener('click', () => this.cb.onGarageUpgrade('nitrous'));
    this.garageEl.querySelector('#g-exit')!.addEventListener('click', () => this.cb.onGarageClose());

    const fList = this.garageEl.querySelector('#garage-fleet')!;
    for (const cls of fleetClasses) {
      const spec = VEHICLE_SPECS[cls];
      const owned = save.unlockedVehicles.includes(cls);
      const isCurrent = cls === currentVehicleClass;
      const b = document.createElement('button');
      b.className = `btn btn-sm ${isCurrent ? 'btn-teal' : ''}`;
      b.innerHTML = `<span>${spec.name}</span><span>${isCurrent ? 'ACTIVE' : owned ? 'EQUIP' : `BUY S$${spec.unlockCost}`}</span>`;
      b.addEventListener('click', () => this.cb.onGarageVehicle(cls));
      fList.appendChild(b);
    }
  }

  public updateHUD(s: HUDState): void {
    this.hudEl.classList.toggle('cinematic', s.cameraMode === 'cinematic');

    this.elCash.textContent = `S$${s.cash.toLocaleString()}`;
    this.elRep.textContent = `${s.rep} REP`;
    this.elDistrict.textContent = s.districtName;
    const weatherIcon = s.weather === 'rain' ? '🌧' : s.weather === 'sunset' ? '🌅' : '☀';
    this.elTime.textContent = `${s.timeString} ${weatherIcon}`;

    // Wanted stars
    const stars = this.elWanted.querySelectorAll('.star');
    stars.forEach((st, i) => st.classList.toggle('active', i < s.wantedStars));
    this.elWanted.classList.toggle('pursuit', s.wantedStars > 0 && !s.wantedEvading);
    this.elWanted.classList.toggle('evading', s.wantedStars > 0 && s.wantedEvading);
    let evadeTag = this.elWanted.querySelector('.evading-tag');
    if (s.wantedStars > 0 && s.wantedEvading) {
      if (!evadeTag) {
        evadeTag = document.createElement('span');
        evadeTag.className = 'evading-tag';
        evadeTag.textContent = 'EVADING';
        this.elWanted.appendChild(evadeTag);
      }
    } else if (evadeTag) {
      evadeTag.remove();
    }

    const wLabel = s.weapon === 'fists' ? 'UNARMED' : s.weapon === 'pistol' ? `PULSE PISTOL • ${s.ammo}` : `COMPACT SMG • ${s.ammo}`;
    this.elWeapon.textContent = wLabel;

    this.elHpFill.style.width = `${Math.max(0, (s.health / s.maxHealth) * 100)}%`;
    this.elArmorFill.style.width = `${Math.max(0, (s.armor / s.maxArmor) * 100)}%`;

    this.elMissionTitle.textContent = s.missionTitle;
    this.elMissionObj.textContent = s.missionObjective;
    const metaParts: string[] = [];
    if (s.missionProgressText) metaParts.push(s.missionProgressText);
    if (s.missionTimer !== null) {
      const sec = Math.max(0, Math.ceil(s.missionTimer));
      metaParts.push(`TIME ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`);
    }
    this.elMissionMeta.textContent = metaParts.join('  •  ');

    // Radio comms subtitle
    if (s.commsText) {
      this.elComms.classList.add('visible');
      this.elCommsSpeaker.textContent = s.commsSpeaker;
      this.elCommsText.textContent = s.commsText;
    } else {
      this.elComms.classList.remove('visible');
    }

    // Context prompt
    if (s.promptText) {
      this.elPrompt.classList.add('visible');
      this.elPrompt.textContent = s.promptText;
    } else {
      this.elPrompt.classList.remove('visible');
    }

    // Vehicle HUD
    this.elVehiclePanel.classList.toggle('visible', s.inVehicle);
    this.elCrosshair.classList.toggle('visible', !s.inVehicle);
    if (s.inVehicle) {
      this.elVehName.textContent = s.vehicleName;
      this.elVehGear.textContent = s.gear;
      this.elVehSpeed.textContent = String(Math.round(s.speedKmh));
      this.elVehHp.style.width = `${Math.round(s.vehicleHpPct * 100)}%`;
      this.elVehNos.style.width = `${Math.round(s.nitrousPct)}%`;
      this.elVehRadio.textContent = `[R] ${s.radioStation}`;
    }

    this.elFpsChip.textContent = `${Math.round(s.fps)} FPS • [C] ${s.cameraMode.replace('_', ' ').toUpperCase()} • [ESC] PAUSE`;
    this.elRelicChip.textContent = `RELICS ${s.relicsFound} / ${s.relicsTotal}`;

    this.drawMinimap(s);
  }

  private drawMinimap(s: HUDState): void {
    const ctx = this.minimapCtx;
    const w = this.minimapCanvas.width;
    const h = this.minimapCanvas.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const scale = 0.52; // pixels per world meter

    // Ocean background
    ctx.fillStyle = '#0d3b54';
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(cx, cy);
    // Rotate map so UP matches camera look forward!
    ctx.rotate(s.cameraYaw);
    ctx.translate(-s.playerX * scale, -s.playerZ * scale);

    // Coastal island landmass
    ctx.fillStyle = '#252c36';
    ctx.fillRect(-290 * scale, -290 * scale, 580 * scale, 520 * scale);

    // Golden beach strip
    ctx.fillStyle = '#c4a66a';
    ctx.fillRect(-290 * scale, 212 * scale, 580 * scale, 48 * scale);

    // Marina pier
    ctx.fillStyle = '#82644a';
    ctx.fillRect(-12 * scale, 236 * scale, 24 * scale, 92 * scale);

    // Palma Central Park green
    ctx.fillStyle = '#286640';
    ctx.fillRect(10 * scale, 10 * scale, 80 * scale, 80 * scale);

    // Vista Heights green terrace
    ctx.fillStyle = '#2f5841';
    ctx.fillRect(-285 * scale, -290 * scale, 570 * scale, 75 * scale);

    // Road Grid Avenues
    ctx.strokeStyle = '#535e6e';
    ctx.lineWidth = 18 * scale;
    for (const c of ROAD_COORDS) {
      ctx.beginPath();
      ctx.moveTo(c * scale, -218 * scale);
      ctx.lineTo(c * scale, 218 * scale);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-218 * scale, c * scale);
      ctx.lineTo(218 * scale, c * scale);
      ctx.stroke();
    }

    // GPS route line from player to active objective
    if (s.gpsTarget) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(s.playerX * scale, s.playerZ * scale);
      ctx.lineTo(s.gpsTarget.x * scale, s.gpsTarget.z * scale);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // World Blips (Garage, Mission, Police, Enemies, Relics)
    for (const b of s.blips) {
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.arc(b.x * scale, b.z * scale, b.size, 0, Math.PI * 2);
      ctx.fill();
      if (b.pulse) {
        ctx.strokeStyle = b.color;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(b.x * scale, b.z * scale, b.size + 4, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    ctx.restore();

    // Crisp Player Arrow centered on minimap
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0d121a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // North Compass indicator on rim
    const nx = cx + Math.sin(s.cameraYaw) * (w * 0.42);
    const ny = cy - Math.cos(s.cameraYaw) * (h * 0.42);
    ctx.fillStyle = '#0d121a';
    ctx.beginPath();
    ctx.arc(nx, ny, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 10px Chakra Petch, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);
  }
}
