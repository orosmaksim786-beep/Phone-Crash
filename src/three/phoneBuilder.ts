import * as THREE from 'three';
import { PHONE_SPECS, type PhoneModelId, type PhoneSpec } from '../types/lab';
import { VirtualPhoneOs, type OsCallbacks } from './virtualPhoneOs';

export interface ImpactDent {
  x: number;
  y: number;
  zSide: number;
  depth: number;
  radius: number;
}

export interface DeformableMesh {
  mesh: THREE.Mesh;
  basePositions: Float32Array;
}

export interface BuiltPhone {
  group: THREE.Group;
  spec: PhoneSpec;
  os: VirtualPhoneOs;
  hitProxy: THREE.Mesh;
  screenMesh: THREE.Mesh;
  screenMaterial: THREE.MeshStandardMaterial;
  crackMesh: THREE.Mesh;
  bodyMaterial: THREE.MeshPhysicalMaterial;
  frameMaterial: THREE.MeshStandardMaterial;
  batteryPack: THREE.Mesh;
  batteryGlowMat: THREE.MeshStandardMaterial;
  flashlightSpot: THREE.SpotLight | null;
  flashlightLedMat: THREE.MeshStandardMaterial | null;
  waterCoolingMat: THREE.MeshStandardMaterial | null;
  deformables: DeformableMesh[];
  dents: ImpactDent[];
  bendAmount: number;
  crushAmount: number;
  swellAmount: number;
  charLevel: number;
  applyDeformation: () => void;
  addDent: (localX: number, localY: number, zSide: number, depth: number, radius?: number) => void;
  setCharLevel: (level: number) => void;
  setFlashlight: (on: boolean) => void;
  setBrightness: (val: number) => void;
  dispose: () => void;
}

