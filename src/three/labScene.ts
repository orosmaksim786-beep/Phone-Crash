import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  PHONE_SPECS,
  type InteractionMode,
  type LabTelemetry,
  type PhoneModelId,
  type ThermalStage,
  type ToolId,
  type VirtualAppId,
} from '../types/lab';
import { SoundEngine } from '../audio/soundEngine';
import {
  createBrushedMetalTexture,
  createConcreteFloorTexture,
  createHazardStripeTexture,
  createHazardZoneTexture,
  createRadialGlowTexture,
  createSmokeTexture,
} from './textures';
import { buildPhone, type BuiltPhone } from './phoneBuilder';

interface ShardParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  active: boolean;
}

interface SpriteParticle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  active: boolean;
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _localPt = new THREE.Vector3();
const _pointer = new THREE.Vector2();
const _dragPlane = new THREE.Plane();
const _dragIntersect = new THREE.Vector3();
const _targetQuat = new THREE.Quaternion();
const _euler = new THREE.Euler();

const PHONE_HOME_Y = 2.65;
const PRESS_IDLE_Y = 6.2;
const ROOM_RADIUS = 9.4;

const STORAGE_CASH_KEY = 'phone_lab_cash_v1';
const STORAGE_UNLOCKED_KEY = 'phone_lab_unlocked_v1';

export class LabSceneController {
  private container: HTMLElement;
  private onTelemetry: (t: LabTelemetry) => void;
  private onContextLost: (lost: boolean) => void;
  public readonly sound: SoundEngine;

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private controls!: OrbitControls;
  private raycaster = new THREE.Raycaster();

  private phoneGroupRoot = new THREE.Group();
  private rigGroup = new THREE.Group();
  private phone!: BuiltPhone;
  private modelId: PhoneModelId = 'budgetX1';
  private mode: InteractionMode = 'use';
  private activeTool: ToolId = 'hammer';

  // Rig parts
  private leftJaw!: THREE.Mesh;
  private rightJaw!: THREE.Mesh;
  private pressRamGroup!: THREE.Group;
  private pressPistonY = PRESS_IDLE_Y;
  private pressActive = false;
  private pressCreakTimer = 0;

  // Tool props
  private hammerGroup!: THREE.Group;
  private hammerTimer = 0;
  private hammerImpactDone = false;
  private hammerTarget = new THREE.Vector3(0, PHONE_HOME_Y, 0.2);
  private hammerHitLocal = new THREE.Vector3();
  private hammerHitUv = new THREE.Vector2(0.5, 0.5);
  private hammerZSide = 1;

  private torchGroup!: THREE.Group;
  private torchFlameOuter!: THREE.Mesh;
  private torchFlameInner!: THREE.Mesh;
  private torchActive = false;
  private torchWorldPt = new THREE.Vector3(0, PHONE_HOME_Y, 0.1);
  private torchUv = new THREE.Vector2(0.5, 0.5);
  private torchTickTimer = 0;

  private taserGroup!: THREE.Group;
  private lightningLine!: THREE.Line;
  private lightningLine2!: THREE.Line;
  private taserActive = false;
  private taserTimer = 0;
  private taserWorldPt = new THREE.Vector3(0, PHONE_HOME_Y, 0.1);
  private taserUv = new THREE.Vector2(0.5, 0.5);
  private taserTickTimer = 0;

  // Dynamic lights & shockwave
  private actionLight!: THREE.PointLight;
  private explosionRing!: THREE.Mesh;
  private explosionRingLife = 0;

  // Particles
  private shards: ShardParticle[] = [];
  private sparks: SparkParticle[] = [];
  private smokeSprites: SpriteParticle[] = [];
  private fireSprites: SpriteParticle[] = [];
  private smokeTex!: THREE.CanvasTexture;
  private fireTex!: THREE.CanvasTexture;

  // Grab & Throw physics state
  private isGrabbing = false;
  private isFlying = false;
  private phoneVel = new THREE.Vector3();
  private phoneAngVel = new THREE.Vector3();
  private lastDragPos = new THREE.Vector3();
  private smoothHandVel = new THREE.Vector3();
  private grabOffset = new THREE.Vector3();

  // Camera preset lerp (cancelled on user drag)
  private camLerpTarget: THREE.Vector3 | null = null;
  private lookLerpTarget: THREE.Vector3 | null = null;

  // Game economy & telemetry state
  private cash = 0;
  private unlockedModels: PhoneModelId[] = ['budgetX1'];
  private lastRewardText = '';
  private lastRewardSeq = 0;
  private activeApp: VirtualAppId = 'home';
  private flashlightOn = false;
  private brightness = 1.0;

  private temperature = 28;
  private integrity = 100;
  private batteryLevel = 92;
  private voltage = 3.9;
  private thermalStage: ThermalStage = 'normal';
  private isSwollen = false;
  private isBurnedOut = false;
  private runawayTimer = 0;
  private smokeTimer = 0;
  private fireTimer = 0;
  private screenRefreshTimer = 0;
  private telemetryPushTimer = 0;
  private passiveUseCashTimer = 0;

  // Camera shake
  private shakeIntensity = 0;
  private shakeOffset = new THREE.Vector3();

  // Loop & lifecycle
  private clock = new THREE.Clock();
  private elapsed = 0;
  private frameId = 0;
  private disposed = false;
  private pointerDownOnPhone = false;

  private maxAnisotropy = 4;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(
    container: HTMLElement,
    onTelemetry: (t: LabTelemetry) => void,
    onContextLost: (lost: boolean) => void
  ) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.onContextLost = onContextLost;
    this.sound = new SoundEngine();

