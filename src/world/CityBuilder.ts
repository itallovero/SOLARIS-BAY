import * as THREE from 'three';
import { AssetLoader } from '../engine/AssetLoader';
import { PhysicsWorld } from '../engine/PhysicsWorld';
import { DistrictInfo, RoadNode, WeatherType } from '../types';

export const ROAD_COORDS = [-200, -100, 0, 100, 200];
export const ROAD_WIDTH = 18;
export const SIDEWALK_WIDTH = 6;

export const DISTRICTS: DistrictInfo[] = [
  { id: 'playa_solaris', name: 'PLAYA SOLARIS', subtitle: 'Boardwalk & Marina Pier', bounds: { minX: -280, maxX: 110, minZ: 205, maxZ: 340 } },
  { id: 'vista_heights', name: 'VISTA HEIGHTS', subtitle: 'Hillside Estates & Overlook', bounds: { minX: -260, maxX: 260, minZ: -310, maxZ: -202 } },
  { id: 'downtown', name: 'DOWNTOWN CORE', subtitle: 'Financial Skyline', bounds: { minX: -260, maxX: 0, minZ: -202, maxZ: 0 } },
  { id: 'palma_park', name: 'PALMA CENTRAL PARK', subtitle: 'Monumental Gardens', bounds: { minX: 0, maxX: 100, minZ: 0, maxZ: 100 } },
  { id: 'port_solaris', name: 'PORT SOLARIS', subtitle: 'Industrial Docks & Cranes', bounds: { minX: 100, maxX: 300, minZ: -100, maxZ: 240 } },
  { id: 'old_quarter', name: 'OLD QUARTER', subtitle: 'Mid-Town Art Deco & Vega Bay', bounds: { minX: -260, maxX: 100, minZ: 0, maxZ: 205 } },
];

export interface RelicItem {
  id: number;
  name: string;
  position: THREE.Vector3;
  mesh: THREE.Group;
  collected: boolean;
}

export interface PickupItem {
  id: string;
  kind: 'health' | 'armor';
  position: THREE.Vector3;
  mesh: THREE.Group;
  cooldown: number;
}

export interface TrafficSignalGroup {
  x: number;
  z: number;
  nsLights: { red: THREE.MeshStandardMaterial; yellow: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial }[];
  ewLights: { red: THREE.MeshStandardMaterial; yellow: THREE.MeshStandardMaterial; green: THREE.MeshStandardMaterial }[];
}

export class CityBuilder {
  public roadNodes: RoadNode[] = [];
  public relics: RelicItem[] = [];
  public pickups: PickupItem[] = [];
  public trafficSignals: TrafficSignalGroup[] = [];

  // Key landmark coordinates used by Missions, Police, Hospital, Garage
  public readonly garagePos = new THREE.Vector3(-48, 0, 178);
  public readonly garageEntrancePos = new THREE.Vector3(-48, 0, 192);
  public readonly hospitalPos = new THREE.Vector3(-148, 0, 82);
  public readonly policeHQPos = new THREE.Vector3(52, 0, -18);
  public readonly playerSpawnPos = new THREE.Vector3(-48, 0, 194);
  public readonly fountainPos = new THREE.Vector3(50, 0, 50);

  // Dynamic environment objects updated per frame
  private oceanMesh!: THREE.Mesh;
  private oceanUniforms!: { uTime: { value: number }; uSunDir: { value: THREE.Vector3 }; uSkyColor: { value: THREE.Color } };
  private skyMesh!: THREE.Mesh;
  private skyUniforms!: {
    uTopColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
  };
  private sunLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private yachts: { obj: THREE.Group; baseY: number; phase: number }[] = [];
  private emissiveFacadeMats: THREE.MeshStandardMaterial[] = [];
  private streetlightBulbMats: THREE.MeshStandardMaterial[] = [];
  private asphaltMat!: THREE.MeshStandardMaterial;

  // Traffic light phase timer (NS green -> yellow -> EW green -> yellow)
  public signalTimer = 0;
  public nsGreen = true;
  public ewGreen = false;

  // Time of day in hours [0..24], starts at iconic Solaris Golden Afternoon (16.6h)
  public timeOfDay = 16.6;
  public weather: WeatherType = 'clear';
  public autoCycleTime = true;

  private rngState = 1337;
  private rand(): number {
    this.rngState = (this.rngState * 1664525 + 1013904223) >>> 0;
    return this.rngState / 4294967296;
  }

  public build(scene: THREE.Scene, assets: AssetLoader, physics: PhysicsWorld): void {
    this.setupLightingAndSky(scene);
    this.buildTerrainAndOcean(scene, assets);
    this.buildRoadNetwork(scene, assets);
    this.buildDistricts(scene, assets, physics);
    this.buildVegaBayGarage(scene, physics);
    this.buildMarinaAndBeach(scene, assets, physics);
    this.buildPortSolaris(scene, assets, physics);
    this.buildPalmaPark(scene, assets, physics);
    this.buildVistaHeights(scene, assets, physics);
    this.buildStreetFurniture(scene, assets, physics);
    this.buildStuntRamps(scene, physics);
    this.buildRelicsAndPickups(scene, assets);
    this.updateAtmosphere(0, scene);
  }

  public getDistrictAt(x: number, z: number): DistrictInfo {
    for (const d of DISTRICTS) {
      if (x >= d.bounds.minX && x <= d.bounds.maxX && z >= d.bounds.minZ && z <= d.bounds.maxZ) {
        return d;
      }
    }
    return DISTRICTS[DISTRICTS.length - 1];
  }

