import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface LoadedAssets {
  models: Map<string, THREE.Group>;
  textures: Map<string, THREE.Texture>;
  envMap: THREE.Texture | null;
}

const MODEL_KEYS = [
  'car_sports',
  'car_sedan',
  'car_police',
  'car_truck',
  'car_compact',
  'car_hyper',
  'character_human',
  'palm_tree',
  'park_tree',
  'streetlight',
  'traffic_light',
  'yacht',
  'harbor_crane',
  'fountain',
  'relic',
];

const TEXTURE_KEYS = [
  'asphalt_albedo',
  'asphalt_normal',
  'asphalt_roughness',
  'sidewalk_albedo',
  'sidewalk_normal',
  'sand_albedo',
  'sand_normal',
  'grass_albedo',
  'grass_normal',
  'facade_artdeco_albedo',
  'facade_artdeco_emissive',
  'facade_glass_albedo',
  'facade_glass_emissive',
  'facade_glass_roughness',
  'facade_residential_albedo',
  'facade_residential_emissive',
  'facade_industrial_albedo',
  'facade_industrial_normal',
  'facade_commercial_albedo',
  'facade_commercial_emissive',
  'billboard_1',
  'billboard_2',
  'billboard_3',
];

export class AssetLoader {
  public models = new Map<string, THREE.Group>();
  public textures = new Map<string, THREE.Texture>();
  public envMap: THREE.Texture | null = null;

  private gltfLoader = new GLTFLoader();
  private texLoader = new THREE.TextureLoader();

  async loadAll(
    renderer: THREE.WebGLRenderer,
    onProgress: (ratio: number, label: string) => void
  ): Promise<void> {
    const total = MODEL_KEYS.length + TEXTURE_KEYS.length + 1;
    let done = 0;

    const bump = (label: string) => {
      done++;
      onProgress(Math.min(1, done / total), label);
    };

    // Load PBR textures in parallel batches
    await Promise.all(
      TEXTURE_KEYS.map(async (key) => {
        try {
          const tex = await this.texLoader.loadAsync(`./textures/${key}.png`);
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
          if (key.includes('albedo') || key.includes('emissive') || key.includes('billboard')) {
            tex.colorSpace = THREE.SRGBColorSpace;
          }
          this.textures.set(key, tex);
        } catch (err) {
          console.warn(`Texture load fallback for ${key}`, err);
        }
        bump(`Textures: ${key}`);
      })
    );

    // Load Blender-generated GLB models
    await Promise.all(
      MODEL_KEYS.map(async (key) => {
        try {
          const gltf = await this.gltfLoader.loadAsync(`./models/${key}.glb`);
          gltf.scene.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              const mesh = child as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
            }
          });
          this.models.set(key, gltf.scene);
        } catch (err) {
          console.warn(`Model load error for ${key}`, err);
        }
        bump(`3D Model: ${key}`);
      })
    );

    // Generate procedural coastal golden-hour HDRI reflection cubemap via PMREM
    this.envMap = this.buildProceduralEnvMap(renderer);
    bump('Environment Reflections');
  }

  public cloneModel(key: string, cloneMaterials = true): THREE.Group {
    const src = this.models.get(key);
    if (!src) {
      const g = new THREE.Group();
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(1.5, 1.5, 1.5),
        new THREE.MeshStandardMaterial({ color: 0xff6633 })
      );
      g.add(box);
      return g;
    }
    const clone = src.clone(true);
    if (cloneMaterials) {
      clone.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          const m = child as THREE.Mesh;
          if (Array.isArray(m.material)) {
            m.material = m.material.map((mat) => mat.clone());
          } else if (m.material) {
            m.material = m.material.clone();
          }
        }
      });
    }
    return clone;
  }

  public getTexture(key: string): THREE.Texture | undefined {
    return this.textures.get(key);
  }

  public buildProceduralEnvMap(renderer: THREE.WebGLRenderer): THREE.Texture {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    const skyGeo = new THREE.SphereGeometry(50, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {},
      vertexShader: `
        varying vec3 vPos;
        void main() {
          vPos = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vPos;
        void main() {
          float y = vPos.y;
          vec3 zenith = vec3(0.14, 0.42, 0.72);
          vec3 horizon = vec3(1.0, 0.68, 0.42);
          vec3 ground = vec3(0.16, 0.24, 0.28);
          vec3 col = y >= 0.0
            ? mix(horizon, zenith, pow(clamp(y, 0.0, 1.0), 0.55))
            : mix(horizon * 0.55, ground, clamp(-y * 3.0, 0.0, 1.0));
          // Bright sun lobe for crisp metallic specular reflections on cars
          vec3 sunDir = normalize(vec3(0.55, 0.32, -0.75));
          float sun = pow(max(dot(vPos, sunDir), 0.0), 48.0);
          col += vec3(2.2, 1.5, 0.8) * sun;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    const rt = pmrem.fromScene(envScene, 0.02);
    skyGeo.dispose();
    skyMat.dispose();
    pmrem.dispose();
    return rt.texture;
  }
}