    this.loadProgress();

    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.initRenderer();
    this.initScene();
    this.buildLabEnvironment();
    this.buildTestRig();
    this.buildToolProps();
    this.initParticlePools();
    this.spawnPhone(this.modelId);
    this.applyModeVisuals('use');
    this.bindEvents();
    this.pushTelemetry();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.clock.start();
    this.tick();
  }

  private loadProgress(): void {
    try {
      const savedCash = Number(localStorage.getItem(STORAGE_CASH_KEY));
      if (Number.isFinite(savedCash) && savedCash >= 0) {
        this.cash = Math.floor(savedCash);
      }
      const savedUnlocked = localStorage.getItem(STORAGE_UNLOCKED_KEY);
      if (savedUnlocked) {
        const parsed = JSON.parse(savedUnlocked);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const valid = parsed.filter((id): id is PhoneModelId => id in PHONE_SPECS);
          if (valid.length > 0) {
            this.unlockedModels = Array.from(new Set(['budgetX1', ...valid]));
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  private saveProgress(): void {
    try {
      localStorage.setItem(STORAGE_CASH_KEY, String(Math.floor(this.cash)));
      localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify(this.unlockedModels));
    } catch {
      // ignore
    }
  }

  private awardCash(amount: number, label: string, playChime = false): void {
    if (amount <= 0) return;
    this.cash += Math.round(amount);
    this.lastRewardText = label;
    this.lastRewardSeq++;
    this.saveProgress();
    if (playChime) this.sound.playCashChime();
    this.pushTelemetry();
  }

  private initRenderer(): void {
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.maxAnisotropy = this.renderer.capabilities.getMaxAnisotropy();

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.container.appendChild(this.renderer.domElement);
  }

  private initScene(): void {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090d14);
    this.scene.fog = new THREE.FogExp2(0x090d14, 0.04);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 80);
    // Start comfortably facing the interactive screen
    this.camera.position.set(0.35, 2.8, 5.2);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 2.6, 0);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 2.6;
    this.controls.maxDistance = 13.0;
    this.controls.maxPolarAngle = Math.PI * 0.485;
    this.controls.minPolarAngle = 0.16;
    this.controls.addEventListener('start', () => {
      this.camLerpTarget = null;
      this.lookLerpTarget = null;
    });
    this.controls.update();

    const hemi = new THREE.HemisphereLight(0x8bb8e8, 0x1e222b, 0.92);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.15);
    keyLight.position.set(5.5, 9.5, 6.5);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 25;
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const rimLeft = new THREE.DirectionalLight(0x00e5ff, 1.38);
    rimLeft.position.set(-6, 4.5, -5.5);
    this.scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight(0xff9f38, 0.72);
    rimRight.position.set(6, 3.2, -4.5);
    this.scene.add(rimRight);

    this.actionLight = new THREE.PointLight(0x00e5ff, 0, 14, 1.6);
    this.actionLight.position.set(0, PHONE_HOME_Y, 1.2);
    this.scene.add(this.actionLight);

    const ringGeo = new THREE.RingGeometry(0.25, 0.58, 48);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffaa33,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.explosionRing = new THREE.Mesh(ringGeo, ringMat);
    this.explosionRing.rotation.x = -Math.PI / 2;
    this.explosionRing.position.set(0, 0.08, 0);
    this.scene.add(this.explosionRing);
    this.disposables.push(ringGeo, ringMat);

    this.scene.add(this.rigGroup);
    this.scene.add(this.phoneGroupRoot);
  }

  private buildLabEnvironment(): void {
    const { map: floorMap, roughnessMap: floorRough } = createConcreteFloorTexture(this.maxAnisotropy);
    const floorGeo = new THREE.CircleGeometry(18, 64);
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorMap,
      roughnessMap: floorRough,
      roughness: 0.92,
      metalness: 0.08,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);
    this.disposables.push(floorMap, floorRough, floorGeo, floorMat);

    const hazardTex = createHazardZoneTexture(this.maxAnisotropy);
    const hazardGeo = new THREE.PlaneGeometry(7.2, 7.2);
    const hazardMat = new THREE.MeshBasicMaterial({
      map: hazardTex,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const hazard = new THREE.Mesh(hazardGeo, hazardMat);
    hazard.rotation.x = -Math.PI / 2;
    hazard.position.y = 0.015;
    this.scene.add(hazard);
    this.disposables.push(hazardTex, hazardGeo, hazardMat);

    const shadowTex = createRadialGlowTexture('rgba(0,0,0,0.68)', 'rgba(0,0,0,0.28)', 'rgba(0,0,0,0)');
    const shadowGeo = new THREE.PlaneGeometry(4.8, 4.8);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
    });
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.02;
    this.scene.add(contactShadow);
    this.disposables.push(shadowTex, shadowGeo, shadowMat);

    // Cylindrical enclosed lab walls
    const wallRadius = 11.2;
    const wallGeo = new THREE.CylinderGeometry(wallRadius, wallRadius, 12, 32, 1, true);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0x0f141c,
      roughness: 0.78,
      metalness: 0.28,
      side: THREE.BackSide,
    });
    const walls = new THREE.Mesh(wallGeo, wallMat);
    walls.position.y = 6;
    this.scene.add(walls);
    this.disposables.push(wallGeo, wallMat);

    const pillarGeo = new THREE.BoxGeometry(0.45, 11.5, 0.55);
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x1a212d, metalness: 0.65, roughness: 0.35 });
    const stripGeo = new THREE.BoxGeometry(0.06, 8.2, 0.06);
    const cyanStripMat = new THREE.MeshStandardMaterial({
      color: 0x00e5ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });
    const amberStripMat = new THREE.MeshStandardMaterial({
      color: 0xffa028,
      emissive: new THREE.Color(0xff941a),
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });
    this.disposables.push(pillarGeo, pillarMat, stripGeo, cyanStripMat, amberStripMat);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + Math.PI / 10;
      const p = new THREE.Mesh(pillarGeo, pillarMat);
      p.position.set(Math.cos(a) * (wallRadius - 0.3), 5.75, Math.sin(a) * (wallRadius - 0.3));
      p.lookAt(0, 5.75, 0);
      this.scene.add(p);

      const s = new THREE.Mesh(stripGeo, i % 3 === 0 ? amberStripMat : cyanStripMat);
      s.position.set(Math.cos(a) * (wallRadius - 0.62), 4.6, Math.sin(a) * (wallRadius - 0.62));
      s.lookAt(0, 4.6, 0);
      this.scene.add(s);
    }

    const ceilingRingGeo = new THREE.TorusGeometry(4.8, 0.08, 12, 64);
    const ceilingRing = new THREE.Mesh(ceilingRingGeo, cyanStripMat);
    ceilingRing.rotation.x = Math.PI / 2;
    ceilingRing.position.y = 7.9;
    this.scene.add(ceilingRing);
    this.disposables.push(ceilingRingGeo);
  }

  private buildTestRig(): void {
    const brushedTex = createBrushedMetalTexture('#28303d', this.maxAnisotropy);
    const steelMat = new THREE.MeshStandardMaterial({ map: brushedTex, color: 0x3b4656, metalness: 0.78, roughness: 0.32 });
    const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.62, roughness: 0.45 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd9e1ec, metalness: 0.96, roughness: 0.14 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x121418, metalness: 0.05, roughness: 0.88 });
    const hazardTex = createHazardStripeTexture(this.maxAnisotropy);
    const hazardMat = new THREE.MeshStandardMaterial({ map: hazardTex, metalness: 0.2, roughness: 0.55 });
    const ledCyanMat = new THREE.MeshStandardMaterial({ color: 0x00e5ff, emissive: new THREE.Color(0x00e5ff), emissiveIntensity: 1.5 });
    this.disposables.push(brushedTex, steelMat, darkMetalMat, chromeMat, rubberMat, hazardTex, hazardMat, ledCyanMat);

    const baseGeo = new THREE.CylinderGeometry(1.75, 2.05, 0.32, 32);
    const baseMesh = new THREE.Mesh(baseGeo, darkMetalMat);
    baseMesh.position.y = 0.16;
    baseMesh.receiveShadow = true;
    this.rigGroup.add(baseMesh);

    const baseRingGeo = new THREE.TorusGeometry(1.76, 0.028, 8, 48);
    const baseRing = new THREE.Mesh(baseRingGeo, ledCyanMat);
    baseRing.rotation.x = Math.PI / 2;
    baseRing.position.y = 0.32;
    this.rigGroup.add(baseRing);

    const colGeo = new THREE.BoxGeometry(1.9, 0.62, 1.35);
    const colMesh = new THREE.Mesh(colGeo, steelMat);
    colMesh.position.y = 0.62;
    this.rigGroup.add(colMesh);

    const plateGeo = new THREE.BoxGeometry(2.35, 0.16, 1.12);
    const plateMesh = new THREE.Mesh(plateGeo, hazardMat);
    plateMesh.position.y = 1.0;
    this.rigGroup.add(plateMesh);

    const jawGeo = new THREE.BoxGeometry(0.28, 0.92, 0.56);
    const padGeo = new THREE.BoxGeometry(0.08, 0.84, 0.44);
    this.leftJaw = new THREE.Mesh(jawGeo, steelMat);
    this.leftJaw.position.set(-0.92, 1.54, 0);
    const leftPad = new THREE.Mesh(padGeo, rubberMat);
    leftPad.position.set(0.14, 0, 0);
    this.leftJaw.add(leftPad);

    this.rightJaw = new THREE.Mesh(jawGeo, steelMat);
    this.rightJaw.position.set(0.92, 1.54, 0);
    const rightPad = new THREE.Mesh(padGeo, rubberMat);
    rightPad.position.set(-0.14, 0, 0);
    this.rightJaw.add(rightPad);
    this.rigGroup.add(this.leftJaw, this.rightJaw);

    const rodGeo = new THREE.CylinderGeometry(0.13, 0.13, 7.6, 20);
    const leftRod = new THREE.Mesh(rodGeo, chromeMat);
    leftRod.position.set(-2.05, 3.8, -0.35);
    const rightRod = new THREE.Mesh(rodGeo, chromeMat);
    rightRod.position.set(2.05, 3.8, -0.35);
    this.rigGroup.add(leftRod, rightRod);

    const beamGeo = new THREE.BoxGeometry(4.9, 0.55, 1.05);
    const beam = new THREE.Mesh(beamGeo, darkMetalMat);
    beam.position.set(0, 7.35, -0.35);
    this.rigGroup.add(beam);

    this.pressRamGroup = new THREE.Group();
    this.pressRamGroup.position.set(0, this.pressPistonY, 0);
    const shaftGeo = new THREE.CylinderGeometry(0.28, 0.28, 3.4, 24);
    const shaft = new THREE.Mesh(shaftGeo, chromeMat);
    shaft.position.set(0, 1.85, 0);
    const ramBlockGeo = new THREE.BoxGeometry(2.45, 0.52, 0.96);
    const ramBlock = new THREE.Mesh(ramBlockGeo, hazardMat);
    ramBlock.position.set(0, 0.26, 0);
    const ramFaceGeo = new THREE.BoxGeometry(2.15, 0.14, 0.78);
    const ramFace = new THREE.Mesh(ramFaceGeo, steelMat);
    ramFace.position.set(0, -0.05, 0);
    this.pressRamGroup.add(shaft, ramBlock, ramFace);
    this.rigGroup.add(this.pressRamGroup);

    this.disposables.push(baseGeo, baseRingGeo, colGeo, plateGeo, jawGeo, padGeo, rodGeo, beamGeo, shaftGeo, ramBlockGeo, ramFaceGeo);
  }

  private buildToolProps(): void {
    // Hammer
    this.hammerGroup = new THREE.Group();
    this.hammerGroup.visible = false;
    const hGeo = new THREE.CylinderGeometry(0.055, 0.068, 1.55, 16);
    const hMat = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.72 });
    const hMesh = new THREE.Mesh(hGeo, hMat);
    hMesh.position.set(0, 0.65, 0);
    const gGeo = new THREE.CylinderGeometry(0.072, 0.074, 0.52, 16);
    const gMat = new THREE.MeshStandardMaterial({ color: 0xe5a00d, roughness: 0.8 });
    const gMesh = new THREE.Mesh(gGeo, gMat);
    gMesh.position.set(0, 0.18, 0);
    const hdGeo = new THREE.BoxGeometry(0.32, 0.32, 0.78);
    const hdMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.94, roughness: 0.24 });
    const hdMesh = new THREE.Mesh(hdGeo, hdMat);
    hdMesh.position.set(0, 1.42, 0);
    this.hammerGroup.add(hMesh, gMesh, hdMesh);
    this.scene.add(this.hammerGroup);
    this.disposables.push(hGeo, hMat, gGeo, gMat, hdGeo, hdMat);

    // Torch
    this.torchGroup = new THREE.Group();
    this.torchGroup.visible = false;
    const tGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.85, 18);
    const tMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, metalness: 0.45, roughness: 0.38 });
    const tank = new THREE.Mesh(tGeo, tMat);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, 0, 0.72);
    const nGeo = new THREE.CylinderGeometry(0.036, 0.055, 0.42, 16);
    const bMat = new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.9, roughness: 0.25 });
    const nozzle = new THREE.Mesh(nGeo, bMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0, 0.2);
    const foGeo = new THREE.ConeGeometry(0.11, 0.65, 16);
    const foMat = new THREE.MeshBasicMaterial({ color: 0xff6b1a, transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending, depthWrite: false });
    this.torchFlameOuter = new THREE.Mesh(foGeo, foMat);
    this.torchFlameOuter.rotation.x = -Math.PI / 2;
    this.torchFlameOuter.position.set(0, 0, -0.32);
    const fiGeo = new THREE.ConeGeometry(0.055, 0.38, 12);
    const fiMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });
    this.torchFlameInner = new THREE.Mesh(fiGeo, fiMat);
    this.torchFlameInner.rotation.x = -Math.PI / 2;
    this.torchFlameInner.position.set(0, 0, -0.2);
    this.torchGroup.add(tank, nozzle, this.torchFlameOuter, this.torchFlameInner);
    this.scene.add(this.torchGroup);
    this.disposables.push(tGeo, tMat, nGeo, bMat, foGeo, foMat, fiGeo, fiMat);

    // Taser + arcs
    this.taserGroup = new THREE.Group();
    this.taserGroup.visible = false;
    const wbGeo = new THREE.BoxGeometry(0.18, 0.14, 0.85);
    const wbMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, metalness: 0.4, roughness: 0.55 });
    const wb = new THREE.Mesh(wbGeo, wbMat);
    wb.position.set(0, 0, 0.55);
    const prGeo = new THREE.CylinderGeometry(0.018, 0.022, 0.22, 10);
    const prMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.15 });
    const prL = new THREE.Mesh(prGeo, prMat);
    prL.rotation.x = Math.PI / 2;
    prL.position.set(-0.06, 0, 0.08);
    const prR = new THREE.Mesh(prGeo, prMat);
    prR.rotation.x = Math.PI / 2;
    prR.position.set(0.06, 0, 0.08);
    this.taserGroup.add(wb, prL, prR);
    this.scene.add(this.taserGroup);
    this.disposables.push(wbGeo, wbMat, prGeo, prMat);

    const aGeo1 = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 10 }, () => new THREE.Vector3()));
    const aMat1 = new THREE.LineBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending });
    const aGeo2 = new THREE.BufferGeometry().setFromPoints(Array.from({ length: 10 }, () => new THREE.Vector3()));
    const aMat2 = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending });
    this.lightningLine = new THREE.Line(aGeo1, aMat1);
    this.lightningLine2 = new THREE.Line(aGeo2, aMat2);
    this.lightningLine.visible = false;
    this.lightningLine2.visible = false;
    this.lightningLine.frustumCulled = false;
    this.lightningLine2.frustumCulled = false;
    this.scene.add(this.lightningLine, this.lightningLine2);
    this.disposables.push(aGeo1, aMat1, aGeo2, aMat2);
  }

  private initParticlePools(): void {
    const sGeo = new THREE.TetrahedronGeometry(0.065, 0);
    sGeo.scale(1.4, 0.25, 1.1);
    const sMat = new THREE.MeshPhysicalMaterial({ color: 0xdff6ff, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.88 });
    this.disposables.push(sGeo, sMat);
    for (let i = 0; i < 64; i++) {
      const m = new THREE.Mesh(sGeo, sMat);
      m.visible = false;
      this.scene.add(m);
      this.shards.push({ mesh: m, vel: new THREE.Vector3(), rotVel: new THREE.Vector3(), life: 0, maxLife: 1.5, active: false });
    }

    const spGeo = new THREE.BoxGeometry(0.024, 0.024, 0.16);
    const spMat = new THREE.MeshBasicMaterial({ color: 0xffc857, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false });
    this.disposables.push(spGeo, spMat);
    for (let i = 0; i < 72; i++) {
      const m = new THREE.Mesh(spGeo, spMat);
      m.visible = false;
      this.scene.add(m);
      this.sparks.push({ mesh: m, vel: new THREE.Vector3(), life: 0, maxLife: 0.5, active: false });
    }

    this.smokeTex = createSmokeTexture();
    this.disposables.push(this.smokeTex);
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.smokeTex, color: 0x3b3f46, transparent: true, opacity: 0, depthWrite: false });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.smokeSprites.push({ sprite, vel: new THREE.Vector3(), life: 0, maxLife: 2.2, startScale: 0.4, endScale: 2.6, baseOpacity: 0.72, active: false });
      this.disposables.push(mat);
    }

    this.fireTex = createRadialGlowTexture('rgba(255,248,200,0.96)', 'rgba(255,118,24,0.8)', 'rgba(200,28,8,0)');
    this.disposables.push(this.fireTex);
    for (let i = 0; i < 36; i++) {
      const mat = new THREE.SpriteMaterial({ map: this.fireTex, color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.fireSprites.push({ sprite, vel: new THREE.Vector3(), life: 0, maxLife: 0.65, startScale: 0.45, endScale: 1.55, baseOpacity: 0.92, active: false });
      this.disposables.push(mat);
    }
  }

  private spawnPhone(modelId: PhoneModelId): void {
    if (this.phone) {
      this.phoneGroupRoot.remove(this.phone.group);
      this.phone.dispose();
    }
    this.modelId = modelId;
    this.phone = buildPhone(modelId, this.maxAnisotropy, {
      onTapSound: () => this.sound.playScreenTap(),
      onRetroSound: (k) => this.sound.playRetroBeep(k),
      onEarnCash: (amt, label) => this.awardCash(amt, label, true),
      onFlashlightChange: (on) => {
        this.flashlightOn = on;
        this.phone.setFlashlight(on);
        this.pushTelemetry();
      },
      onBrightnessChange: (val) => {
        this.brightness = val;
        this.phone.setBrightness(val);
        this.pushTelemetry();
      },
      onRecharge: () => {
        this.batteryLevel = 100;
        this.awardCash(5, 'Зарядка 100%', false);
      },
      onAppChange: (app) => {
        this.activeApp = app;
        this.pushTelemetry();
      },
    });
    this.phoneGroupRoot.add(this.phone.group);
    this.returnPhoneToCenter();

    this.temperature = 28;
    this.integrity = 100;
    this.batteryLevel = 92;
    this.voltage = 3.9;
    this.thermalStage = 'normal';
    this.isSwollen = false;
    this.isBurnedOut = false;
    this.runawayTimer = 0;
    this.flashlightOn = false;
    this.brightness = 1.0;
    this.activeApp = 'home';

    this.stopContinuousTools();
    this.pressPistonY = PRESS_IDLE_Y;
    this.pressRamGroup.position.y = this.pressPistonY;
    this.hammerGroup.visible = false;
    this.hammerTimer = 0;
    this.actionLight.intensity = 0;
    this.sound.stopThermalHiss();
    this.sound.stopFireBed();

    this.shards.forEach((s) => { s.active = false; s.mesh.visible = false; });
    this.fireSprites.forEach((f) => { f.active = false; f.sprite.visible = false; });
    this.smokeSprites.forEach((s) => { s.active = false; s.sprite.visible = false; });

    this.pushTelemetry();
  }

  public returnPhoneToCenter(): void {
    this.isGrabbing = false;
    this.isFlying = false;
    this.phoneVel.set(0, 0, 0);
    this.phoneAngVel.set(0, 0, 0);
    this.phoneGroupRoot.position.set(0, PHONE_HOME_Y, 0);
    this.phoneGroupRoot.rotation.set(0, 0, 0);
    const jawX = this.phone.spec.width / 2 + 0.14;
    this.leftJaw.position.x = -jawX;
    this.rightJaw.position.x = jawX;
  }

  private applyModeVisuals(mode: InteractionMode): void {
    this.stopContinuousTools();
    this.mode = mode;

    if (mode === 'use') {
      this.rigGroup.visible = false;
      this.returnPhoneToCenter();
      this.camLerpTarget = new THREE.Vector3(0.18, 2.72, 4.95);
      this.lookLerpTarget = new THREE.Vector3(0, 2.62, 0);
    } else if (mode === 'throw') {
      this.rigGroup.visible = false;
      this.camLerpTarget = new THREE.Vector3(0.5, 4.0, 9.2);
      this.lookLerpTarget = new THREE.Vector3(0, 2.3, 0);
    } else {
      this.rigGroup.visible = true;
      this.returnPhoneToCenter();
      this.phoneGroupRoot.rotation.set(-0.08, 0, 0);
      this.camLerpTarget = new THREE.Vector3(2.8, 3.6, 6.2);
      this.lookLerpTarget = new THREE.Vector3(0, 2.45, 0);
    }
    this.pushTelemetry();
  }

  public setMode(mode: InteractionMode): void {
    if (this.mode === mode) return;
    this.sound.playUiClick();
    this.applyModeVisuals(mode);
  }

  public setTool(tool: ToolId): void {
    this.activeTool = tool;
    this.stopContinuousTools();
    this.sound.playUiClick();
  }

  public goHomeApp(): void {
    this.phone.os.setApp('home');
    this.sound.playScreenTap();
  }

  public handleSnakeKey(dir: 'up' | 'down' | 'left' | 'right'): void {
    this.phone.os.handleSnakeKey(dir);
  }

  public buyOrSelectModel(id: PhoneModelId): boolean {
    if (this.unlockedModels.includes(id)) {
      this.sound.playResetChime();
      this.spawnPhone(id);
      this.applyModeVisuals(this.mode);
      return true;
    }
    const price = PHONE_SPECS[id].price;
    if (this.cash < price) return false;
    this.cash -= price;
    this.unlockedModels = [...this.unlockedModels, id];
    this.saveProgress();
    this.sound.playCashChime();
    this.spawnPhone(id);
    this.applyModeVisuals(this.mode);
    return true;
  }

  public resetPhone(): void {
    this.sound.playResetChime();
    this.spawnPhone(this.modelId);
    this.applyModeVisuals(this.mode);
  }

  public setMuted(muted: boolean): void {
    this.sound.setMuted(muted);
  }

  public togglePress(active: boolean): void {
    if (this.mode !== 'tools') return;
    if (active && !this.pressActive) {
      this.sound.unlock();
      this.pressActive = true;
      this.sound.startPressHum();
    } else if (!active && this.pressActive) {
      this.pressActive = false;
      this.sound.stopPressHum();
    }
    this.pushTelemetry();
  }

  private stopContinuousTools(): void {
    this.torchActive = false;
    this.torchGroup.visible = false;
    this.sound.stopTorch();
    this.taserActive = false;
    this.taserGroup.visible = false;
    this.lightningLine.visible = false;
    this.lightningLine2.visible = false;
    if (this.pressActive) {
      this.pressActive = false;
      this.sound.stopPressHum();
    }
    this.isGrabbing = false;
    this.controls.enabled = true;
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('resize', this.handleResize);
    dom.addEventListener('webglcontextlost', this.handleContextLost);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored);
  }

  private handleContextLost = (e: Event): void => { e.preventDefault(); this.onContextLost(true); };
  private handleContextRestored = (): void => { this.onContextLost(false); };

  private updatePointerNdc(e: PointerEvent): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    _pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    _pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    this.sound.unlock();
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(_pointer, this.camera);

    // 1. USE MODE: tap directly on the 3D screen
    if (this.mode === 'use') {
      const screenHits = this.raycaster.intersectObject(this.phone.screenMesh, false);
      if (screenHits.length > 0 && screenHits[0].uv) {
        const uv = screenHits[0].uv;
        const tapped = this.phone.os.handleTap(uv.x, uv.y, this.isBurnedOut);
        if (tapped) {
          this.controls.enabled = false;
          this.pointerDownOnPhone = true;
          this.passiveUseCashTimer += 0.25;
        }
      }
      return;
    }

    // 2. THROW MODE: grab the phone anywhere and prepare to fling it
    if (this.mode === 'throw') {
      const hits = this.raycaster.intersectObject(this.phone.hitProxy, false);
      if (hits.length > 0) {
        this.pointerDownOnPhone = true;
        this.isGrabbing = true;
        this.isFlying = false;
        this.controls.enabled = false;
        this.camLerpTarget = null;

        const camDir = _vec3A;
        this.camera.getWorldDirection(camDir);
        _dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), hits[0].point);
        this.grabOffset.copy(this.phoneGroupRoot.position).sub(hits[0].point);
        this.lastDragPos.copy(this.phoneGroupRoot.position);
        this.smoothHandVel.set(0, 0, 0);
      }
      return;
    }

    // 3. TOOLS MODE
    const hits = this.raycaster.intersectObject(this.phone.hitProxy, false);
    if (hits.length === 0) return;

    this.pointerDownOnPhone = true;
    this.controls.enabled = false;
    const hit = hits[0];
    const { local, uv, zSide } = this.computeLocalAndUv(hit);

    if (this.activeTool === 'hammer') {
      this.startHammerStrike(hit.point, local, uv, zSide);
    } else if (this.activeTool === 'press') {
      this.togglePress(true);
    } else if (this.activeTool === 'torch') {
      this.torchActive = true;
      this.torchWorldPt.copy(hit.point);
      this.torchUv.copy(uv);
      this.torchGroup.visible = true;
      this.sound.startTorch();
    } else if (this.activeTool === 'taser') {
      this.taserActive = true;
      this.taserWorldPt.copy(hit.point);
      this.taserUv.copy(uv);
      this.taserGroup.visible = true;
      this.triggerTaserPulse(hit.point, uv);
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.pointerDownOnPhone) return;
    this.updatePointerNdc(e);
    this.raycaster.setFromCamera(_pointer, this.camera);

    if (this.isGrabbing && this.mode === 'throw') {
      if (this.raycaster.ray.intersectPlane(_dragPlane, _dragIntersect)) {
        const target = _vec3B.copy(_dragIntersect).add(this.grabOffset);
        target.y = Math.max(0.95, Math.min(6.8, target.y));
        const r = Math.hypot(target.x, target.z);
        if (r > ROOM_RADIUS - 1.2) {
          target.x = (target.x / r) * (ROOM_RADIUS - 1.2);
          target.z = (target.z / r) * (ROOM_RADIUS - 1.2);
        }
        const delta = _vec3A.copy(target).sub(this.lastDragPos);
        this.smoothHandVel.lerp(delta.multiplyScalar(36), 0.45);
        this.phoneGroupRoot.position.copy(target);
        // Subtle satisfying hand tilt based on drag velocity
        this.phoneGroupRoot.rotation.z = THREE.MathUtils.clamp(-this.smoothHandVel.x * 0.04, -0.5, 0.5);
        this.phoneGroupRoot.rotation.x = THREE.MathUtils.clamp(this.smoothHandVel.y * 0.035, -0.45, 0.45);
        this.lastDragPos.copy(target);
      }
      return;
    }

    if (this.mode === 'tools') {
      const hits = this.raycaster.intersectObject(this.phone.hitProxy, false);
      if (hits.length > 0) {
        const { uv } = this.computeLocalAndUv(hits[0]);
        if (this.torchActive) {
          this.torchWorldPt.copy(hits[0].point);
          this.torchUv.copy(uv);
        }
        if (this.taserActive) {
          this.taserWorldPt.copy(hits[0].point);
          this.taserUv.copy(uv);
        }
      }
    }
  };

  private handlePointerUp = (): void => {
    if (!this.pointerDownOnPhone) return;
    this.pointerDownOnPhone = false;
    this.controls.enabled = true;

    if (this.isGrabbing) {
      this.isGrabbing = false;
      this.isFlying = true;
      this.phoneVel.copy(this.smoothHandVel);
      this.phoneVel.clampLength(0, 18);
      if (this.phoneVel.length() > 3.5) {
        this.sound.playThrowWhoosh();
      }
      this.phoneAngVel.set(
        (Math.random() - 0.5) * 6 + this.phoneVel.y * 0.45,
        (Math.random() - 0.5) * 8 + this.phoneVel.x * 0.4,
        -this.phoneVel.x * 0.55
      );
    }

    if (this.torchActive) {
      this.torchActive = false;
      this.torchGroup.visible = false;
      this.sound.stopTorch();
    }
    if (this.taserActive) {
      this.taserActive = false;
      this.taserGroup.visible = false;
      this.lightningLine.visible = false;
      this.lightningLine2.visible = false;
    }
    if (this.pressActive) {
      this.togglePress(false);
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private computeLocalAndUv(hit: THREE.Intersection): { local: THREE.Vector3; uv: THREE.Vector2; zSide: number } {
    _localPt.copy(hit.point);
    this.phone.group.worldToLocal(_localPt);
    const spec = this.phone.spec;
    const u = THREE.MathUtils.clamp(_localPt.x / spec.width + 0.5, 0.04, 0.96);
    const v = THREE.MathUtils.clamp(_localPt.y / spec.height + 0.5, 0.04, 0.96);
    const zSide = _localPt.z >= 0 ? 1 : -1;
    return { local: _localPt.clone(), uv: new THREE.Vector2(u, v), zSide };
  }

  private applyImpactDamage(amount: number, worldPt: THREE.Vector3, uvX: number, uvY: number, zSide: number, label: string): void {
    const spec = this.phone.spec;
    const scaled = amount / spec.durability;
    this.integrity = Math.max(0, this.integrity - scaled);

    if (zSide > 0) {
      this.phone.os.addCrack(uvX, uvY, Math.min(1.4, (0.7 + amount * 0.03) * spec.glassFragility), spec.isBrick);
    }
    const localX = (uvX - 0.5) * spec.width;
    const localY = (uvY - 0.5) * spec.height;
    this.phone.addDent(localX, localY, zSide, spec.isBrick ? 0.025 : Math.min(0.14, 0.05 + scaled * 0.004), spec.isBrick ? 0.42 : 0.58);

    this.temperature += (scaled * 0.65) / spec.coolingPower;
    this.batteryLevel = Math.max(0, this.batteryLevel - scaled * 0.4);

    this.spawnShards(worldPt, spec.isBrick ? 4 : Math.min(16, Math.round(amount * 0.6)), 4.0 + amount * 0.1);
    this.spawnSparks(worldPt, spec.isBrick ? 10 : 7, 4.2);

    const reward = Math.max(5, Math.round(scaled * 1.4));
    this.awardCash(reward, `${label} +$${reward}`, reward >= 15);
  }

  private startHammerStrike(worldPt: THREE.Vector3, local: THREE.Vector3, uv: THREE.Vector2, zSide: number): void {
    this.hammerTarget.copy(worldPt);
    this.hammerHitLocal.copy(local);
    this.hammerHitUv.copy(uv);
    this.hammerZSide = zSide;
    this.hammerTimer = 0.36;
    this.hammerImpactDone = false;
    this.hammerGroup.visible = true;
  }

  private applyHammerImpact(): void {
    const spec = this.phone.spec;
    this.sound.playHammerHit(1.0, spec.isBrick, this.hammerZSide > 0);
    this.addShake(spec.isBrick ? 0.14 : 0.22);
    this.applyImpactDamage(16, this.hammerTarget, this.hammerHitUv.x, this.hammerHitUv.y, this.hammerZSide, 'Удар молотком');
    this.phoneGroupRoot.rotation.x += 0.055 * -this.hammerZSide;
    void this.hammerHitLocal;
  }

  private triggerTaserPulse(worldPt: THREE.Vector3, uv: THREE.Vector2): void {
    const spec = this.phone.spec;
    this.taserTimer = 0.22;
    this.voltage = 18 + Math.random() * 6;
    this.phone.os.addElectricDamage(uv.x, uv.y);
    this.sound.playTaserZap();

    this.integrity = Math.max(0, this.integrity - 6.5 / spec.durability);
    this.temperature += 11 / spec.coolingPower;
    this.batteryLevel = Math.max(0, this.batteryLevel - 4 / spec.coolingPower);

    this.spawnSparks(worldPt, 14, 5.2);
    this.addShake(0.11);
    this.actionLight.color.setHex(0x00e5ff);
    this.actionLight.position.copy(worldPt).add(new THREE.Vector3(0, 0, 0.35));
    this.actionLight.intensity = 6.5;

    this.updateLightningGeometry(worldPt);
    this.lightningLine.visible = true;
    this.lightningLine2.visible = true;
    this.awardCash(6, 'Электрошокер +$6', false);
  }

  private updateLightningGeometry(targetPt: THREE.Vector3): void {
    const start = _vec3A.copy(targetPt).add(new THREE.Vector3(0.45, 0.38, 1.05));
    const end = _vec3B.copy(targetPt);
    [this.lightningLine, this.lightningLine2].forEach((line, idx) => {
      const pos = line.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const t = i / (pos.count - 1);
        const spread = i === 0 || i === pos.count - 1 ? 0 : idx === 0 ? 0.22 : 0.14;
        pos.setXYZ(
          i,
          THREE.MathUtils.lerp(start.x, end.x, t) + (Math.random() - 0.5) * spread,
          THREE.MathUtils.lerp(start.y, end.y, t) + (Math.random() - 0.5) * spread,
          THREE.MathUtils.lerp(start.z, end.z, t) + (Math.random() - 0.5) * spread
        );
      }
      pos.needsUpdate = true;
    });
  }

  private triggerBatteryExplosion(): void {
    if (this.isBurnedOut) return;
    this.isBurnedOut = true;
    this.thermalStage = 'burned';
    this.integrity = 0;
    this.batteryLevel = 0;
    this.temperature = Math.max(this.temperature, 480);
    this.phone.swellAmount = 1.0;
    this.phone.applyDeformation();
    this.phone.setCharLevel(0.98);
    this.phone.setFlashlight(false);
    this.flashlightOn = false;
    this.phone.os.charCompletely();

    this.sound.playExplosion();
    this.addShake(0.72);
    this.awardCash(65, 'Взрыв АКБ +$65', true);

    const c = _vec3A.copy(this.phoneGroupRoot.position);
    this.spawnShards(c, 28, 7.2);
    this.spawnSparks(c, 36, 8.8);
    for (let i = 0; i < 16; i++) this.spawnFire(c, 1.8);
    for (let i = 0; i < 18; i++) this.spawnSmoke(c, true, 1.6);

    this.actionLight.color.setHex(0xff7a1a);
    this.actionLight.position.copy(c).add(new THREE.Vector3(0, 0.3, 0.8));
    this.actionLight.intensity = 16;
    this.explosionRingLife = 0.72;
    this.explosionRing.position.set(c.x, 0.08, c.z);
    this.explosionRing.scale.set(1, 1, 1);

    this.pushTelemetry();
  }

  private spawnShards(origin: THREE.Vector3, count: number, speed: number): void {
    let spawned = 0;
    for (const s of this.shards) {
      if (s.active) continue;
      s.active = true;
      s.life = 0;
      s.maxLife = 1.6 + Math.random() * 1.4;
      s.mesh.visible = true;
      s.mesh.position.copy(origin);
      s.mesh.scale.setScalar(0.7 + Math.random() * 1.1);
      s.vel.set((Math.random() - 0.5) * speed * 1.5, 1.2 + Math.random() * speed * 0.9, (Math.random() * 0.7 + 0.3) * speed);
      s.rotVel.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7);
      if (++spawned >= count) break;
    }
  }

  private spawnSparks(origin: THREE.Vector3, count: number, speed: number): void {
    let spawned = 0;
    for (const sp of this.sparks) {
      if (sp.active) continue;
      sp.active = true;
      sp.life = 0;
      sp.maxLife = 0.25 + Math.random() * 0.32;
      sp.mesh.visible = true;
      sp.mesh.position.copy(origin);
      sp.vel.set((Math.random() - 0.5) * speed * 1.8, (Math.random() * 0.8 + 0.2) * speed, (Math.random() - 0.2) * speed * 1.4);
      if (++spawned >= count) break;
    }
  }

  private spawnSmoke(origin: THREE.Vector3, dark = false, boost = 1): void {
    for (const s of this.smokeSprites) {
      if (s.active) continue;
      s.active = true;
      s.life = 0;
      s.maxLife = 1.8 + Math.random() * 1.1;
      s.startScale = 0.35 + Math.random() * 0.25;
      s.endScale = 2.4 + Math.random() * 1.4;
      s.baseOpacity = dark ? 0.82 : 0.56;
      (s.sprite.material as THREE.SpriteMaterial).color.setHex(dark ? 0x1a1c20 : 0x6b7280);
      s.sprite.visible = true;
      s.sprite.position.set(origin.x + (Math.random() - 0.5) * 0.55, origin.y + (Math.random() - 0.5) * 0.4, origin.z + (Math.random() - 0.5) * 0.3);
      s.vel.set((Math.random() - 0.5) * 0.65 * boost, 1.5 + Math.random() * 1.4 * boost, (Math.random() - 0.5) * 0.55 * boost);
      break;
    }
  }

  private spawnFire(origin: THREE.Vector3, boost = 1): void {
    for (const f of this.fireSprites) {
      if (f.active) continue;
      f.active = true;
      f.life = 0;
      f.maxLife = 0.35 + Math.random() * 0.32;
      f.startScale = 0.4 + Math.random() * 0.35;
      f.endScale = 1.4 + Math.random() * 0.8;
      f.baseOpacity = 0.92;
      f.sprite.visible = true;
      f.sprite.position.set(origin.x + (Math.random() - 0.5) * 0.65, origin.y + (Math.random() - 0.5) * 0.45, origin.z + (Math.random() - 0.5) * 0.25);
      f.vel.set((Math.random() - 0.5) * 0.8 * boost, 2.2 + Math.random() * 2.1 * boost, (Math.random() - 0.5) * 0.7 * boost);
      break;
    }
  }

  private addShake(amount: number): void {
    this.shakeIntensity = Math.min(0.8, this.shakeIntensity + amount);
  }

  private updateSimulation(dt: number): void {
    this.elapsed += dt;
    const spec = this.phone.spec;

    // Smooth camera preset transition
    if (this.camLerpTarget && this.lookLerpTarget) {
      this.camera.position.lerp(this.camLerpTarget, 1 - Math.exp(-5.5 * dt));
      this.controls.target.lerp(this.lookLerpTarget, 1 - Math.exp(-5.5 * dt));
      if (this.camera.position.distanceTo(this.camLerpTarget) < 0.05) {
        this.camLerpTarget = null;
        this.lookLerpTarget = null;
      }
    }

    // Advance virtual phone apps (Snake, Benchmark 3D)
    this.phone.os.stepApps(dt, this.isBurnedOut);
    if (!this.isBurnedOut) {
      const appHeat = this.phone.os.getAppHeatRate();
      if (appHeat > 0) {
        this.temperature += (dt * appHeat) / spec.coolingPower;
        this.batteryLevel = Math.max(0, this.batteryLevel - dt * (this.activeApp === 'benchmark' ? 1.4 : 0.45));
      }
      if (this.mode === 'use' && this.passiveUseCashTimer > 0) {
        this.passiveUseCashTimer = 0;
        this.awardCash(2, 'Использование +$2', false);
      }
    }

    // Free throw physics colliding with floor AND room walls
    if (this.mode === 'throw' && this.isFlying) {
      this.phoneVel.y -= 18.0 * dt;
      this.phoneGroupRoot.position.addScaledVector(this.phoneVel, dt);
      this.phoneGroupRoot.rotation.x += this.phoneAngVel.x * dt;
      this.phoneGroupRoot.rotation.y += this.phoneAngVel.y * dt;
      this.phoneGroupRoot.rotation.z += this.phoneAngVel.z * dt;

      // Floor bounce
      const floorLimit = 0.25 + Math.abs(Math.cos(this.phoneGroupRoot.rotation.x)) * (spec.height * 0.42);
      if (this.phoneGroupRoot.position.y <= floorLimit) {
        const impactSpeed = Math.abs(this.phoneVel.y);
        this.phoneGroupRoot.position.y = floorLimit;
        this.phoneVel.y = impactSpeed * 0.38;
        this.phoneVel.x *= 0.72;
        this.phoneVel.z *= 0.72;
        this.phoneAngVel.multiplyScalar(0.65);

        if (impactSpeed > 2.2) {
          const strength = Math.min(1.3, impactSpeed / 9.5);
          this.sound.playCollisionImpact(strength, spec.isBrick, impactSpeed > 4.2);
          this.addShake(strength * 0.26);
          if (impactSpeed > 4.0) {
            this.applyImpactDamage(
              impactSpeed * 1.9,
              this.phoneGroupRoot.position,
              0.2 + Math.random() * 0.6,
              0.2 + Math.random() * 0.6,
              1,
              'Бросок об пол'
            );
          }
        }
        if (this.phoneVel.length() < 0.35 && this.phoneGroupRoot.position.y <= floorLimit + 0.05) {
          this.phoneVel.set(0, 0, 0);
          this.phoneAngVel.set(0, 0, 0);
          this.isFlying = false;
        }
      }

      // Circular arena wall collision
      const distR = Math.hypot(this.phoneGroupRoot.position.x, this.phoneGroupRoot.position.z);
      if (distR > ROOM_RADIUS) {
        const nx = this.phoneGroupRoot.position.x / distR;
        const nz = this.phoneGroupRoot.position.z / distR;
        this.phoneGroupRoot.position.x = nx * ROOM_RADIUS;
        this.phoneGroupRoot.position.z = nz * ROOM_RADIUS;
        const dot = this.phoneVel.x * nx + this.phoneVel.z * nz;
        if (dot > 0) {
          const wallSpeed = Math.abs(dot);
          this.phoneVel.x = (this.phoneVel.x - 1.6 * dot * nx) * 0.78;
          this.phoneVel.z = (this.phoneVel.z - 1.6 * dot * nz) * 0.78;
          this.sound.playCollisionImpact(Math.min(1.3, wallSpeed / 8), spec.isBrick, wallSpeed > 3.8);
          this.addShake(Math.min(0.32, wallSpeed * 0.03));
          if (wallSpeed > 3.6) {
            this.applyImpactDamage(
              wallSpeed * 2.1,
              this.phoneGroupRoot.position,
              0.15 + Math.random() * 0.7,
              0.15 + Math.random() * 0.7,
              1,
              'Удар о стену'
            );
          }
        }
      }
    }

    // Gentle hover breathing in Use mode so phone feels alive
    if (this.mode === 'use' && !this.isGrabbing && !this.isFlying) {
      this.phoneGroupRoot.position.y = PHONE_HOME_Y + Math.sin(this.elapsed * 1.4) * 0.035;
      this.phoneGroupRoot.rotation.x = THREE.MathUtils.damp(this.phoneGroupRoot.rotation.x, 0, 8, dt);
    }

    // Hammer swing
    if (this.hammerTimer > 0) {
      this.hammerTimer = Math.max(0, this.hammerTimer - dt);
      const p = 1 - this.hammerTimer / 0.36;
      let swingAngle = 0;
      if (p < 0.48) {
        swingAngle = THREE.MathUtils.lerp(-1.25, 0.05, (p / 0.48) ** 2);
      } else {
        if (!this.hammerImpactDone) {
          this.hammerImpactDone = true;
          this.applyHammerImpact();
        }
        swingAngle = THREE.MathUtils.lerp(0.05, -1.15, (p - 0.48) / 0.52);
      }
      this.hammerGroup.position.set(
        this.hammerTarget.x + 0.08,
        this.hammerTarget.y - 1.38,
        this.hammerTarget.z + (1.42 * Math.sin(Math.abs(swingAngle)) + 0.2) * this.hammerZSide
      );
      this.hammerGroup.rotation.set(swingAngle * this.hammerZSide, 0, -0.08);
      if (this.hammerTimer <= 0) this.hammerGroup.visible = false;
    }

    // Hydraulic press
    const phoneTopY = PHONE_HOME_Y + spec.height * 0.5;
    if (this.pressActive && this.mode === 'tools') {
      this.pressPistonY = Math.max(PHONE_HOME_Y + 0.55, this.pressPistonY - dt * 1.9);
      this.pressRamGroup.position.y = this.pressPistonY;
      if (this.pressPistonY <= phoneTopY + 0.1) {
        const comp = THREE.MathUtils.clamp((phoneTopY - this.pressPistonY) / 1.05, 0, 1);
        const eff = comp / spec.durability;
        this.phone.crushAmount = Math.max(this.phone.crushAmount, Math.min(1.0, eff * 1.35));
        this.phone.bendAmount = Math.max(this.phone.bendAmount, Math.min(1.1, eff * 1.45));
        this.phone.applyDeformation();
        this.sound.setPressLoad(comp);
        this.integrity = Math.max(0, this.integrity - dt * (26 / spec.durability));
        this.temperature += dt * (28 / spec.coolingPower);
        this.addShake(dt * 0.45);
        this.pressCreakTimer -= dt;
        if (this.pressCreakTimer <= 0) {
          this.pressCreakTimer = 0.28 + Math.random() * 0.22;
          this.sound.playPressCreak();
          this.phone.os.addCrack(0.2 + Math.random() * 0.6, 0.3 + Math.random() * 0.5, 0.75 * spec.glassFragility, spec.isBrick);
          this.spawnSparks(new THREE.Vector3((Math.random() - 0.5) * 0.9, this.pressPistonY - 0.08, 0.12), 8, 4.0);
          this.awardCash(8, 'Пресс +$8', false);
        }
      }
    } else {
      this.pressPistonY = THREE.MathUtils.damp(this.pressPistonY, PRESS_IDLE_Y, 4.2, dt);
      this.pressRamGroup.position.y = this.pressPistonY;
    }

    // Blowtorch
    if (this.torchActive && this.mode === 'tools') {
      this.torchGroup.position.copy(this.torchWorldPt).add(new THREE.Vector3(0.18, 0.05, 0.68));
      this.torchGroup.lookAt(this.torchWorldPt);
      const fl = 0.85 + Math.sin(this.elapsed * 48) * 0.18 + Math.random() * 0.14;
      this.torchFlameOuter.scale.set(fl * 0.95, fl * 1.15, fl * 0.95);
      this.torchFlameInner.scale.set(fl, fl * 1.05, fl);
      this.actionLight.color.setHex(0xff7b22);
      this.actionLight.position.copy(this.torchWorldPt).add(new THREE.Vector3(0, 0, 0.45));
      this.actionLight.intensity = 4.5 + Math.random() * 1.5;

      this.temperature += dt * (44 / spec.coolingPower);
      this.integrity = Math.max(0, this.integrity - dt * (9 / spec.durability));
      this.phone.setCharLevel(this.phone.charLevel + dt * 0.16);
      this.torchTickTimer -= dt;
      if (this.torchTickTimer <= 0) {
        this.torchTickTimer = 0.14;
        this.phone.os.addBurnMark(this.torchUv.x, this.torchUv.y, 0.34);
        this.spawnSmoke(this.torchWorldPt, this.temperature > 95, 0.85);
        this.spawnFire(this.torchWorldPt, 0.55);
      }
    }

    // Taser
    if (this.taserActive && this.mode === 'tools') {
      this.taserGroup.position.copy(this.taserWorldPt).add(new THREE.Vector3(0.42, 0.36, 1.02));
      this.taserGroup.lookAt(this.taserWorldPt);
      this.taserTickTimer -= dt;
      if (this.taserTickTimer <= 0) {
        this.taserTickTimer = 0.16;
        this.triggerTaserPulse(this.taserWorldPt, this.taserUv);
      } else {
        this.updateLightningGeometry(this.taserWorldPt);
      }
    } else if (this.taserTimer > 0) {
      this.taserTimer -= dt;
      this.updateLightningGeometry(this.taserWorldPt);
      if (this.taserTimer <= 0) {
        this.lightningLine.visible = false;
        this.lightningLine2.visible = false;
      }
    }

    // Thermal physics: 85°C warning & lag, 100°C+ swelling/smoke/flames & burnout!
    this.voltage = THREE.MathUtils.damp(this.voltage, this.isBurnedOut ? 0 : 3.9, 5, dt);

    if (!this.isBurnedOut) {
      if (this.temperature > 28 && !this.torchActive && this.activeApp !== 'benchmark' && this.thermalStage !== 'runaway') {
        this.temperature = Math.max(28, this.temperature - dt * (1.8 * spec.coolingPower));
      }

      if (this.temperature >= 100 || this.integrity <= 8) {
        this.thermalStage = 'runaway';
        this.isSwollen = true;
        this.runawayTimer += dt;
        this.temperature += dt * (20 + this.runawayTimer * 16);
        this.phone.swellAmount = Math.min(1.0, this.phone.swellAmount + dt * 0.38);
        this.phone.applyDeformation();

        const intensity = THREE.MathUtils.clamp((this.temperature - 95) / 70, 0.25, 1);
        this.sound.updateThermalHiss(true, intensity);

        this.smokeTimer -= dt;
        if (this.smokeTimer <= 0) {
          this.smokeTimer = 0.085 - intensity * 0.03;
          this.spawnSmoke(this.phoneGroupRoot.position, this.temperature > 125, 1 + intensity * 0.5);
        }
        if (this.temperature > 122) {
          this.fireTimer -= dt;
          if (this.fireTimer <= 0) {
            this.fireTimer = 0.09;
            this.spawnFire(this.phoneGroupRoot.position, 0.9);
          }
          this.actionLight.color.setHex(0xff5a12);
          this.actionLight.position.copy(this.phoneGroupRoot.position).add(new THREE.Vector3(0, 0.1, 0.7));
          this.actionLight.intensity = 3.5 + Math.random() * 2.2;
        }
        if (this.temperature >= 165 || this.integrity <= 0) {
          this.triggerBatteryExplosion();
        }
      } else if (this.temperature >= 85) {
        this.thermalStage = 'warning';
        this.sound.updateThermalHiss(true, 0.2);
        this.smokeTimer -= dt;
        if (this.smokeTimer <= 0) {
          this.smokeTimer = 0.32;
          this.spawnSmoke(this.phoneGroupRoot.position, false, 0.65);
        }
      } else if (this.temperature >= 55) {
        this.thermalStage = 'warm';
        this.sound.updateThermalHiss(false, 0);
      } else {
        this.thermalStage = 'normal';
        this.sound.updateThermalHiss(false, 0);
      }
    } else {
      this.fireTimer -= dt;
      if (this.fireTimer <= 0) { this.fireTimer = 0.12; this.spawnFire(this.phoneGroupRoot.position, 0.7); }
      this.smokeTimer -= dt;
      if (this.smokeTimer <= 0) { this.smokeTimer = 0.11; this.spawnSmoke(this.phoneGroupRoot.position, true, 1.0); }
      this.actionLight.color.setHex(0xff6b1a);
      this.actionLight.intensity = 2.6 + Math.sin(this.elapsed * 19) * 1.1;
    }

    if (!this.torchActive && !this.taserActive && !this.isBurnedOut && this.thermalStage !== 'runaway') {
      this.actionLight.intensity = THREE.MathUtils.damp(this.actionLight.intensity, 0, 12, dt);
    }

    if (this.explosionRingLife > 0) {
      this.explosionRingLife = Math.max(0, this.explosionRingLife - dt);
      const t = 1 - this.explosionRingLife / 0.72;
      this.explosionRing.scale.setScalar(1 + t * 14);
      (this.explosionRing.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
    }

    // Particles
    for (const s of this.shards) {
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) { s.active = false; s.mesh.visible = false; continue; }
      s.vel.y -= 15.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.rotVel.x * dt;
      s.mesh.rotation.y += s.rotVel.y * dt;
      if (s.mesh.position.y < 0.03) {
        s.mesh.position.y = 0.03;
        s.vel.y = Math.abs(s.vel.y) * 0.28;
        s.vel.x *= 0.65;
        s.vel.z *= 0.65;
      }
    }
    for (const sp of this.sparks) {
      if (!sp.active) continue;
      sp.life += dt;
      if (sp.life >= sp.maxLife) { sp.active = false; sp.mesh.visible = false; continue; }
      sp.vel.y -= 12 * dt;
      sp.mesh.position.addScaledVector(sp.vel, dt);
      sp.mesh.lookAt(sp.mesh.position.x + sp.vel.x, sp.mesh.position.y + sp.vel.y, sp.mesh.position.z + sp.vel.z);
    }
    for (const s of this.smokeSprites) {
      if (!s.active) continue;
      s.life += dt;
      if (s.life >= s.maxLife) { s.active = false; s.sprite.visible = false; continue; }
      const t = s.life / s.maxLife;
      s.sprite.position.addScaledVector(s.vel, dt);
      const sc = THREE.MathUtils.lerp(s.startScale, s.endScale, t);
      s.sprite.scale.set(sc, sc, sc);
      (s.sprite.material as THREE.SpriteMaterial).opacity = s.baseOpacity * (1 - t) * Math.min(1, t * 4);
    }
    for (const f of this.fireSprites) {
      if (!f.active) continue;
      f.life += dt;
      if (f.life >= f.maxLife) { f.active = false; f.sprite.visible = false; continue; }
      const t = f.life / f.maxLife;
      f.sprite.position.addScaledVector(f.vel, dt);
      const sc = THREE.MathUtils.lerp(f.startScale, f.endScale, t);
      f.sprite.scale.set(sc, sc, sc);
      (f.sprite.material as THREE.SpriteMaterial).opacity = f.baseOpacity * (1 - t);
    }

    // Refresh virtual phone OS canvas
    this.screenRefreshTimer -= dt;
    if (this.screenRefreshTimer <= 0) {
      this.screenRefreshTimer = 0.06;
      this.phone.os.render({
        temperature: this.temperature,
        integrity: this.integrity,
        batteryLevel: this.batteryLevel,
        cash: this.cash,
        isBurnedOut: this.isBurnedOut,
        elapsed: this.elapsed,
        dt: 0.06,
      });
    }

    this.telemetryPushTimer -= dt;
    if (this.telemetryPushTimer <= 0) {
      this.telemetryPushTimer = 0.12;
      this.pushTelemetry();
    }
  }

  private pushTelemetry(): void {
    this.onTelemetry({
      temperature: this.temperature,
      integrity: this.integrity,
      batteryLevel: this.batteryLevel,
      cash: this.cash,
      unlockedModels: this.unlockedModels,
      modelId: this.modelId,
      mode: this.mode,
      activeApp: this.activeApp,
      thermalStage: this.thermalStage,
      isSwollen: this.isSwollen,
      isBurnedOut: this.isBurnedOut,
      isPressing: this.pressActive,
      isOverheatLagging: this.temperature >= 85 && !this.isBurnedOut,
      flashlightOn: this.flashlightOn,
      brightness: this.brightness,
      voltage: this.voltage,
      lastRewardText: this.lastRewardText,
      lastRewardSeq: this.lastRewardSeq,
      snakeScore: this.phone?.os.snakeScore ?? 0,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const dt = Math.min(0.05, this.clock.getDelta());
    this.updateSimulation(dt);
    this.controls.update();

    if (this.shakeIntensity > 0.002) {
      this.shakeOffset.set(
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity,
        (Math.random() - 0.5) * this.shakeIntensity * 0.6
      );
      this.camera.position.add(this.shakeOffset);
      this.renderer.render(this.scene, this.camera);
      this.camera.position.sub(this.shakeOffset);
      this.shakeIntensity = THREE.MathUtils.damp(this.shakeIntensity, 0, 9.5, dt);
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) this.afterDraw(this.tick);
    else this.frameId = requestAnimationFrame(this.tick);
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('resize', this.handleResize);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.sound.dispose();
    if (this.phone) this.phone.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.controls.dispose();
    this.renderer.dispose();
    if (dom.parentNode === this.container) this.container.removeChild(dom);
    void _targetQuat;
    void _euler;
  }
}