function createRoundedRectShape(width: number, height: number, radius: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -width / 2;
  const y = -height / 2;
  const r = Math.min(radius, width * 0.45, height * 0.45);
  s.moveTo(x + r, y);
  s.lineTo(x + width - r, y);
  s.quadraticCurveTo(x + width, y, x + width, y + r);
  s.lineTo(x + width, y + height - r);
  s.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  s.lineTo(x + r, y + height);
  s.quadraticCurveTo(x, y + height, x, y + height - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export function buildPhone(modelId: PhoneModelId, maxAnisotropy: number, osCallbacks: OsCallbacks): BuiltPhone {
  const spec = PHONE_SPECS[modelId];
  const group = new THREE.Group();
  const deformables: DeformableMesh[] = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const trackDeformable = (mesh: THREE.Mesh) => {
    const posAttr = mesh.geometry.attributes.position as THREE.BufferAttribute;
    deformables.push({
      mesh,
      basePositions: new Float32Array(posAttr.array as Float32Array),
    });
  };

  const os = new VirtualPhoneOs(modelId, maxAnisotropy, osCallbacks);

  const bodyMaterial = new THREE.MeshPhysicalMaterial({
    color: spec.bodyColor,
    metalness: spec.metalness,
    roughness: spec.roughness,
    clearcoat: modelId === 'glassProMax' || modelId === 'cyberFlux' ? 1.0 : modelId === 'titan3310' ? 0.12 : 0.35,
    clearcoatRoughness: modelId === 'glassProMax' ? 0.06 : 0.36,
  });
  const frameMaterial = new THREE.MeshStandardMaterial({
    color: spec.frameColor,
    metalness: modelId === 'glassProMax' ? 0.94 : modelId === 'cyberFlux' ? 0.85 : modelId === 'titan3310' ? 0.42 : 0.25,
    roughness: modelId === 'glassProMax' ? 0.16 : modelId === 'cyberFlux' ? 0.22 : 0.48,
    emissive: modelId === 'cyberFlux' ? new THREE.Color(0x00a8c6) : new THREE.Color(0x000000),
    emissiveIntensity: modelId === 'cyberFlux' ? 0.45 : 0,
  });
  const darkTrimMat = new THREE.MeshStandardMaterial({
    color: 0x0b0e14,
    metalness: 0.4,
    roughness: 0.72,
  });
  disposables.push(bodyMaterial, frameMaterial, darkTrimMat);

  // 1. Subdivided main chassis
  const bodyGeo = new THREE.BoxGeometry(spec.width, spec.height, spec.depth, 12, 22, 3);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMaterial);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  group.add(bodyMesh);
  trackDeformable(bodyMesh);
  disposables.push(bodyGeo);

  // 2. Sculpted outer metallic perimeter frame
  const bezelThick = spec.isBrick ? 0.095 : 0.055;
  const frameGeo = new THREE.BoxGeometry(
    spec.width + bezelThick * 0.65,
    spec.height + bezelThick * 0.65,
    spec.depth * 0.84,
    12,
    22,
    2
  );
  const frameMesh = new THREE.Mesh(frameGeo, frameMaterial);
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  group.add(frameMesh);
  trackDeformable(frameMesh);
  disposables.push(frameGeo);

  // 3. Internal Li-ion battery pack (expands & glows red/orange during Thermal Runaway)
  const batGlowMat = new THREE.MeshStandardMaterial({
    color: 0x252c36,
    metalness: 0.65,
    roughness: 0.35,
    emissive: new THREE.Color(0xff3c00),
    emissiveIntensity: 0,
  });
  const batGeo = new THREE.BoxGeometry(spec.width * 0.74, spec.height * 0.56, spec.depth * 0.62, 8, 12, 2);
  const batteryPack = new THREE.Mesh(batGeo, batGlowMat);
  batteryPack.position.set(0, -spec.height * 0.08, -0.01);
  group.add(batteryPack);
  disposables.push(batGeo, batGlowMat);

  // 4. Screen & dynamic crack overlay
  let screenW = spec.width - 0.11;
  let screenH = spec.height - 0.13;
  let screenOffsetY = 0;

  if (spec.isBrick) {
    // Rugged armored bumpers on Titan 3310 corners
    const bumperGeo = new THREE.BoxGeometry(0.26, 0.32, spec.depth + 0.08);
    const bumperMat = new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.9, metalness: 0.05 });
    [
      [-spec.width / 2, spec.height / 2],
      [spec.width / 2, spec.height / 2],
      [-spec.width / 2, -spec.height / 2],
      [spec.width / 2, -spec.height / 2],
    ].forEach(([bx, by]) => {
      const b = new THREE.Mesh(bumperGeo, bumperMat);
      b.position.set(bx, by, 0);
      group.add(b);
    });
    disposables.push(bumperGeo, bumperMat);

    // Larger usable screen so player can still play Snake comfortably on Titan 3310
    screenW = spec.width * 0.8;
    screenH = spec.height * 0.78;
    screenOffsetY = spec.height * 0.04;
  }

  const screenZ = spec.depth / 2 + (spec.isBrick ? 0.025 : 0.008);
  const screenGeo = new THREE.PlaneGeometry(screenW, screenH, 12, 22);
  const screenMaterial = new THREE.MeshStandardMaterial({
    map: os.screenTexture,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: os.screenTexture,
    emissiveIntensity: spec.isBrick ? 0.65 : 0.98,
    roughness: 0.12,
    metalness: 0.06,
  });
  const screenMesh = new THREE.Mesh(screenGeo, screenMaterial);
  screenMesh.position.set(0, screenOffsetY, screenZ);
  screenMesh.userData.isScreen = true;
  group.add(screenMesh);
  trackDeformable(screenMesh);
  disposables.push(screenGeo, screenMaterial);

  // Crack & burn overlay
  const crackGeo = new THREE.PlaneGeometry(screenW, screenH, 12, 22);
  const crackMat = new THREE.MeshStandardMaterial({
    map: os.crackTexture,
    transparent: true,
    opacity: 1,
    roughness: 0.08,
    metalness: 0.25,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const crackMesh = new THREE.Mesh(crackGeo, crackMat);
  crackMesh.position.set(0, screenOffsetY, screenZ + 0.004);
  crackMesh.renderOrder = 3;
  group.add(crackMesh);
  trackDeformable(crackMesh);
  disposables.push(crackGeo, crackMat);

  // Protective clear glass sheen on modern smartphones
  if (!spec.isBrick) {
    const sheenGeo = new THREE.PlaneGeometry(spec.width - 0.05, spec.height - 0.07, 12, 22);
    const sheenMat = new THREE.MeshPhysicalMaterial({
      color: 0xdff6ff,
      transparent: true,
      opacity: 0.06,
      roughness: 0.04,
      metalness: 0.1,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      depthWrite: false,
    });
    const sheenMesh = new THREE.Mesh(sheenGeo, sheenMat);
    sheenMesh.position.set(0, 0, screenZ + 0.008);
    sheenMesh.renderOrder = 4;
    group.add(sheenMesh);
    trackDeformable(sheenMesh);
    disposables.push(sheenGeo, sheenMat);
  }

  // Side physical buttons + USB-C port
  const btnGeo = new THREE.BoxGeometry(0.055, 0.36, 0.07);
  const powerBtn = new THREE.Mesh(btnGeo, frameMaterial);
  powerBtn.position.set(spec.width / 2 + 0.025, 0.55, 0);
  const volUp = new THREE.Mesh(btnGeo, frameMaterial);
  volUp.scale.set(1, 0.72, 1);
  volUp.position.set(-spec.width / 2 - 0.025, 0.72, 0);
  const volDn = new THREE.Mesh(btnGeo, frameMaterial);
  volDn.scale.set(1, 0.72, 1);
  volDn.position.set(-spec.width / 2 - 0.025, 0.36, 0);
  group.add(powerBtn, volUp, volDn);
  disposables.push(btnGeo);

  // 5. Rear cameras + working 3D Flashlight beam SpotLight
  let flashlightSpot: THREE.SpotLight | null = null;
  let flashlightLedMat: THREE.MeshStandardMaterial | null = null;

  const bumpW = modelId === 'glassProMax' ? 0.64 : modelId === 'cyberFlux' ? 1.18 : 0.44;
  const bumpH = modelId === 'cyberFlux' ? 0.38 : 0.68;
  const bumpShape = createRoundedRectShape(bumpW, bumpH, 0.09);
  const bumpGeo = new THREE.ExtrudeGeometry(bumpShape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  const bumpMesh = new THREE.Mesh(bumpGeo, frameMaterial);
  bumpMesh.position.set(
    modelId === 'cyberFlux' ? 0 : -spec.width / 2 + bumpW / 2 + 0.14,
    spec.height / 2 - bumpH / 2 - 0.16,
    -spec.depth / 2 - 0.07
  );
  bumpMesh.castShadow = true;
  group.add(bumpMesh);
  disposables.push(bumpGeo);

  const lensRingGeo = new THREE.CylinderGeometry(0.11, 0.115, 0.04, 20);
  const lensGlassGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.045, 20);
  const lensGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x050914, metalness: 0.25, roughness: 0.05, clearcoat: 1.0 });
  disposables.push(lensRingGeo, lensGlassGeo, lensGlassMat);

  const lensCoords: Array<[number, number]> =
    modelId === 'glassProMax'
      ? [[-0.46, 1.22], [-0.46, 0.92], [-0.22, 1.07]]
      : modelId === 'cyberFlux'
        ? [[-0.36, 1.28], [0, 1.28], [0.36, 1.28]]
        : [[-0.42, 1.18], [-0.42, 0.88]];

  lensCoords.forEach(([lx, ly]) => {
    const ring = new THREE.Mesh(lensRingGeo, darkTrimMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(lx, ly, -spec.depth / 2 - 0.085);
    const glass = new THREE.Mesh(lensGlassGeo, lensGlassMat);
    glass.rotation.x = Math.PI / 2;
    glass.position.set(lx, ly, -spec.depth / 2 - 0.088);
    group.add(ring, glass);
  });

  // Flashlight LED + real SpotLight pointing out the back
  flashlightLedMat = new THREE.MeshStandardMaterial({
    color: 0xfef3c7,
    emissive: new THREE.Color(0xfff4c2),
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const ledGeo = new THREE.CircleGeometry(0.055, 16);
  const ledMesh = new THREE.Mesh(ledGeo, flashlightLedMat);
  ledMesh.rotation.y = Math.PI;
  ledMesh.position.set(modelId === 'cyberFlux' ? 0.52 : -0.18, modelId === 'cyberFlux' ? 1.28 : 1.32, -spec.depth / 2 - 0.085);
  group.add(ledMesh);
  disposables.push(ledGeo, flashlightLedMat);

  flashlightSpot = new THREE.SpotLight(0xfff6dc, 0, 18, Math.PI / 5, 0.45, 1.5);
  flashlightSpot.position.set(0, 1.15, -spec.depth / 2 - 0.14);
  const targetObj = new THREE.Object3D();
  targetObj.position.set(0, 0.8, -8);
  group.add(targetObj);
  flashlightSpot.target = targetObj;
  group.add(flashlightSpot);

  // 6. Signature glowing liquid-cooling channels on CyberPhone FLUX Edition
  let waterCoolingMat: THREE.MeshStandardMaterial | null = null;
  if (spec.hasWaterCooling) {
    waterCoolingMat = new THREE.MeshStandardMaterial({
      color: 0x00f0ff,
      emissive: new THREE.Color(0x00e5ff),
      emissiveIntensity: 2.2,
      roughness: 0.15,
      metalness: 0.4,
    });
    const tubeGeo = new THREE.CylinderGeometry(0.036, 0.036, 1.85, 12);
    const tubeL = new THREE.Mesh(tubeGeo, waterCoolingMat);
    tubeL.position.set(-0.34, -0.15, -spec.depth / 2 - 0.025);
    const tubeR = new THREE.Mesh(tubeGeo, waterCoolingMat);
    tubeR.position.set(0.34, -0.15, -spec.depth / 2 - 0.025);

    const coreGeo = new THREE.BoxGeometry(0.56, 0.56, 0.045);
    const core = new THREE.Mesh(coreGeo, waterCoolingMat);
    core.position.set(0, -0.15, -spec.depth / 2 - 0.02);

    group.add(tubeL, tubeR, core);
    disposables.push(tubeGeo, coreGeo, waterCoolingMat);
  }

  // 7. Simplified invisible hit proxy for raycasting grabs/tools
  const hitGeo = new THREE.BoxGeometry(spec.width + 0.1, spec.height + 0.1, spec.depth + 0.18);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitProxy = new THREE.Mesh(hitGeo, hitMat);
  hitProxy.userData.isPhoneHitProxy = true;
  group.add(hitProxy);
  disposables.push(hitGeo, hitMat);

  const built: BuiltPhone = {
    group,
    spec,
    os,
    hitProxy,
    screenMesh,
    screenMaterial,
    crackMesh,
    bodyMaterial,
    frameMaterial,
    batteryPack,
    batteryGlowMat: batGlowMat,
    flashlightSpot,
    flashlightLedMat,
    waterCoolingMat,
    deformables,
    dents: [],
    bendAmount: 0,
    crushAmount: 0,
    swellAmount: 0,
    charLevel: 0,

    applyDeformation() {
      const halfH = spec.height * 0.5;
      for (const item of deformables) {
        const posAttr = item.mesh.geometry.attributes.position as THREE.BufferAttribute;
        const arr = posAttr.array as Float32Array;
        const base = item.basePositions;
        const localYOffset = item.mesh.position.y;
        const localZOffset = item.mesh.position.z;

        for (let i = 0; i < arr.length; i += 3) {
          const bx = base[i];
          const by = base[i + 1];
          const bz = base[i + 2];

          const worldLocalX = bx;
          const worldLocalY = by + localYOffset;
          const worldLocalZ = bz + localZOffset;

          let dx = 0;
          let dy = 0;
          let dz = 0;

          const normY = worldLocalY / halfH;
          dz += built.bendAmount * (normY * normY - 0.55) * 0.55;

          if (built.crushAmount > 0.001) {
            const compress = built.crushAmount * 0.24;
            dy -= worldLocalY * compress * 0.55;
            dx += Math.sign(worldLocalX || 1) * Math.abs(worldLocalX) * compress * 0.22;
          }

          if (built.swellAmount > 0.001) {
            const distFromBat = Math.hypot(worldLocalX * 1.15, (worldLocalY + 0.16) * 0.85);
            const bulge = Math.max(0, 1 - distFromBat / 1.05);
            const smooth = bulge * bulge * built.swellAmount;
            dz += (worldLocalZ >= 0 ? 1 : -1) * smooth * 0.44;
          }

          for (let d = 0; d < built.dents.length; d++) {
            const dent = built.dents[d];
            const dist = Math.hypot(worldLocalX - dent.x, worldLocalY - dent.y);
            if (dist < dent.radius) {
              const t = 1 - dist / dent.radius;
              dz -= dent.zSide * t * t * dent.depth;
            }
          }

          arr[i] = bx + dx;
          arr[i + 1] = by + dy;
          arr[i + 2] = bz + dz;
        }
        posAttr.needsUpdate = true;
        item.mesh.geometry.computeVertexNormals();
      }

      const bs = 1 + built.swellAmount * 1.65;
      batteryPack.scale.set(1 + built.swellAmount * 0.08, 1 + built.swellAmount * 0.06, bs);
      batGlowMat.emissiveIntensity = built.swellAmount > 0.15 ? (built.swellAmount - 0.15) * 4.5 : 0;
    },

    addDent(localX: number, localY: number, zSide: number, depth: number, radius = 0.55) {
      built.dents.push({ x: localX, y: localY, zSide, depth, radius });
      if (built.dents.length > 22) built.dents.shift();
      built.applyDeformation();
    },

    setCharLevel(level: number) {
      built.charLevel = Math.min(1, Math.max(0, level));
      bodyMaterial.color.copy(new THREE.Color(spec.bodyColor)).lerp(new THREE.Color(0x0b0807), built.charLevel * 0.92);
      bodyMaterial.roughness = THREE.MathUtils.lerp(spec.roughness, 0.94, built.charLevel);
      bodyMaterial.metalness = THREE.MathUtils.lerp(spec.metalness, 0.08, built.charLevel);
      frameMaterial.color.copy(new THREE.Color(spec.frameColor)).lerp(new THREE.Color(0x161210), built.charLevel * 0.86);
      if (waterCoolingMat) {
        waterCoolingMat.emissiveIntensity = Math.max(0, 2.2 * (1 - built.charLevel));
      }
    },

    setFlashlight(on: boolean) {
      if (flashlightSpot) flashlightSpot.intensity = on ? 18 : 0;
      if (flashlightLedMat) flashlightLedMat.emissiveIntensity = on ? 4.5 : 0;
    },

    setBrightness(val: number) {
      screenMaterial.emissiveIntensity = (spec.isBrick ? 0.65 : 0.98) * val;
    },

    dispose() {
      os.dispose();
      disposables.forEach((d) => d.dispose());
    },
  };

  return built;
}