  private setupLightingAndSky(scene: THREE.Scene): void {
    // Hemisphere bounce light
    this.hemiLight = new THREE.HemisphereLight(0x9ed8ff, 0x5d4a3a, 0.75);
    scene.add(this.hemiLight);

    // Primary Sun directional light with soft shadows
    this.sunLight = new THREE.DirectionalLight(0xffdca8, 2.3);
    this.sunLight.position.set(140, 95, -160);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 20;
    this.sunLight.shadow.camera.far = 420;
    const d = 115;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    // Custom Atmospheric Sky Dome
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x1f5f9e) },
      uHorizonColor: { value: new THREE.Color(0xffaa68) },
      uSunDir: { value: new THREE.Vector3(0.55, 0.28, -0.78).normalize() },
      uSunColor: { value: new THREE.Color(0xffe1a6) },
    };
    const skyGeo = new THREE.SphereGeometry(950, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        varying vec3 vWorldDir;
        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uTopColor, pow(h, 0.52));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 12.0) * 0.45;
          float disc = smoothstep(0.9965, 0.9992, sunDot) * 2.0;
          sky += uSunColor * (halo + disc);
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(skyGeo, skyMat);
    scene.add(this.skyMesh);

    scene.fog = new THREE.FogExp2(0xe2b38c, 0.0017);
  }

  private buildTerrainAndOcean(scene: THREE.Scene, assets: AssetLoader): void {
    // Main coastal urban concrete/travertine base slab
    const swAlbedo = assets.getTexture('sidewalk_albedo');
    const swNormal = assets.getTexture('sidewalk_normal');
    if (swAlbedo) swAlbedo.repeat.set(60, 60);
    if (swNormal) swNormal.repeat.set(60, 60);

    const baseGeo = new THREE.BoxGeometry(580, 2.0, 440);
    const baseMat = new THREE.MeshStandardMaterial({
      map: swAlbedo ?? null,
      normalMap: swNormal ?? null,
      color: 0xe6dac8,
      roughness: 0.82,
    });
    const baseSlab = new THREE.Mesh(baseGeo, baseMat);
    baseSlab.position.set(0, -1.02, 8);
    baseSlab.receiveShadow = true;
    scene.add(baseSlab);

    // Harbor seawall border rim around peninsula
    const seawallMat = new THREE.MeshStandardMaterial({ color: 0x9c968d, roughness: 0.85 });
    const northWall = new THREE.Mesh(new THREE.BoxGeometry(584, 3.2, 4), seawallMat);
    northWall.position.set(0, -1.3, -292);
    scene.add(northWall);

    // Golden Beach Sand slope south of Z=212 -> Z=285
    const sandAlbedo = assets.getTexture('sand_albedo');
    const sandNormal = assets.getTexture('sand_normal');
    if (sandAlbedo) sandAlbedo.repeat.set(28, 6);
    if (sandNormal) sandNormal.repeat.set(28, 6);
    const beachGeo = new THREE.PlaneGeometry(580, 82, 20, 12);
    beachGeo.rotateX(-Math.PI / 2);
    const bPos = beachGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const zWorld = bPos.getZ(i) + 255;
      if (zWorld > 228) {
        const t = Math.min(1, (zWorld - 228) / 48);
        bPos.setY(i, -t * 2.3);
      } else {
        bPos.setY(i, -0.02);
      }
    }
    beachGeo.computeVertexNormals();
    const beachMat = new THREE.MeshStandardMaterial({
      map: sandAlbedo ?? null,
      normalMap: sandNormal ?? null,
      roughness: 0.9,
      color: 0xf4dca8,
    });
    const beach = new THREE.Mesh(beachGeo, beachMat);
    beach.position.set(0, 0, 255);
    beach.receiveShadow = true;
    scene.add(beach);

    // Vista Heights elevated hillside north of Z=-215 -> Z=-300
    const grassAlbedo = assets.getTexture('grass_albedo')?.clone();
    const grassNormal = assets.getTexture('grass_normal')?.clone();
    if (grassAlbedo) {
      grassAlbedo.needsUpdate = true;
      grassAlbedo.repeat.set(26, 8);
    }
    if (grassNormal) {
      grassNormal.needsUpdate = true;
      grassNormal.repeat.set(26, 8);
    }
    const hillGeo = new THREE.PlaneGeometry(580, 96, 24, 16);
    hillGeo.rotateX(-Math.PI / 2);
    const hPos = hillGeo.attributes.position;
    for (let i = 0; i < hPos.count; i++) {
      const zWorld = hPos.getZ(i) - 255;
      if (zWorld < -215) {
        const t = Math.min(1, (-215 - zWorld) / 85);
        hPos.setY(i, t * 6.5);
      } else {
        hPos.setY(i, 0.0);
      }
    }
    hillGeo.computeVertexNormals();
    const hillMesh = new THREE.Mesh(
      hillGeo,
      new THREE.MeshStandardMaterial({
        map: grassAlbedo ?? null,
        normalMap: grassNormal ?? null,
        roughness: 0.9,
      })
    );
    hillMesh.position.set(0, 0, -255);
    hillMesh.receiveShadow = true;
    scene.add(hillMesh);

    // Animated Turquoise Coastal Ocean Shader
    this.oceanUniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.55, 0.28, -0.78).normalize() },
      uSkyColor: { value: new THREE.Color(0xffb878) },
    };
    const oceanGeo = new THREE.PlaneGeometry(2400, 2400, 36, 36);
    oceanGeo.rotateX(-Math.PI / 2);
    const oceanMat = new THREE.ShaderMaterial({
      uniforms: this.oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWave;
        void main() {
          vec3 p = position;
          float w = sin(p.x * 0.06 + uTime * 1.4) * 0.22
                  + cos(p.z * 0.08 + uTime * 1.1) * 0.18
                  + sin((p.x + p.z) * 0.12 - uTime * 1.8) * 0.10;
          p.y += w;
          vWave = w;
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uSkyColor;
        varying vec3 vWorldPos;
        varying float vWave;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          // Procedural rippled water normal
          float nx = cos(vWorldPos.x * 0.18 + uTime * 1.6) * 0.14 + sin(vWorldPos.z * 0.24 - uTime * 1.2) * 0.08;
          float nz = sin(vWorldPos.z * 0.20 + uTime * 1.3) * 0.14 + cos(vWorldPos.x * 0.15 + uTime * 1.9) * 0.08;
          vec3 n = normalize(vec3(nx, 1.0, nz));

          // Shallow turquoise near coast, deep sapphire further out
          float coastDist = max(0.0, vWorldPos.z - 255.0);
          float shallow = exp(-coastDist * 0.015);
          vec3 deepCol = vec3(0.03, 0.24, 0.38);
          vec3 shallowCol = vec3(0.06, 0.58, 0.62);
          vec3 waterCol = mix(deepCol, shallowCol, shallow);

          // Fresnel sky reflection
          float fresnel = pow(1.0 - max(dot(viewDir, n), 0.0), 3.2);
          waterCol = mix(waterCol, uSkyColor * 0.85, fresnel * 0.62);

          // Sun glitter path
          vec3 refl = reflect(-normalize(uSunDir), n);
          float spec = pow(max(dot(viewDir, refl), 0.0), 72.0);
          waterCol += vec3(1.0, 0.86, 0.62) * spec * 1.35;

          // Subtle shoreline foam near Z=252..262
          float foamLine = smoothstep(10.0, 0.0, abs(vWorldPos.z - (258.0 + sin(vWorldPos.x * 0.09 + uTime) * 2.2)));
          float foamNoise = smoothstep(0.15, 0.45, vWave + 0.22);
          waterCol = mix(waterCol, vec3(0.92, 0.97, 0.98), foamLine * foamNoise * 0.55);

          // Distance atmospheric blend
          float dist = length(cameraPosition - vWorldPos);
          float fogFactor = 1.0 - exp(-dist * dist * 0.0000018);
          waterCol = mix(waterCol, uSkyColor, clamp(fogFactor, 0.0, 0.9));

          gl_FragColor = vec4(waterCol, 1.0);
        }
      `,
    });
    this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
    this.oceanMesh.position.set(0, -1.25, 0);
    scene.add(this.oceanMesh);

    // Distant scenic volcanic/coastal islands on the horizon for panoramic depth
    const islandMat = new THREE.MeshStandardMaterial({ color: 0x355c58, roughness: 0.92 });
    const islandSpecs = [
      { x: -460, z: 540, r: 95, h: 42 },
      { x: 420, z: 580, r: 120, h: 55 },
      { x: -620, z: -80, r: 110, h: 48 },
    ];
    for (const isl of islandSpecs) {
      const m = new THREE.Mesh(new THREE.ConeGeometry(isl.r, isl.h, 7), islandMat);
      m.position.set(isl.x, isl.h * 0.35 - 4, isl.z);
      scene.add(m);
    }
  }

  private buildRoadNetwork(scene: THREE.Scene, assets: AssetLoader): void {
    const aspAlbedo = assets.getTexture('asphalt_albedo');
    const aspNormal = assets.getTexture('asphalt_normal');
    const aspRough = assets.getTexture('asphalt_roughness');

    const cloneRepeat = (t: THREE.Texture | undefined, rx: number, ry: number) => {
      if (!t) return null;
      const c = t.clone();
      c.needsUpdate = true;
      c.repeat.set(rx, ry);
      return c;
    };

    this.asphaltMat = new THREE.MeshStandardMaterial({
      map: cloneRepeat(aspAlbedo, 3, 60),
      normalMap: cloneRepeat(aspNormal, 3, 60),
      roughnessMap: cloneRepeat(aspRough, 3, 60),
      roughness: 0.85,
      metalness: 0.08,
    });
    const asphaltMatEW = this.asphaltMat.clone();
    if (aspAlbedo) asphaltMatEW.map = cloneRepeat(aspAlbedo, 60, 3);
    if (aspNormal) asphaltMatEW.normalMap = cloneRepeat(aspNormal, 60, 3);

    const yellowLineMat = new THREE.MeshStandardMaterial({ color: 0xebb126, roughness: 0.65 });
    const whiteLineMat = new THREE.MeshStandardMaterial({ color: 0xeae8e0, roughness: 0.65 });

    const totalLen = 436; // spans -218 to +218

    // North-South Avenues
    for (const x of ROAD_COORDS) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, totalLen), this.asphaltMat);
      road.rotation.x = -Math.PI / 2;
      road.position.set(x, 0.02, 0);
      road.receiveShadow = true;
      scene.add(road);

      // Center double yellow stripes between intersections
      for (let z = -190; z <= 190; z += 100) {
        if (z > 190) break;
        const midZ = z + 40;
        if (midZ > 195) continue;
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 74), yellowLineMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(x, 0.035, midZ);
        scene.add(stripe);
      }
    }

    // East-West Boulevards
    for (const z of ROAD_COORDS) {
      const road = new THREE.Mesh(new THREE.PlaneGeometry(totalLen, ROAD_WIDTH), asphaltMatEW);
      road.rotation.x = -Math.PI / 2;
      road.position.set(0, 0.025, z);
      road.receiveShadow = true;
      scene.add(road);

      for (let x = -190; x <= 190; x += 100) {
        const midX = x + 40;
        if (midX > 195) continue;
        const stripe = new THREE.Mesh(new THREE.PlaneGeometry(74, 0.32), yellowLineMat);
        stripe.rotation.x = -Math.PI / 2;
        stripe.position.set(midX, 0.036, z);
        scene.add(stripe);
      }
    }

    // Intersections, Crosswalks (single InstancedMesh!), and RoadGraph Nodes for AI traffic
    const gridN = ROAD_COORDS.length;
    const crosswalkMatrices: THREE.Matrix4[] = [];
    const cwDummy = new THREE.Object3D();

    for (let iz = 0; iz < gridN; iz++) {
      for (let ix = 0; ix < gridN; ix++) {
        const id = iz * gridN + ix;
        const x = ROAD_COORDS[ix];
        const z = ROAD_COORDS[iz];
        const neighbors: number[] = [];
        if (ix > 0) neighbors.push(iz * gridN + (ix - 1));
        if (ix < gridN - 1) neighbors.push(iz * gridN + (ix + 1));
        if (iz > 0) neighbors.push((iz - 1) * gridN + ix);
        if (iz < gridN - 1) neighbors.push((iz + 1) * gridN + ix);

        this.roadNodes.push({ id, x, z, neighbors, isIntersection: true });

        for (let s = -6; s <= 6; s += 2.4) {
          for (const [px, pz, rotY] of [
            [x + s, z - 11, 0],
            [x + s, z + 11, 0],
            [x - 11, z + s, Math.PI / 2],
            [x + 11, z + s, Math.PI / 2],
          ]) {
            cwDummy.position.set(px, 0.04, pz);
            cwDummy.rotation.set(-Math.PI / 2, 0, rotY);
            cwDummy.updateMatrix();
            crosswalkMatrices.push(cwDummy.matrix.clone());
          }
        }
      }
    }
    const cwInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.1, 3.4), whiteLineMat, crosswalkMatrices.length);
    crosswalkMatrices.forEach((m, i) => cwInst.setMatrixAt(i, m));
    scene.add(cwInst);
  }

  private facadeMatCache = new Map<string, THREE.MeshStandardMaterial>();

  private createFacadeMat(
    assets: AssetLoader,
    name: string,
    tintHex: number,
    repeatX: number,
    repeatY: number,
    roughness = 0.65,
    metalness = 0.05
  ): THREE.MeshStandardMaterial {
    const cacheKey = `${name}_${tintHex}_${repeatX}_${repeatY}`;
    const cached = this.facadeMatCache.get(cacheKey);
    if (cached) return cached;

    const alb = assets.getTexture(`${name}_albedo`)?.clone();
    const emi = assets.getTexture(`${name}_emissive`)?.clone();
    const norm = assets.getTexture(`${name}_normal`)?.clone();
    const rough = assets.getTexture(`${name}_roughness`)?.clone();
    for (const t of [alb, emi, norm, rough]) {
      if (t) {
        t.needsUpdate = true;
        t.repeat.set(repeatX, repeatY);
      }
    }
    const mat = new THREE.MeshStandardMaterial({
      map: alb ?? null,
      emissiveMap: emi ?? null,
      emissive: emi ? new THREE.Color(0xffdfa8) : new THREE.Color(0x000000),
      emissiveIntensity: emi ? 0.35 : 0.0,
      normalMap: norm ?? null,
      roughnessMap: rough ?? null,
      color: tintHex,
      roughness,
      metalness,
    });
    if (emi) this.emissiveFacadeMats.push(mat);
    this.facadeMatCache.set(cacheKey, mat);
    return mat;
  }

  private addBuilding(
    scene: THREE.Scene,
    physics: PhysicsWorld,
    x: number,
    z: number,
    w: number,
    d: number,
    h: number,
    sideMat: THREE.MeshStandardMaterial,
    roofColor: number,
    style: 'tower' | 'artdeco' | 'commercial' | 'residential' | 'industrial'
  ): void {
    const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, roughness: 0.78 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xe6dac8, roughness: 0.62 });
    const mats = [sideMat, sideMat, roofMat, roofMat, sideMat, sideMat];

    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mats);
    mesh.position.set(x, h * 0.5, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    // Architectural details so NO building looks like a plain box!
    if (style === 'tower') {
      // Stepped upper crown setback + antenna spire + rooftop helipad/mechanical penthouse
      const crownH = h * 0.24;
      const crown = new THREE.Mesh(new THREE.BoxGeometry(w * 0.72, crownH, d * 0.72), mats);
      crown.position.set(x, h + crownH * 0.5, z);
      crown.castShadow = true;
      scene.add(crown);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.76, 0.8, d * 0.76), trimMat);
      cap.position.set(x, h + crownH + 0.4, z);
      scene.add(cap);

      if (h > 36) {
        const spire = new THREE.Mesh(
          new THREE.CylinderGeometry(0.15, 0.45, 11, 8),
          new THREE.MeshStandardMaterial({ color: 0xc2ccd4, metalness: 0.8, roughness: 0.25 })
        );
        spire.position.set(x, h + crownH + 5.5, z);
        scene.add(spire);
        // Red aviation beacon
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.45, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff1111, emissiveIntensity: 4 })
        );
        beacon.position.set(x, h + crownH + 11.2, z);
        scene.add(beacon);
      }
    } else if (style === 'artdeco' || style === 'commercial') {
      // Decorative cornice + parapet + neon accent bar on street-facing edge
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.8, 0.75, d + 0.8), trimMat);
      cornice.position.set(x, h + 0.35, z);
      scene.add(cornice);

      const penthouse = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 2.4, d * 0.42), trimMat);
      penthouse.position.set(x, h + 1.2, z);
      scene.add(penthouse);

      if (style === 'commercial') {
        const neonColor = this.rand() < 0.5 ? 0x26f0df : 0xff5a87;
        const neonMat = new THREE.MeshStandardMaterial({
          color: neonColor,
          emissive: neonColor,
          emissiveIntensity: 3.2,
          roughness: 0.2,
        });
        const sign = new THREE.Mesh(new THREE.BoxGeometry(w * 0.62, 0.42, 0.28), neonMat);
        sign.position.set(x, Math.min(h - 1.5, 4.6), z + d * 0.5 + 0.2);
        scene.add(sign);
      }
    } else if (style === 'residential') {
      // Terracotta pitched Mediterranean hip roof!
      const roofGeo = new THREE.ConeGeometry(Math.max(w, d) * 0.74, 3.8, 4);
      roofGeo.rotateY(Math.PI / 4);
      const terracotta = new THREE.Mesh(
        roofGeo,
        new THREE.MeshStandardMaterial({ color: 0xb85636, roughness: 0.76 })
      );
      terracotta.position.set(x, h + 1.9, z);
      terracotta.castShadow = true;
      scene.add(terracotta);
    }

    physics.addBox({
      id: `bldg_${Math.round(x)}_${Math.round(z)}`,
      minX: x - w * 0.5,
      maxX: x + w * 0.5,
      minY: 0,
      maxY: h + 12,
      minZ: z - d * 0.5,
      maxZ: z + d * 0.5,
      kind: 'building',
    });
  }

  private buildDistricts(scene: THREE.Scene, assets: AssetLoader, physics: PhysicsWorld): void {
    // Raised sidewalk block pads for each of the 16 interior grid blocks
    const curbMat = new THREE.MeshStandardMaterial({ color: 0xd4c6b2, roughness: 0.8 });

    const blockCenters = [-150, -50, 50, 150];
    const artDecoTints = [0xf7d8c2, 0xf2c6b4, 0xd8ece8, 0xf5e2b8, 0xebcfc2];
    const glassTints = [0x92c8e0, 0x7cb0cc, 0xb8d4dc, 0x8ea8c2];

    for (const bx of blockCenters) {
      for (const bz of blockCenters) {
        // Raised sidewalk pad (80m x 80m)
        const isPark = bx === 50 && bz === 50;
        const isGarageBlock = bx === -50 && bz === 150;
        const isPortBlock = bx === 150 && bz >= 50;

        if (!isPark) {
          const pad = new THREE.Mesh(new THREE.BoxGeometry(80, 0.24, 80), curbMat);
          pad.position.set(bx, 0.12, bz);
          pad.receiveShadow = true;
          scene.add(pad);
        }

        // Skip special handcrafted blocks
        if (isPark || isPortBlock) continue;

        // Downtown Financial Core (bx <= -50 && bz <= -50)
        if (bx <= -50 && bz <= -50) {
          const subOffsets = [
            [-18, -18],
            [18, -18],
            [-18, 18],
            [18, 18],
          ];
          for (const [ox, oz] of subOffsets) {
            const w = 24 + this.rand() * 8;
            const d = 24 + this.rand() * 8;
            const h = 30 + this.rand() * 34;
            const tint = glassTints[Math.floor(this.rand() * glassTints.length)];
            const mat = this.createFacadeMat(assets, 'facade_glass', tint, Math.max(1, Math.round(w / 12)), Math.max(2, Math.round(h / 12)), 0.22, 0.45);
            this.addBuilding(scene, physics, bx + ox, bz + oz, w, d, h, mat, 0x3b444d, 'tower');
          }
          // Add glowing Downtown Billboard on top of street corner
          this.addBillboard(scene, assets, bx, bz + 37, 0, Math.abs(bx + bz) % 3);
        } else if (isGarageBlock) {
          // Vega Bay Garage occupies south half; fill north half with lively Art Deco shops
          for (const ox of [-20, 20]) {
            const mat = this.createFacadeMat(assets, 'facade_commercial', 0xf4dcc8, 2, 1.5);
            this.addBuilding(scene, physics, bx + ox, bz - 18, 28, 24, 15 + this.rand() * 7, mat, 0x8c7c6c, 'commercial');
          }
        } else if (bx === -150 && bz === 50) {
          // Solaris MedCenter (Hospital landmark) + adjacent apartment block
          const hospMat = this.createFacadeMat(assets, 'facade_glass', 0xe8f4f8, 3, 2, 0.35, 0.2);
          this.addBuilding(scene, physics, bx, bz - 14, 48, 28, 22, hospMat, 0xd8dee2, 'artdeco');
          // Glowing red medical cross sign facing South
          const crossMat = new THREE.MeshStandardMaterial({ color: 0xff2b3a, emissive: 0xff1e2d, emissiveIntensity: 3.5 });
          const c1 = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.5, 0.4), crossMat);
          c1.position.set(bx, 16, bz + 0.5);
          scene.add(c1);
          const c2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 5.5, 0.4), crossMat);
          c2.position.set(bx, 16, bz + 0.5);
          scene.add(c2);
        } else if (bx === 50 && bz === -50) {
          // SBPD Precinct HQ + Courthouse Plaza
          const pdMat = this.createFacadeMat(assets, 'facade_artdeco', 0xcad8e6, 3, 2, 0.5, 0.15);
          this.addBuilding(scene, physics, bx, bz - 12, 46, 30, 20, pdMat, 0x455261, 'artdeco');
          const pdNeon = new THREE.Mesh(
            new THREE.BoxGeometry(16, 1.2, 0.4),
            new THREE.MeshStandardMaterial({ color: 0x2277ff, emissive: 0x1a66ff, emissiveIntensity: 4.0 })
          );
          pdNeon.position.set(bx, 12, bz + 3.4);
          scene.add(pdNeon);
        } else {
          // Old Quarter / Coastal Commercial / Mid-Town mixed blocks
          const layouts = [
            [-19, -18, 28, 26],
            [19, -18, 26, 26],
            [-19, 18, 26, 26],
            [19, 18, 28, 26],
          ];
          for (const [ox, oz, w, d] of layouts) {
            const isComm = bz >= 100 || this.rand() < 0.45;
            const isRes = !isComm && this.rand() < 0.45;
            const h = isComm ? 11 + this.rand() * 9 : 13 + this.rand() * 14;
            const tint = artDecoTints[Math.floor(this.rand() * artDecoTints.length)];
            const texName = isComm ? 'facade_commercial' : isRes ? 'facade_residential' : 'facade_artdeco';
            const mat = this.createFacadeMat(assets, texName, tint, 2, Math.max(1, Math.round(h / 9)));
            this.addBuilding(
              scene,
              physics,
              bx + ox,
              bz + oz,
              w,
              d,
              h,
              mat,
              isRes ? 0xa95335 : 0x7c7066,
              isComm ? 'commercial' : isRes ? 'residential' : 'artdeco'
            );
          }
        }
      }
    }
  }

  private addBillboard(scene: THREE.Scene, assets: AssetLoader, x: number, z: number, rotY: number, idx: number): void {
    const tex = assets.getTexture(`billboard_${(idx % 3) + 1}`);
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2b313a, metalness: 0.7, roughness: 0.4 });
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 11, 8), poleMat);
    p1.position.set(-4.5, 5.5, 0);
    g.add(p1);
    const p2 = p1.clone();
    p2.position.set(4.5, 5.5, 0);
    g.add(p2);

    const frame = new THREE.Mesh(new THREE.BoxGeometry(13.2, 6.8, 0.5), poleMat);
    frame.position.set(0, 11.5, 0);
    g.add(frame);

    const faceMat = new THREE.MeshStandardMaterial({
      map: tex ?? null,
      emissiveMap: tex ?? null,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.65,
      roughness: 0.35,
    });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 6.2), faceMat);
    front.position.set(0, 11.5, 0.28);
    g.add(front);
    const back = front.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.28;
    g.add(back);

    scene.add(g);
  }

  private buildVegaBayGarage(scene: THREE.Scene, physics: PhysicsWorld): void {
    // Open-bay mechanic garage at (-48, 0, 178), opening faces South toward boulevard Z=200!
    const gx = this.garagePos.x;
    const gz = this.garagePos.z;
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2f3742, roughness: 0.72 });
    const accentMat = new THREE.MeshStandardMaterial({ color: 0xe25a2b, roughness: 0.45 });
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x454d56, roughness: 0.5, metalness: 0.2 });

    // Concrete bay floor
    const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.28, 16), floorMat);
    floor.position.set(gx, 0.14, gz);
    floor.receiveShadow = true;
    scene.add(floor);

    // Back wall, Left wall, Right wall, Roof canopy (leaving front wide open to drive in!)
    const backWall = new THREE.Mesh(new THREE.BoxGeometry(18, 7.2, 1.2), wallMat);
    backWall.position.set(gx, 3.6, gz - 7.5);
    backWall.castShadow = true;
    scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(1.2, 7.2, 16), wallMat);
    leftWall.position.set(gx - 8.4, 3.6, gz);
    leftWall.castShadow = true;
    scene.add(leftWall);

    const rightWall = leftWall.clone();
    rightWall.position.set(gx + 8.4, 3.6, gz);
    scene.add(rightWall);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.9, 17.6), wallMat);
    roof.position.set(gx, 7.4, gz);
    roof.castShadow = true;
    scene.add(roof);

    // Iconic orange racing stripe & glowing cyan neon fascia
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(19.8, 0.7, 0.6), accentMat);
    fascia.position.set(gx, 7.5, gz + 8.9);
    scene.add(fascia);

    const neonBar = new THREE.Mesh(
      new THREE.BoxGeometry(14, 0.45, 0.25),
      new THREE.MeshStandardMaterial({ color: 0x26f0df, emissive: 0x26f0df, emissiveIntensity: 4.5 })
    );
    neonBar.position.set(gx, 6.7, gz + 8.85);
    scene.add(neonBar);

    // Glowing interactive Garage Trigger Pad inside the bay
    const padRing = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 32),
      new THREE.MeshBasicMaterial({ color: 0x26f0df, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(gx, 0.30, gz + 1);
    scene.add(padRing);

    // Warm overhead workshop point light
    const shopLight = new THREE.PointLight(0xffe0a8, 28, 24);
    shopLight.position.set(gx, 6.2, gz);
    scene.add(shopLight);

    // Colliders for the 3 walls only (bay interior is open!)
    physics.addBox({ id: 'garage_back', minX: gx - 9, maxX: gx + 9, minY: 0, maxY: 8, minZ: gz - 8.2, maxZ: gz - 6.8, kind: 'wall' });
    physics.addBox({ id: 'garage_left', minX: gx - 9.1, maxX: gx - 7.7, minY: 0, maxY: 8, minZ: gz - 8, maxZ: gz + 8, kind: 'wall' });
    physics.addBox({ id: 'garage_right', minX: gx + 7.7, maxX: gx + 9.1, minY: 0, maxY: 8, minZ: gz - 8, maxZ: gz + 8, kind: 'wall' });
  }

  private buildMarinaAndBeach(scene: THREE.Scene, assets: AssetLoader, physics: PhysicsWorld): void {
    // Wooden coastal boardwalk promenade along Z=216
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x8c6443, roughness: 0.78 });
    const boardwalk = new THREE.Mesh(new THREE.BoxGeometry(420, 0.35, 9), woodMat);
    boardwalk.position.set(-20, 0.17, 216);
    boardwalk.receiveShadow = true;
    scene.add(boardwalk);

    // Wooden Marina Pier extending into the turquoise ocean (X: -12..12, Z: 236..328)
    const pierDeck = new THREE.Mesh(new THREE.BoxGeometry(24, 0.65, 96), woodMat);
    pierDeck.position.set(0, 0.82, 282);
    pierDeck.receiveShadow = true;
    pierDeck.castShadow = true;
    scene.add(pierDeck);

    // Pier timber pilings
    const pilingMat = new THREE.MeshStandardMaterial({ color: 0x4d3a2c, roughness: 0.9 });
    for (let z = 240; z <= 326; z += 12) {
      for (const sx of [-11, 11]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 4.5, 8), pilingMat);
        post.position.set(sx, -1.2, z);
        scene.add(post);
      }
    }

    // Coastal Lighthouse beacon at pier end (0, 1.15, 322)
    const lhWhite = new THREE.MeshStandardMaterial({ color: 0xf4f0e8, roughness: 0.5 });
    const lhRed = new THREE.MeshStandardMaterial({ color: 0xd93a2b, roughness: 0.5 });
    const lhBase = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.8, 12, 14), lhWhite);
    lhBase.position.set(0, 7.1, 321);
    lhBase.castShadow = true;
    scene.add(lhBase);
    const lhBand = new THREE.Mesh(new THREE.CylinderGeometry(2.42, 2.58, 3.2, 14), lhRed);
    lhBand.position.set(0, 7.8, 321);
    scene.add(lhBand);
    const lhLantern = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 1.5, 2.2, 12),
      new THREE.MeshStandardMaterial({ color: 0xfff0b2, emissive: 0xffd268, emissiveIntensity: 4.5 })
    );
    lhLantern.position.set(0, 14.2, 321);
    scene.add(lhLantern);
    const lhCap = new THREE.Mesh(new THREE.ConeGeometry(2.1, 2.4, 12), lhRed);
    lhCap.position.set(0, 16.5, 321);
    scene.add(lhCap);
    physics.addBox({ id: 'lighthouse', minX: -3, maxX: 3, minY: 0, maxY: 18, minZ: 318, maxZ: 324, kind: 'prop' });

    // Bobbing Blender Marina Yachts docked along both sides of pier + bay!
    const yachtCoords = [
      { x: -22, z: 268, yaw: Math.PI * 0.5 },
      { x: -22, z: 294, yaw: Math.PI * 0.5 },
      { x: 22, z: 268, yaw: -Math.PI * 0.5 },
      { x: 22, z: 294, yaw: -Math.PI * 0.5 },
      { x: -95, z: 295, yaw: 0.35 },
      { x: 88, z: 305, yaw: -0.4 },
    ];
    yachtCoords.forEach((yc, i) => {
      const yModel = assets.cloneModel('yacht', false);
      yModel.position.set(yc.x, -1.1, yc.z);
      yModel.rotation.y = yc.yaw;
      scene.add(yModel);
      this.yachts.push({ obj: yModel, baseY: -1.1, phase: i * 1.15 });
    });

    // Colorful beach umbrellas & palm groves along Playa Solaris
    const umbColors = [0xe85a4f, 0x2ec4b6, 0xf4a261, 0xffd166];
    for (let x = -190; x <= 140; x += 26) {
      if (Math.abs(x) < 22) continue;
      // Beach umbrella
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6), pilingMat);
      pole.position.set(x, 1.0, 232);
      scene.add(pole);
      const canopy = new THREE.Mesh(
        new THREE.ConeGeometry(2.2, 0.85, 8),
        new THREE.MeshStandardMaterial({ color: umbColors[Math.abs(x) % umbColors.length], roughness: 0.7 })
      );
      canopy.position.set(x, 2.4, 232);
      canopy.castShadow = true;
      scene.add(canopy);
    }

    // Coastal palm promenade lining Playa Solaris boardwalk
    for (let x = -210; x <= 190; x += 22) {
      if (Math.abs(x) < 16) continue;
      const palm = assets.cloneModel('palm_tree', false);
      const sc = 0.9 + this.rand() * 0.35;
      palm.position.set(x, 0.1, 219 + (this.rand() - 0.5) * 3);
      palm.rotation.y = this.rand() * Math.PI * 2;
      palm.scale.setScalar(sc);
      scene.add(palm);
      physics.addBox({ id: `palm_b_${x}`, minX: x - 0.45, maxX: x + 0.45, minY: 0, maxY: 8, minZ: 218.5, maxZ: 219.5, kind: 'prop' });
    }
  }

  private buildPortSolaris(scene: THREE.Scene, assets: AssetLoader, physics: PhysicsWorld): void {
    // Concrete industrial dock apron extending east of X=100, Z=0..220
    const portFloor = new THREE.Mesh(
      new THREE.BoxGeometry(175, 0.3, 215),
      new THREE.MeshStandardMaterial({ color: 0x6c7278, roughness: 0.88 })
    );
    portFloor.position.set(192, 0.14, 110);
    portFloor.receiveShadow = true;
    scene.add(portFloor);

    // 3 Towering Blender Harbor Gantry Cranes!
    for (const cz of [40, 115, 185]) {
      const crane = assets.cloneModel('harbor_crane', false);
      crane.position.set(248, 0.25, cz);
      crane.rotation.y = 0;
      scene.add(crane);
      // Colliders for crane portal leg bases
      for (const lx of [-6.5, 6.5]) {
        for (const lz of [-5.0, 5.0]) {
          physics.addBox({
            id: `crane_${cz}_${lx}_${lz}`,
            minX: 248 + lx - 0.8,
            maxX: 248 + lx + 0.8,
            minY: 0,
            maxY: 22,
            minZ: cz + lz - 0.8,
            maxZ: cz + lz + 0.8,
            kind: 'prop',
          });
        }
      }
    }

    // Corrugated Industrial Warehouses
    const indMat = this.createFacadeMat(assets, 'facade_industrial', 0xd8dce0, 3, 1, 0.65, 0.25);
    this.addBuilding(scene, physics, 150, 48, 42, 26, 12, indMat, 0x4f565e, 'industrial');
    this.addBuilding(scene, physics, 150, 148, 46, 28, 13, indMat, 0x4f565e, 'industrial');

    // Stacked Shipping Containers (iconic colorful industrial yard!)
    const contColors = [0xc93b2b, 0x24628f, 0xd68e22, 0x2e7d5b, 0x5c6670];
    const contGeo = new THREE.BoxGeometry(12, 3.0, 3.2);
    const stacks = [
      { x: 222, z: 36, h: 2 },
      { x: 222, z: 46, h: 3 },
      { x: 222, z: 72, h: 2 },
      { x: 222, z: 125, h: 2 },
      { x: 222, z: 135, h: 1 },
      { x: 222, z: 165, h: 2 },
      { x: 148, z: 180, h: 2 },
      { x: 168, z: 180, h: 1 },
    ];
    stacks.forEach((st, idx) => {
      for (let level = 0; level < st.h; level++) {
        const mat = new THREE.MeshStandardMaterial({
          color: contColors[(idx + level) % contColors.length],
          roughness: 0.68,
          metalness: 0.25,
        });
        const c = new THREE.Mesh(contGeo, mat);
        c.position.set(st.x, 1.7 + level * 3.05, st.z);
        c.castShadow = true;
        c.receiveShadow = true;
        scene.add(c);
      }
      physics.addBox({
        id: `cont_${idx}`,
        minX: st.x - 6,
        maxX: st.x + 6,
        minY: 0,
        maxY: st.h * 3.1 + 0.5,
        minZ: st.z - 1.6,
        maxZ: st.z + 1.6,
        kind: 'prop',
      });
    });
  }

  private buildPalmaPark(scene: THREE.Scene, assets: AssetLoader, physics: PhysicsWorld): void {
    // Lush textured lawn filling block X: 10..90, Z: 10..90
    const grassAlb = assets.getTexture('grass_albedo')?.clone();
    const grassNorm = assets.getTexture('grass_normal')?.clone();
    if (grassAlb) {
      grassAlb.needsUpdate = true;
      grassAlb.repeat.set(10, 10);
    }
    if (grassNorm) {
      grassNorm.needsUpdate = true;
      grassNorm.repeat.set(10, 10);
    }
    const lawn = new THREE.Mesh(
      new THREE.BoxGeometry(80, 0.28, 80),
      new THREE.MeshStandardMaterial({ map: grassAlb ?? null, normalMap: grassNorm ?? null, roughness: 0.88 })
    );
    lawn.position.set(50, 0.14, 50);
    lawn.receiveShadow = true;
    scene.add(lawn);

    // Cross stone footpaths + central marble plaza
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xded2be, roughness: 0.78 });
    const path1 = new THREE.Mesh(new THREE.BoxGeometry(78, 0.06, 6), pathMat);
    path1.position.set(50, 0.30, 50);
    scene.add(path1);
    const path2 = new THREE.Mesh(new THREE.BoxGeometry(6, 0.06, 78), pathMat);
    path2.position.set(50, 0.30, 50);
    scene.add(path2);
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 0.08, 24), pathMat);
    plaza.position.set(50, 0.31, 50);
    plaza.receiveShadow = true;
    scene.add(plaza);

    // Blender Central Tiered Marble Fountain!
    const fountain = assets.cloneModel('fountain', false);
    fountain.position.set(50, 0.32, 50);
    scene.add(fountain);
    physics.addBox({ id: 'park_fountain', minX: 44.5, maxX: 55.5, minY: 0, maxY: 6, minZ: 44.5, maxZ: 55.5, kind: 'prop' });

    // Shaded Mediterranean Oak & Palm grove around park quadrants
    const treePositions = [
      [24, 24], [34, 20], [22, 36],
      [76, 24], [66, 20], [78, 36],
      [24, 76], [34, 80], [22, 64],
      [76, 76], [66, 80], [78, 64],
    ];
    treePositions.forEach(([tx, tz], i) => {
      const model = assets.cloneModel(i % 3 === 0 ? 'palm_tree' : 'park_tree', false);
      model.position.set(tx, 0.25, tz);
      model.rotation.y = this.rand() * Math.PI * 2;
      model.scale.setScalar(0.95 + this.rand() * 0.3);
      scene.add(model);
      physics.addBox({ id: `park_tree_${i}`, minX: tx - 0.6, maxX: tx + 0.6, minY: 0, maxY: 6, minZ: tz - 0.6, maxZ: tz + 0.6, kind: 'prop' });
    });

    // Wooden park benches around central plaza
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x6e472d, roughness: 0.78 });
    for (let i = 0; i < 4; i++) {
      const ang = i * Math.PI * 0.5 + Math.PI * 0.25;
      const bx = 50 + Math.cos(ang) * 10.5;
      const bz = 50 + Math.sin(ang) * 10.5;
      const bench = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.75, 0.8), benchMat);
      bench.position.set(bx, 0.65, bz);
      bench.rotation.y = -ang + Math.PI / 2;
      bench.castShadow = true;
      scene.add(bench);
    }
  }

  private buildVistaHeights(scene: THREE.Scene, assets: AssetLoader, physics: PhysicsWorld): void {
    // Luxury Mediterranean hillside villas overlooking Solaris Bay (Z = -245..-265)
    const villaXs = [-165, -95, -20, 65, 145];
    const villaTints = [0xf8efe2, 0xf2dfcc, 0xebe6dd, 0xf6e6d4, 0xefe8e0];
    villaXs.forEach((vx, i) => {
      const vz = -252;
      const groundY = physics.getGroundHeight(vx, vz).y;
      const mat = this.createFacadeMat(assets, 'facade_residential', villaTints[i], 2, 1);
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(24, 9.5, 16), mat);
      mesh.position.set(vx, groundY + 4.75, vz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);

      // Terracotta roof
      const roofGeo = new THREE.ConeGeometry(16, 4.2, 4);
      roofGeo.rotateY(Math.PI / 4);
      const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ color: 0xc25836, roughness: 0.74 }));
      roof.position.set(vx, groundY + 11.4, vz);
      roof.castShadow = true;
      scene.add(roof);

      // Turquoise infinity pool terrace in front of villa
      const pool = new THREE.Mesh(
        new THREE.BoxGeometry(10, 0.25, 5),
        new THREE.MeshStandardMaterial({ color: 0x18c4cc, roughness: 0.08, metalness: 0.1 })
      );
      pool.position.set(vx, groundY - 0.1, vz + 12);
      scene.add(pool);

      physics.addBox({
        id: `villa_${i}`,
        minX: vx - 12,
        maxX: vx + 12,
        minY: groundY - 2,
        maxY: groundY + 14,
        minZ: vz - 8,
        maxZ: vz + 8,
        kind: 'building',
      });
    });

    // Scenic Overlook stone plaza at (20, y, -238)
    const ovY = physics.getGroundHeight(20, -238).y;
    const plaza = new THREE.Mesh(
      new THREE.CylinderGeometry(16, 17, 0.6, 20),
      new THREE.MeshStandardMaterial({ color: 0xd8cbb6, roughness: 0.75 })
    );
    plaza.position.set(20, ovY - 0.2, -238);
    plaza.receiveShadow = true;
    scene.add(plaza);
  }

  private buildStreetFurniture(scene: THREE.Scene, assets: AssetLoader, physics: PhysicsWorld): void {
    // Streetlights lining major avenues + Palm trees along central boulevards
    for (const roadX of ROAD_COORDS) {
      for (let z = -175; z <= 175; z += 50) {
        if (Math.abs(z % 100) < 18) continue;
        const lamp = assets.cloneModel('streetlight', true);
        lamp.position.set(roadX + 10.5, 0.12, z);
        lamp.rotation.y = Math.PI * 0.5;
        lamp.traverse((c) => {
          if ((c as THREE.Mesh).isMesh && c.name.includes('BulbLens')) {
            const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
            this.streetlightBulbMats.push(m);
          }
        });
        scene.add(lamp);

        // Opposite side coastal palm on inner boulevards
        if (Math.abs(roadX) <= 100 && Math.abs(z) % 100 === 25) {
          const palm = assets.cloneModel('palm_tree', false);
          palm.position.set(roadX - 11.2, 0.12, z);
          palm.rotation.y = this.rand() * Math.PI * 2;
          palm.scale.setScalar(0.85);
          scene.add(palm);
        }
      }
    }

    // Functional Traffic Lights at central intersections
    const signalIntersections = [
      [-100, -100], [0, -100], [100, -100],
      [-100, 0], [0, 0], [100, 0],
      [-100, 100], [0, 100], [100, 100],
      [-100, 200], [0, 200], [100, 200],
    ];
    for (const [ix, iz] of signalIntersections) {
      const group: TrafficSignalGroup = { x: ix, z: iz, nsLights: [], ewLights: [] };

      const addSig = (px: number, pz: number, rotY: number, isNS: boolean) => {
        const sig = assets.cloneModel('traffic_light', true);
        sig.position.set(px, 0.12, pz);
        sig.rotation.y = rotY;
        let red!: THREE.MeshStandardMaterial;
        let yellow!: THREE.MeshStandardMaterial;
        let green!: THREE.MeshStandardMaterial;
        sig.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) {
            const mat = (c as THREE.Mesh).material as THREE.MeshStandardMaterial;
            if (c.name.includes('Signal_Red')) red = mat;
            else if (c.name.includes('Signal_Yellow')) yellow = mat;
            else if (c.name.includes('Signal_Green')) green = mat;
          }
        });
        scene.add(sig);
        if (red && yellow && green) {
          (isNS ? group.nsLights : group.ewLights).push({ red, yellow, green });
        }
      };

      addSig(ix + 10.5, iz + 10.5, Math.PI * 0.5, true);
      addSig(ix - 10.5, iz - 10.5, -Math.PI * 0.5, true);
      addSig(ix - 10.5, iz + 10.5, 0, false);
      addSig(ix + 10.5, iz - 10.5, Math.PI, false);
      this.trafficSignals.push(group);
    }

    // Bright red Fire Hydrants at key corners (destructible/physical feel)
    const hydMat = new THREE.MeshStandardMaterial({ color: 0xd92626, roughness: 0.45, metalness: 0.3 });
    const hydGeo = new THREE.CylinderGeometry(0.22, 0.28, 0.95, 8);
    for (const ix of [-100, 0, 100]) {
      for (const iz of [-100, 0, 100]) {
        const h = new THREE.Mesh(hydGeo, hydMat);
        h.position.set(ix + 11.5, 0.6, iz - 11.5);
        h.castShadow = true;
        scene.add(h);
      }
    }
  }

  private buildStuntRamps(scene: THREE.Scene, physics: PhysicsWorld): void {
    const rampSpecs = [
      { id: 1, name: 'Boardwalk Launch', x: -85, z: 222, width: 7, length: 14, height: 3.4, yaw: Math.PI * 0.5 },
      { id: 2, name: 'Marina Pier Jump', x: 0, z: 256, width: 7, length: 14, height: 3.6, yaw: 0 },
      { id: 3, name: 'Port Crane Leap', x: 195, z: 120, width: 7, length: 15, height: 3.8, yaw: 0 },
      { id: 4, name: 'Container Alley Boost', x: 185, z: 45, width: 7, length: 14, height: 3.5, yaw: Math.PI },
      { id: 5, name: 'Downtown Avenue Flyover', x: -100, z: -45, width: 6.5, length: 14, height: 3.2, yaw: 0 },
      { id: 6, name: 'Palma Boulevard Vault', x: 0, z: 45, width: 6.5, length: 14, height: 3.2, yaw: Math.PI },
      { id: 7, name: 'Sunset Strip Kicker', x: -155, z: 200, width: 6.5, length: 14, height: 3.4, yaw: Math.PI * 0.5 },
      { id: 8, name: 'Vista Overlook Drop', x: 20, z: -216, width: 7, length: 14, height: 3.2, yaw: 0 },
    ];

    const deckMat = new THREE.MeshStandardMaterial({ color: 0xf0ad24, roughness: 0.55, metalness: 0.2 });
    const sideMat = new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.7 });

    for (const r of rampSpecs) {
      physics.addRamp(r);
      const baseY = physics.getGroundHeight(r.x, r.z).y - r.height * 0.5;
      // Triangular wedge geometry climbing along +Z local
      const shape = new THREE.Shape();
      shape.moveTo(-r.length * 0.5, 0);
      shape.lineTo(r.length * 0.5, 0);
      shape.lineTo(r.length * 0.5, r.height);
      shape.closePath();

      const extrudeGeo = new THREE.ExtrudeGeometry(shape, { depth: r.width, bevelEnabled: false });
      // Rotate so shape X maps to +Z local, extrusion depth maps to X centered
      extrudeGeo.rotateY(-Math.PI / 2);
      extrudeGeo.translate(r.width * 0.5, 0, 0);

      const mesh = new THREE.Mesh(extrudeGeo, [sideMat, deckMat]);
      mesh.position.set(r.x, Math.max(0, baseY), r.z);
      mesh.rotation.y = r.yaw;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);

      // Glowing amber chevron edge lights
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(r.width, 0.25, 0.35),
        new THREE.MeshStandardMaterial({ color: 0xffd044, emissive: 0xffb822, emissiveIntensity: 3.0 })
      );
      const tipX = r.x + Math.sin(r.yaw) * (r.length * 0.48);
      const tipZ = r.z + Math.cos(r.yaw) * (r.length * 0.48);
      strip.position.set(tipX, Math.max(0, baseY) + r.height + 0.05, tipZ);
      strip.rotation.y = r.yaw;
      scene.add(strip);
    }
  }

  private buildRelicsAndPickups(scene: THREE.Scene, assets: AssetLoader): void {
    const relicSpots: [string, number, number, number][] = [
      ['Lighthouse Beacon Relic', 0, 1.3, 314],
      ['Palma Fountain Relic', 50, 0.6, 39],
      ['Vista Overlook Relic', 20, 4.2, -238],
      ['Vega Bay Courtyard Relic', -48, 0.5, 165],
      ['Port Gantry Relic', 238, 0.5, 115],
      ['Downtown Spire Plaza Relic', -150, 0.5, -150],
      ['SBPD Courtyard Relic', 64, 0.5, -34],
      ['Playa West Palms Relic', -180, 0.4, 228],
      ['Container Maze Relic', 208, 0.5, 165],
      ['East Harbor Point Relic', 210, 0.5, -150],
    ];

    relicSpots.forEach(([name, x, y, z], idx) => {
      const m = assets.cloneModel('relic', false);
      m.position.set(x, y, z);
      m.scale.setScalar(1.35);
      scene.add(m);
      this.relics.push({
        id: idx,
        name,
        position: new THREE.Vector3(x, y, z),
        mesh: m,
        collected: false,
      });
    });

    // Health & Armor Pickups around key landmarks
    const pickupSpecs: [string, 'health' | 'armor', number, number][] = [
      ['hp_hosp', 'health', -148, 86],
      ['hp_garage', 'health', -36, 178],
      ['hp_port', 'health', 178, 92],
      ['hp_park', 'health', 50, 72],
      ['arm_pd', 'armor', 64, -18],
      ['arm_port', 'armor', 214, 150],
      ['arm_downtown', 'armor', -100, -100],
    ];
    pickupSpecs.forEach(([id, kind, x, z]) => {
      const g = new THREE.Group();
      const color = kind === 'health' ? 0x26e676 : 0x28b8ff;
      const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.8, roughness: 0.25 });
      if (kind === 'health') {
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.3, 0.3), mat));
        g.add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.9, 0.3), mat));
      } else {
        g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.55, 0), mat));
      }
      g.position.set(x, 1.1, z);
      scene.add(g);
      this.pickups.push({ id, kind, position: new THREE.Vector3(x, 1.1, z), mesh: g, cooldown: 0 });
    });
  }

  public update(dt: number, elapsed: number, scene: THREE.Scene, focusPos: THREE.Vector3): void {
    // Advance Day/Night clock slowly (~1 full day every 16 real minutes)
    if (this.autoCycleTime) {
      this.timeOfDay = (this.timeOfDay + dt * 0.025) % 24;
    }

    this.updateAtmosphere(elapsed, scene);

    // Keep shadow frustum centered near player for ultra-crisp shadows everywhere!
    const sunDir = this.skyUniforms.uSunDir.value;
    this.sunLight.position.set(
      focusPos.x + sunDir.x * 160,
      Math.max(25, sunDir.y * 160),
      focusPos.z + sunDir.z * 160
    );
    this.sunLight.target.position.set(focusPos.x, 0, focusPos.z);
    this.sunLight.target.updateMatrixWorld();

    // Keep sky dome centered on camera
    this.skyMesh.position.set(focusPos.x, 0, focusPos.z);

    // Bob marina yachts gently
    for (const y of this.yachts) {
      y.obj.position.y = y.baseY + Math.sin(elapsed * 1.4 + y.phase) * 0.16;
      y.obj.rotation.z = Math.sin(elapsed * 1.1 + y.phase) * 0.035;
    }

    // Spin & float uncollected relics + pickups
    for (const r of this.relics) {
      if (!r.collected) {
        r.mesh.rotation.y = elapsed * 1.8 + r.id;
        r.mesh.position.y = r.position.y + Math.sin(elapsed * 2.5 + r.id) * 0.25;
      }
    }
    for (const p of this.pickups) {
      if (p.cooldown > 0) {
        p.cooldown -= dt;
        p.mesh.visible = p.cooldown <= 0;
      } else {
        p.mesh.rotation.y = elapsed * 2.2;
        p.mesh.position.y = 1.1 + Math.sin(elapsed * 3.0) * 0.2;
      }
    }

    // Cycle Traffic Signals (14s cycle: 0..5.5 NS green, 5.5..7 NS yellow, 7..12.5 EW green, 12.5..14 EW yellow)
    this.signalTimer = (this.signalTimer + dt) % 14;
    const t = this.signalTimer;
    this.nsGreen = t < 5.5;
    const nsYellow = t >= 5.5 && t < 7.0;
    this.ewGreen = t >= 7.0 && t < 12.5;
    const ewYellow = t >= 12.5;

    for (const sg of this.trafficSignals) {
      for (const l of sg.nsLights) {
        l.green.emissiveIntensity = this.nsGreen ? 4.5 : 0.05;
        l.yellow.emissiveIntensity = nsYellow ? 4.5 : 0.05;
        l.red.emissiveIntensity = !this.nsGreen && !nsYellow ? 4.5 : 0.05;
      }
      for (const l of sg.ewLights) {
        l.green.emissiveIntensity = this.ewGreen ? 4.5 : 0.05;
        l.yellow.emissiveIntensity = ewYellow ? 4.5 : 0.05;
        l.red.emissiveIntensity = !this.ewGreen && !ewYellow ? 4.5 : 0.05;
      }
    }
  }

  public updateAtmosphere(elapsed: number, scene: THREE.Scene): void {
    const h = this.timeOfDay;
    // Sun elevation angle from time of day (6h sunrise, 12h zenith, 18h sunset)
    const dayAngle = ((h - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(dayAngle);
    const sunDir = new THREE.Vector3(Math.cos(dayAngle) * 0.72, Math.max(0.06, elev * 0.85 + 0.05), -0.68).normalize();
    this.skyUniforms.uSunDir.value.copy(sunDir);
    this.oceanUniforms.uSunDir.value.copy(sunDir);
    this.oceanUniforms.uTime.value = elapsed;

    // Determine day/sunset/night blend weights
    const isNight = h < 5.5 || h > 19.5;
    const sunsetWeight = Math.exp(-Math.pow((h - 17.6) / 1.8, 2)) + Math.exp(-Math.pow((h - 6.4) / 1.5, 2));
    const nightWeight = isNight ? 1 : h < 7 ? (7 - h) / 1.5 : h > 18.2 ? Math.min(1, (h - 18.2) / 1.3) : 0;

    const topCol = new THREE.Color(0x1f6bb8);
    const horCol = new THREE.Color(0x9bd6f0);
    const sunCol = new THREE.Color(0xfff4d6);

    if (sunsetWeight > 0.01) {
      topCol.lerp(new THREE.Color(0x283e75), Math.min(1, sunsetWeight * 0.85));
      horCol.lerp(new THREE.Color(0xff9452), Math.min(1, sunsetWeight * 0.95));
      sunCol.lerp(new THREE.Color(0xffb85c), Math.min(1, sunsetWeight));
    }
    if (nightWeight > 0.01) {
      topCol.lerp(new THREE.Color(0x070d1c), nightWeight);
      horCol.lerp(new THREE.Color(0x17243b), nightWeight);
      sunCol.lerp(new THREE.Color(0x6b8ec4), nightWeight);
    }
    if (this.weather === 'rain') {
      topCol.lerp(new THREE.Color(0x2d3a48), 0.65);
      horCol.lerp(new THREE.Color(0x5b6b7a), 0.65);
    }

    this.skyUniforms.uTopColor.value.copy(topCol);
    this.skyUniforms.uHorizonColor.value.copy(horCol);
    this.skyUniforms.uSunColor.value.copy(sunCol);
    this.oceanUniforms.uSkyColor.value.copy(horCol);

    const rainDim = this.weather === 'rain' ? 0.55 : 1.0;
    this.sunLight.color.copy(sunCol);
    this.sunLight.intensity = (2.35 * (1 - nightWeight * 0.78)) * rainDim;
    this.hemiLight.color.copy(horCol);
    this.hemiLight.intensity = (0.78 * (1 - nightWeight * 0.52)) * (this.weather === 'rain' ? 0.85 : 1.0);

    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(horCol);
      scene.fog.density = this.weather === 'rain' ? 0.0042 : 0.00145;
    }

    // Night emissive windows & streetlights glow smoothly at dusk/night!
    const nightGlow = Math.max(nightWeight, sunsetWeight * 0.55, this.weather === 'rain' ? 0.4 : 0);
    for (const m of this.emissiveFacadeMats) {
      m.emissiveIntensity = 0.08 + nightGlow * 1.45;
    }
    for (const m of this.streetlightBulbMats) {
      m.emissiveIntensity = 0.25 + nightGlow * 5.2;
    }

    // Wet glossy asphalt reflections in Tropical Rain!
    if (this.asphaltMat) {
      this.asphaltMat.roughness = this.weather === 'rain' ? 0.24 : 0.86;
      this.asphaltMat.metalness = this.weather === 'rain' ? 0.35 : 0.08;
    }
  }

  public getFormattedTime(): string {
    const hrs = Math.floor(this.timeOfDay) % 24;
    const mins = Math.floor((this.timeOfDay - Math.floor(this.timeOfDay)) * 60);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }

  public isNight(): boolean {
    return this.timeOfDay < 6.2 || this.timeOfDay > 18.2;
  }
}
