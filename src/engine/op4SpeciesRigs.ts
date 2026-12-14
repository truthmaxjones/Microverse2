import * as THREE from 'three';
import type { WildlingIndividual } from '../types/livingUniverse';
import type { MicroverseMaterialLibrary } from './materialLibrary';
import type { WildlingAnimationMotion } from './speciesRigs';

function blendPose(current: number, target: number, lambda: number, dt: number): number {
  const alpha = 1 - Math.exp(-lambda * Math.max(0.004, Math.min(dt, 0.12)));
  return current + (target - current) * alpha;
}

function makeHitTarget(
  wildling: WildlingIndividual,
  radius: number,
  yOffset: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.Mesh {
  const hitGeo = new THREE.SphereGeometry(radius, 8, 6);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitMesh = new THREE.Mesh(hitGeo, hitMat);
  hitMesh.position.y = yOffset;
  hitMesh.userData = { entityType: 'wildling', entityId: wildling.id };
  disposables.push(hitGeo, hitMat);
  return hitMesh;
}

function makeGroundShadow(
  radius: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.Mesh {
  const geo = new THREE.CircleGeometry(radius, 12);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({
    color: '#060c14',
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = 0.0012;
  disposables.push(geo, mat);
  return mesh;
}

// ============================================================================
// SPECIES 5: EMERALD RUNNER (REPTILIAN — AGILE CLIMBING LIZARD)
// ============================================================================

export interface EmeraldRunnerRigHandles {
  kind: 'emerald_runner';
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  shadowDisc: THREE.Mesh;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  jawPivot: THREE.Group;
  rearTorsoPivot: THREE.Group;
  tailBasePivot: THREE.Group;
  tailTipPivot: THREE.Group;
  legs: {
    flUpper: THREE.Group;
    flLower: THREE.Group;
    frUpper: THREE.Group;
    frLower: THREE.Group;
    blUpper: THREE.Group;
    blLower: THREE.Group;
    brUpper: THREE.Group;
    brLower: THREE.Group;
  };
  baseBodyY: number;
}

export function buildArticulatedEmeraldRunner(
  wildling: WildlingIndividual,
  _matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): EmeraldRunnerRigHandles {
  const g = wildling.genome;
  const stageScale = wildling.lifeStage === 'juvenile' ? 0.72 : wildling.lifeStage === 'elder' ? 1.05 : 1.0;
  const sc = g.bodyScale * stageScale * 0.92;
  const lenScale = g.bodyLength;
  const tailScale = g.tailLength;
  const crestScale = g.crestProminence;
  const irid = g.iridescence ?? 0.55;

  const group = new THREE.Group();
  group.name = `wildling-${wildling.id}`;

  const scaleMat = new THREE.MeshStandardMaterial({
    color: g.primaryColorHex,
    roughness: Math.max(0.28, 0.52 - irid * 0.18),
    metalness: 0.18 + irid * 0.16,
  });
  const bellyMat = new THREE.MeshStandardMaterial({
    color: g.secondaryColorHex,
    roughness: 0.56,
    metalness: 0.08,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: g.accentColorHex,
    roughness: 0.34,
    metalness: 0.24,
    emissive: g.accentColorHex,
    emissiveIntensity: 0.12,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: g.eyeColorHex,
    roughness: 0.18,
    metalness: 0.12,
    emissive: g.eyeColorHex,
    emissiveIntensity: 0.32,
  });
  const clawMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.45,
    metalness: 0.2,
  });
  disposables.push(scaleMat, bellyMat, accentMat, eyeMat, clawMat);

  const shadowDisc = makeGroundShadow(0.024 * sc, disposables);
  group.add(shadowDisc);

  const baseBodyY = 0.0115 * sc;
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = baseBodyY;
  group.add(bodyRoot);

  // Slender front torso + ribbed chest scales
  const chestGeo = new THREE.CapsuleGeometry(0.0068 * sc, 0.016 * sc * lenScale, 5, 8);
  chestGeo.rotateX(Math.PI / 2);
  const chest = new THREE.Mesh(chestGeo, scaleMat);
  chest.position.z = 0.005 * sc * lenScale;
  chest.scale.set(1.06, 0.78, 1.0);
  bodyRoot.add(chest);

  const bellyGeo = new THREE.SphereGeometry(0.0062 * sc, 8, 6);
  bellyGeo.scale(0.95, 0.52, 2.0 * lenScale);
  const belly = new THREE.Mesh(bellyGeo, bellyMat);
  belly.position.set(0, -0.0022 * sc, 0.003 * sc);
  bodyRoot.add(belly);

  // Dorsal emerald ridge spines along thorax
  const spineGeo = new THREE.ConeGeometry(0.0018 * sc, 0.0058 * sc * crestScale, 4);
  for (let i = 0; i < 4; i++) {
    const spine = new THREE.Mesh(spineGeo, accentMat);
    spine.position.set(0, 0.0056 * sc, (0.012 - i * 0.0052) * sc * lenScale);
    spine.rotation.x = -0.32;
    bodyRoot.add(spine);
  }
  disposables.push(chestGeo, bellyGeo, spineGeo);

  // Neck + articulated angular reptilian head with brow ridges & jaw
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.0018 * sc, 0.0165 * sc * lenScale);
  bodyRoot.add(neckPivot);

  const neckGeo = new THREE.CylinderGeometry(0.0042 * sc, 0.0055 * sc, 0.009 * sc, 6);
  neckGeo.rotateX(Math.PI / 2);
  const neck = new THREE.Mesh(neckGeo, scaleMat);
  neck.position.z = 0.0035 * sc;
  neckPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.001 * sc, 0.0075 * sc);
  neckPivot.add(headPivot);

  const craniumGeo = new THREE.BoxGeometry(0.0095 * sc, 0.0056 * sc, 0.011 * sc);
  const cranium = new THREE.Mesh(craniumGeo, scaleMat);
  cranium.position.set(0, 0.001 * sc, 0.004 * sc);
  headPivot.add(cranium);

  const snoutGeo = new THREE.ConeGeometry(0.0052 * sc, 0.0125 * sc, 5);
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.scale(0.95, 0.62, 1.0);
  const snout = new THREE.Mesh(snoutGeo, scaleMat);
  snout.position.set(0, 0.0005 * sc, 0.013 * sc);
  headPivot.add(snout);

  // Subtle cranial frill / crest hornlets
  const crestGeo = new THREE.ConeGeometry(0.0019 * sc, 0.007 * sc * crestScale, 4);
  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(crestGeo, accentMat);
    horn.position.set(side * 0.0036 * sc, 0.0042 * sc, 0.001 * sc);
    horn.rotation.set(-0.65, 0, side * -0.28);
    headPivot.add(horn);
  }

  // Distinct reptilian eyes with brow ridge
  const eyeGeo = new THREE.SphereGeometry(0.0017 * sc, 6, 5);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.0046 * sc, 0.0022 * sc, 0.0068 * sc);
    headPivot.add(eye);
  }

  const jawPivot = new THREE.Group();
  jawPivot.position.set(0, -0.0016 * sc, 0.004 * sc);
  const jawGeo = new THREE.ConeGeometry(0.0042 * sc, 0.011 * sc, 4);
  jawGeo.rotateX(Math.PI / 2);
  jawGeo.scale(0.92, 0.42, 1.0);
  const jaw = new THREE.Mesh(jawGeo, bellyMat);
  jaw.position.z = 0.0065 * sc;
  jawPivot.add(jaw);
  headPivot.add(jawPivot);
  disposables.push(neckGeo, craniumGeo, snoutGeo, crestGeo, eyeGeo, jawGeo);

  // Rear torso segment for sinusoidal lizard S-curve spine undulation
  const rearTorsoPivot = new THREE.Group();
  rearTorsoPivot.position.set(0, 0, -0.006 * sc * lenScale);
  bodyRoot.add(rearTorsoPivot);

  const pelvisGeo = new THREE.CapsuleGeometry(0.0058 * sc, 0.013 * sc * lenScale, 5, 7);
  pelvisGeo.rotateX(Math.PI / 2);
  const pelvis = new THREE.Mesh(pelvisGeo, scaleMat);
  pelvis.position.z = -0.0065 * sc * lenScale;
  pelvis.scale.set(1.02, 0.74, 1.0);
  rearTorsoPivot.add(pelvis);

  // Long two-stage counterbalance whip tail
  const tailBasePivot = new THREE.Group();
  tailBasePivot.position.set(0, 0.0005 * sc, -0.0145 * sc * lenScale);
  rearTorsoPivot.add(tailBasePivot);

  const tailSeg1Len = 0.025 * sc * tailScale;
  const tailSeg1Geo = new THREE.CylinderGeometry(0.0024 * sc, 0.0048 * sc, tailSeg1Len, 6);
  tailSeg1Geo.rotateX(Math.PI / 2);
  const tailSeg1 = new THREE.Mesh(tailSeg1Geo, scaleMat);
  tailSeg1.position.z = -tailSeg1Len * 0.5;
  tailBasePivot.add(tailSeg1);

  const tailTipPivot = new THREE.Group();
  tailTipPivot.position.set(0, 0, -tailSeg1Len);
  tailBasePivot.add(tailTipPivot);

  const tailSeg2Len = 0.028 * sc * tailScale;
  const tailSeg2Geo = new THREE.ConeGeometry(0.0024 * sc, tailSeg2Len, 5);
  tailSeg2Geo.rotateX(-Math.PI / 2);
  const tailSeg2 = new THREE.Mesh(tailSeg2Geo, accentMat);
  tailSeg2.position.z = -tailSeg2Len * 0.5;
  tailTipPivot.add(tailSeg2);
  disposables.push(pelvisGeo, tailSeg1Geo, tailSeg2Geo);

  // Four sprawling articulated limbs with splayed gripping climbing toes
  const upperLen = 0.0115 * sc * g.legLength;
  const lowerLen = 0.011 * sc * g.legLength;
  const upperGeo = new THREE.CylinderGeometry(0.0024 * sc, 0.002 * sc, upperLen, 5);
  const lowerGeo = new THREE.CylinderGeometry(0.0019 * sc, 0.0015 * sc, lowerLen, 5);
  const toeGeo = new THREE.ConeGeometry(0.0009 * sc, 0.0046 * sc, 3);
  toeGeo.rotateX(Math.PI / 2);
  disposables.push(upperGeo, lowerGeo, toeGeo);

  const makeSprawlingLeg = (
    parent: THREE.Group,
    side: -1 | 1,
    zPos: number,
  ): { upper: THREE.Group; lower: THREE.Group } => {
    const upper = new THREE.Group();
    upper.position.set(side * 0.0064 * sc, -0.001 * sc, zPos);
    const femur = new THREE.Mesh(upperGeo, scaleMat);
    femur.rotation.z = side * 1.05;
    femur.position.set(side * upperLen * 0.45, -upperLen * 0.22, 0);
    upper.add(femur);

    const lower = new THREE.Group();
    lower.position.set(side * upperLen * 0.85, -upperLen * 0.42, 0);
    const tibia = new THREE.Mesh(lowerGeo, bellyMat);
    tibia.position.set(side * 0.0015 * sc, -lowerLen * 0.46, 0);
    lower.add(tibia);

    // Three gripping splayed digits
    for (const spread of [-0.45, 0, 0.45]) {
      const toe = new THREE.Mesh(toeGeo, clawMat);
      toe.position.set(side * 0.0018 * sc + spread * 0.0022 * sc, -lowerLen * 0.92, 0.0022 * sc);
      toe.rotation.y = spread;
      lower.add(toe);
    }

    upper.add(lower);
    parent.add(upper);
    return { upper, lower };
  };

  const fl = makeSprawlingLeg(bodyRoot, -1, 0.0105 * sc * lenScale);
  const fr = makeSprawlingLeg(bodyRoot, 1, 0.0105 * sc * lenScale);
  const bl = makeSprawlingLeg(rearTorsoPivot, -1, -0.0095 * sc * lenScale);
  const br = makeSprawlingLeg(rearTorsoPivot, 1, -0.0095 * sc * lenScale);

  const hitTarget = makeHitTarget(wildling, 0.045 * sc, 0.018 * sc, disposables);
  group.add(hitTarget);

  return {
    kind: 'emerald_runner',
    group,
    hitTarget,
    bodyRoot,
    shadowDisc,
    neckPivot,
    headPivot,
    jawPivot,
    rearTorsoPivot,
    tailBasePivot,
    tailTipPivot,
    legs: {
      flUpper: fl.upper,
      flLower: fl.lower,
      frUpper: fr.upper,
      frLower: fr.lower,
      blUpper: bl.upper,
      blLower: bl.lower,
      brUpper: br.upper,
      brLower: br.lower,
    },
    baseBodyY,
  };
}

export function animateEmeraldRunner(
  rig: EmeraldRunnerRigHandles,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  detailLod: boolean,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const dt = motion?.dt ?? 1 / 60;
  const speedNorm = motion?.speedNorm ?? 0.35;
  const turnRate = motion?.turnRate ?? 0;
  const act = wildling.activity;

  const isResting = act === 'resting' || act === 'sheltering';
  const isBasking = act === 'basking';
  const isClimbing = act === 'climbing';
  const isSprinting = act === 'hunting' || act === 'evading';
  const moving = !isResting && !isBasking && speedNorm > 0.06;

  const freq = isSprinting ? 11.5 : isClimbing ? 7.8 : 5.2 + speedNorm * 4.5;
  const p = elapsedSeconds * freq + indexOffset * 1.9;
  const amp = moving ? Math.min(1, 0.28 + speedNorm * 0.8) : 0;

  let targetY = rig.baseBodyY;
  let targetPitch = 0;
  let targetRoll = THREE.MathUtils.clamp(-turnRate * 0.18 * amp, -0.22, 0.22);
  let targetRearYaw = -turnRate * 0.32;
  let targetTailYaw = -turnRate * 0.45;
  let targetTailTipYaw = -turnRate * 0.35;
  let targetHeadYaw = THREE.MathUtils.clamp(turnRate * 0.35, -0.4, 0.4);
  let targetHeadPitch = 0;
  let targetJawPitch = 0;

  let flY = 0;
  let frY = 0;
  let blY = 0;
  let brY = 0;

  if (isBasking) {
    // Flattened solar-warming posture with slow calm rib breathing & alert head angle
    targetY = rig.baseBodyY * 0.62 + Math.sin(elapsedSeconds * 1.4 + indexOffset) * 0.0007;
    targetPitch = -0.06;
    targetHeadPitch = -0.14;
    targetHeadYaw = Math.sin(elapsedSeconds * 0.65 + indexOffset) * 0.25;
    targetTailYaw = Math.sin(elapsedSeconds * 0.5 + indexOffset) * 0.12;
  } else if (isResting) {
    targetY = rig.baseBodyY * 0.55;
    targetPitch = 0.05;
    targetHeadPitch = 0.16;
    targetRearYaw = 0.24;
    targetTailYaw = 0.38;
  } else {
    // Classic lateral S-curve reptilian spine undulation
    const sWave = Math.sin(p) * amp;
    const sCos = Math.cos(p) * amp;
    targetY = rig.baseBodyY + (isClimbing ? 0.0025 : 0) + Math.abs(sWave) * 0.0018;
    targetPitch = isClimbing ? -0.34 : isSprinting ? -0.05 : act === 'foraging' ? 0.16 : 0;
    targetRearYaw += sWave * (isSprinting ? 0.38 : 0.24);
    targetTailYaw += -sCos * (isSprinting ? 0.46 : 0.3);
    targetTailTipYaw += -Math.sin(p - 0.8) * amp * 0.48;

    const legSwing = isSprinting ? 0.72 : 0.52;
    flY = sWave * legSwing;
    brY = -sWave * legSwing;
    frY = -sWave * legSwing;
    blY = sWave * legSwing;

    if (act === 'foraging' || act === 'hunting') {
      targetHeadPitch = 0.18 + Math.sin(elapsedSeconds * 4.2 + indexOffset) * 0.08;
      targetJawPitch = act === 'hunting' ? Math.max(0, Math.sin(elapsedSeconds * 6.0)) * 0.24 : 0.04;
    } else if (!moving) {
      // Quick alert lizard head-tilt scanning
      targetHeadYaw = Math.sin(elapsedSeconds * 1.9 + indexOffset) * 0.42;
      targetHeadPitch = -0.08 + Math.cos(elapsedSeconds * 2.3 + indexOffset) * 0.08;
    }
  }

  const rate = moving ? 14 : 7.5;
  rig.bodyRoot.position.y = blendPose(rig.bodyRoot.position.y, targetY, rate, dt);
  rig.bodyRoot.rotation.x = blendPose(rig.bodyRoot.rotation.x, targetPitch, rate, dt);
  rig.bodyRoot.rotation.z = blendPose(rig.bodyRoot.rotation.z, targetRoll, 9, dt);

  rig.rearTorsoPivot.rotation.y = blendPose(rig.rearTorsoPivot.rotation.y, targetRearYaw, rate, dt);
  rig.tailBasePivot.rotation.y = blendPose(rig.tailBasePivot.rotation.y, targetTailYaw, rate, dt);
  rig.tailTipPivot.rotation.y = blendPose(rig.tailTipPivot.rotation.y, targetTailTipYaw, rate, dt);

  rig.headPivot.rotation.y = blendPose(rig.headPivot.rotation.y, targetHeadYaw, 10, dt);
  rig.headPivot.rotation.x = blendPose(rig.headPivot.rotation.x, targetHeadPitch, 10, dt);
  if (detailLod) {
    rig.jawPivot.rotation.x = blendPose(rig.jawPivot.rotation.x, targetJawPitch, 12, dt);
  }

  rig.legs.flUpper.rotation.y = blendPose(rig.legs.flUpper.rotation.y, flY, rate, dt);
  rig.legs.frUpper.rotation.y = blendPose(rig.legs.frUpper.rotation.y, frY, rate, dt);
  rig.legs.blUpper.rotation.y = blendPose(rig.legs.blUpper.rotation.y, blY, rate, dt);
  rig.legs.brUpper.rotation.y = blendPose(rig.legs.brUpper.rotation.y, brY, rate, dt);
}

// ============================================================================
// SPECIES 6: OBSIDIAN SHELLBACK (REPTILIAN — ARMORED VOLCANIC TORTOISE-REPTILE)
// ============================================================================

export interface ObsidianShellbackRigHandles {
  kind: 'obsidian_shellback';
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  shadowDisc: THREE.Mesh;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  tailPivot: THREE.Group;
  legs: {
    fl: THREE.Group;
    fr: THREE.Group;
    bl: THREE.Group;
    br: THREE.Group;
  };
  baseBodyY: number;
  baseNeckZ: number;
}

export function buildArticulatedObsidianShellback(
  wildling: WildlingIndividual,
  _matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): ObsidianShellbackRigHandles {
  const g = wildling.genome;
  const stageScale = wildling.lifeStage === 'juvenile' ? 0.7 : wildling.lifeStage === 'elder' ? 1.08 : 1.0;
  const sc = g.bodyScale * stageScale * 1.02;
  const armor = g.armorThickness ?? 1.05;

  const group = new THREE.Group();
  group.name = `wildling-${wildling.id}`;

  const shellMat = new THREE.MeshStandardMaterial({
    color: g.primaryColorHex,
    roughness: 0.34,
    metalness: 0.42,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: g.secondaryColorHex,
    roughness: 0.72,
    metalness: 0.1,
  });
  const mineralMat = new THREE.MeshStandardMaterial({
    color: g.accentColorHex,
    roughness: 0.28,
    metalness: 0.48,
    emissive: g.accentColorHex,
    emissiveIntensity: 0.18,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: g.eyeColorHex,
    roughness: 0.2,
    emissive: g.eyeColorHex,
    emissiveIntensity: 0.38,
  });
  disposables.push(shellMat, skinMat, mineralMat, eyeMat);

  const shadowDisc = makeGroundShadow(0.032 * sc, disposables);
  group.add(shadowDisc);

  const baseBodyY = 0.0135 * sc;
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = baseBodyY;
  group.add(bodyRoot);

  // Underside plastron plate
  const plastronGeo = new THREE.CylinderGeometry(0.017 * sc, 0.016 * sc, 0.005 * sc, 8);
  plastronGeo.scale(0.88, 1.0, 1.18 * g.bodyLength);
  const plastron = new THREE.Mesh(plastronGeo, skinMat);
  plastron.position.y = -0.002 * sc;
  bodyRoot.add(plastron);

  // Domed obsidian carapace shell
  const carapaceGeo = new THREE.SphereGeometry(0.0195 * sc, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.56);
  carapaceGeo.scale(0.92, 0.72 * (0.85 + armor * 0.18), 1.2 * g.bodyLength);
  const carapace = new THREE.Mesh(carapaceGeo, shellMat);
  carapace.position.y = -0.001 * sc;
  bodyRoot.add(carapace);

  // Segmented volcanic dorsal ridge plates + lateral hexagonal scutes
  const plateGeo = new THREE.CylinderGeometry(0.0046 * sc, 0.0062 * sc, 0.0042 * sc * armor, 6);
  for (let i = 0; i < 3; i++) {
    const z = (0.009 - i * 0.009) * sc * g.bodyLength;
    const ridgePlate = new THREE.Mesh(plateGeo, mineralMat);
    ridgePlate.position.set(0, (0.0125 - Math.abs(i - 1) * 0.0018) * sc * armor, z);
    ridgePlate.rotation.x = (i - 1) * 0.18;
    bodyRoot.add(ridgePlate);
  }

  const scuteGeo = new THREE.DodecahedronGeometry(0.0048 * sc, 0);
  scuteGeo.scale(1.1, 0.55, 1.2);
  for (const side of [-1, 1]) {
    for (const zOff of [-0.007, 0.007]) {
      const scute = new THREE.Mesh(scuteGeo, shellMat);
      scute.position.set(side * 0.0125 * sc, 0.0055 * sc, zOff * sc * g.bodyLength);
      scute.rotation.z = side * -0.45;
      bodyRoot.add(scute);
    }
  }
  disposables.push(plastronGeo, carapaceGeo, plateGeo, scuteGeo);

  // Retractable armored neck & stout beak-like reptilian head
  const baseNeckZ = 0.02 * sc * g.bodyLength;
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.0005 * sc, baseNeckZ);
  bodyRoot.add(neckPivot);

  const neckGeo = new THREE.CylinderGeometry(0.0048 * sc, 0.0062 * sc, 0.011 * sc, 6);
  neckGeo.rotateX(Math.PI / 2);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.z = 0.003 * sc;
  neckPivot.add(neck);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.0012 * sc, 0.0082 * sc);
  neckPivot.add(headPivot);

  const headGeo = new THREE.BoxGeometry(0.0105 * sc, 0.0076 * sc, 0.0115 * sc);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.z = 0.0035 * sc;
  headPivot.add(head);

  const browPlateGeo = new THREE.BoxGeometry(0.0114 * sc, 0.0028 * sc, 0.0108 * sc);
  const browPlate = new THREE.Mesh(browPlateGeo, shellMat);
  browPlate.position.set(0, 0.0042 * sc, 0.0032 * sc);
  headPivot.add(browPlate);

  const eyeGeo = new THREE.SphereGeometry(0.0016 * sc, 6, 5);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.0052 * sc, 0.0012 * sc, 0.0062 * sc);
    headPivot.add(eye);
  }
  disposables.push(neckGeo, headGeo, browPlateGeo, eyeGeo);

  // Short armored stub-tail
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, -0.001 * sc, -0.021 * sc * g.bodyLength);
  const tailGeo = new THREE.ConeGeometry(0.0042 * sc, 0.014 * sc * g.tailLength, 5);
  tailGeo.rotateX(-Math.PI / 2);
  const tail = new THREE.Mesh(tailGeo, shellMat);
  tail.position.z = -0.006 * sc;
  tailPivot.add(tail);
  bodyRoot.add(tailPivot);
  disposables.push(tailGeo);

  // Four stout pillar-like legs with armored knee scales
  const legLen = 0.0135 * sc * g.legLength;
  const legGeo = new THREE.CylinderGeometry(0.0038 * sc, 0.0045 * sc, legLen, 6);
  const kneeGeo = new THREE.BoxGeometry(0.0048 * sc, 0.0046 * sc, 0.0036 * sc);
  disposables.push(legGeo, kneeGeo);

  const makeStoutLeg = (x: number, z: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(x, -0.0015 * sc, z);
    const col = new THREE.Mesh(legGeo, skinMat);
    col.position.y = -legLen * 0.45;
    pivot.add(col);
    const guard = new THREE.Mesh(kneeGeo, shellMat);
    guard.position.set(Math.sign(x) * 0.0022 * sc, -legLen * 0.35, 0.0022 * sc);
    pivot.add(guard);
    bodyRoot.add(pivot);
    return pivot;
  };

  const fl = makeStoutLeg(-0.0135 * sc, 0.0115 * sc * g.bodyLength);
  const fr = makeStoutLeg(0.0135 * sc, 0.0115 * sc * g.bodyLength);
  const bl = makeStoutLeg(-0.0135 * sc, -0.0115 * sc * g.bodyLength);
  const br = makeStoutLeg(0.0135 * sc, -0.0115 * sc * g.bodyLength);

  const hitTarget = makeHitTarget(wildling, 0.048 * sc, 0.02 * sc, disposables);
  group.add(hitTarget);

  return {
    kind: 'obsidian_shellback',
    group,
    hitTarget,
    bodyRoot,
    shadowDisc,
    neckPivot,
    headPivot,
    tailPivot,
    legs: { fl, fr, bl, br },
    baseBodyY,
    baseNeckZ,
  };
}

export function animateObsidianShellback(
  rig: ObsidianShellbackRigHandles,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  _detailLod: boolean,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const dt = motion?.dt ?? 1 / 60;
  const speedNorm = motion?.speedNorm ?? 0.25;
  const turnRate = motion?.turnRate ?? 0;
  const act = wildling.activity;

  const isDefending = act === 'defending' || act === 'evading';
  const isResting = act === 'resting' || act === 'sheltering' || act === 'basking';
  const moving = !isDefending && !isResting && speedNorm > 0.05;

  let targetY = rig.baseBodyY;
  let targetPitch = 0;
  let targetRoll = 0;
  let targetNeckZ = rig.baseNeckZ;
  let targetHeadPitch = 0;
  let targetHeadYaw = THREE.MathUtils.clamp(turnRate * 0.22, -0.25, 0.25);
  let flX = 0;
  let frX = 0;
  let blX = 0;
  let brX = 0;
  let legTuckZ = 0;

  if (isDefending) {
    // Defensive obsidian brace: shell drops flush onto ground, head & limbs retract inward!
    targetY = rig.baseBodyY * 0.36;
    targetNeckZ = rig.baseNeckZ * 0.48;
    targetHeadPitch = 0.25;
    targetHeadYaw = 0;
    legTuckZ = 0.55;
  } else if (isResting) {
    targetY = rig.baseBodyY * 0.56 + Math.sin(elapsedSeconds * 1.1 + indexOffset) * 0.0006;
    targetNeckZ = rig.baseNeckZ * (act === 'basking' ? 0.96 : 0.72);
    targetHeadPitch = act === 'basking' ? -0.1 : 0.14;
    targetHeadYaw = act === 'basking' ? Math.sin(elapsedSeconds * 0.45 + indexOffset) * 0.2 : 0;
  } else {
    // Heavy deliberate alternating gait with authentic lateral shell rock
    const p = elapsedSeconds * (2.6 + speedNorm * 2.4) + indexOffset * 1.5;
    const amp = moving ? Math.min(1, 0.3 + speedNorm * 0.75) : 0;
    const stride = Math.sin(p) * amp;
    targetY = rig.baseBodyY + Math.abs(stride) * 0.0014;
    targetRoll = stride * 0.075 - turnRate * 0.05;
    targetPitch = act === 'foraging' || act === 'scavenging' ? 0.1 : 0;
    flX = stride * 0.36;
    brX = stride * 0.36;
    frX = -stride * 0.36;
    blX = -stride * 0.36;
    targetHeadPitch = act === 'foraging' || act === 'scavenging'
      ? 0.24 + Math.sin(elapsedSeconds * 2.4 + indexOffset) * 0.08
      : -0.04;
  }

  const rate = isDefending ? 11 : 6.5;
  rig.bodyRoot.position.y = blendPose(rig.bodyRoot.position.y, targetY, rate, dt);
  rig.bodyRoot.rotation.x = blendPose(rig.bodyRoot.rotation.x, targetPitch, rate, dt);
  rig.bodyRoot.rotation.z = blendPose(rig.bodyRoot.rotation.z, targetRoll, rate, dt);
  rig.neckPivot.position.z = blendPose(rig.neckPivot.position.z, targetNeckZ, rate, dt);
  rig.headPivot.rotation.x = blendPose(rig.headPivot.rotation.x, targetHeadPitch, 7, dt);
  rig.headPivot.rotation.y = blendPose(rig.headPivot.rotation.y, targetHeadYaw, 7, dt);

  rig.legs.fl.rotation.x = blendPose(rig.legs.fl.rotation.x, flX, rate, dt);
  rig.legs.fr.rotation.x = blendPose(rig.legs.fr.rotation.x, frX, rate, dt);
  rig.legs.bl.rotation.x = blendPose(rig.legs.bl.rotation.x, blX, rate, dt);
  rig.legs.br.rotation.x = blendPose(rig.legs.br.rotation.x, brX, rate, dt);

  rig.legs.fl.rotation.z = blendPose(rig.legs.fl.rotation.z, legTuckZ, rate, dt);
  rig.legs.fr.rotation.z = blendPose(rig.legs.fr.rotation.z, -legTuckZ, rate, dt);
  rig.legs.bl.rotation.z = blendPose(rig.legs.bl.rotation.z, legTuckZ, rate, dt);
  rig.legs.br.rotation.z = blendPose(rig.legs.br.rotation.z, -legTuckZ, rate, dt);

  rig.tailPivot.rotation.y = Math.sin(elapsedSeconds * 1.4 + indexOffset) * 0.14;
}

// ============================================================================
// SPECIES 7: JEWELBACK (INSECTOID — SIX-LEGGED IRIDESCENT BEETLE)
// ============================================================================

export interface JewelbackRigHandles {
  kind: 'jewelback';
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  shadowDisc: THREE.Mesh;
  headPivot: THREE.Group;
  leftAntenna: THREE.Group;
  rightAntenna: THREE.Group;
  leftElytron: THREE.Group;
  rightElytron: THREE.Group;
  /** True 6-leg hexapod rig (left 1..3, right 1..3) */
  legs: {
    l1: THREE.Group;
    l2: THREE.Group;
    l3: THREE.Group;
    r1: THREE.Group;
    r2: THREE.Group;
    r3: THREE.Group;
  };
  baseBodyY: number;
}

export function buildArticulatedJewelback(
  wildling: WildlingIndividual,
  _matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): JewelbackRigHandles {
  const g = wildling.genome;
  const stageScale = wildling.lifeStage === 'juvenile' ? 0.74 : wildling.lifeStage === 'elder' ? 1.04 : 1.0;
  const sc = g.bodyScale * stageScale * 0.96;
  const irid = g.iridescence ?? 0.85;
  const antLen = g.antennaLength ?? 1.0;

  const group = new THREE.Group();
  group.name = `wildling-${wildling.id}`;

  const elytraMat = new THREE.MeshStandardMaterial({
    color: g.primaryColorHex,
    roughness: Math.max(0.14, 0.34 - irid * 0.16),
    metalness: 0.62 + irid * 0.24,
    emissive: g.accentColorHex,
    emissiveIntensity: 0.1,
  });
  const pronotumMat = new THREE.MeshStandardMaterial({
    color: g.secondaryColorHex,
    roughness: 0.24,
    metalness: 0.54,
  });
  const chitinDarkMat = new THREE.MeshStandardMaterial({
    color: '#171d29',
    roughness: 0.38,
    metalness: 0.35,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: g.accentColorHex,
    roughness: 0.22,
    metalness: 0.6,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: g.eyeColorHex,
    roughness: 0.15,
    metalness: 0.4,
    emissive: g.eyeColorHex,
    emissiveIntensity: 0.25,
  });
  disposables.push(elytraMat, pronotumMat, chitinDarkMat, accentMat, eyeMat);

  const shadowDisc = makeGroundShadow(0.025 * sc, disposables);
  group.add(shadowDisc);

  const baseBodyY = 0.0115 * sc;
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = baseBodyY;
  group.add(bodyRoot);

  // Underside segmented abdomen + thorax hull
  const abdomenGeo = new THREE.SphereGeometry(0.0115 * sc, 9, 7);
  abdomenGeo.scale(0.92, 0.56, 1.32 * g.bodyLength);
  const abdomen = new THREE.Mesh(abdomenGeo, chitinDarkMat);
  abdomen.position.set(0, -0.0012 * sc, -0.0045 * sc);
  bodyRoot.add(abdomen);

  // Sculpted pronotum (thorax shield)
  const pronotumGeo = new THREE.SphereGeometry(0.0096 * sc, 9, 7);
  pronotumGeo.scale(1.02, 0.62, 0.85);
  const pronotum = new THREE.Mesh(pronotumGeo, pronotumMat);
  pronotum.position.set(0, 0.0022 * sc, 0.0105 * sc);
  bodyRoot.add(pronotum);

  // Split articulated iridescent elytra (left & right wing covers!)
  const elytronGeo = new THREE.SphereGeometry(0.0128 * sc, 9, 7, 0, Math.PI, 0, Math.PI * 0.55);
  elytronGeo.scale(0.86, 0.78, 1.32 * g.bodyLength);

  const leftElytron = new THREE.Group();
  leftElytron.position.set(-0.0012 * sc, 0.0042 * sc, 0.005 * sc);
  const lShell = new THREE.Mesh(elytronGeo, elytraMat);
  lShell.rotation.y = -Math.PI / 2;
  lShell.position.set(-0.001 * sc, -0.002 * sc, -0.0095 * sc);
  leftElytron.add(lShell);

  const rightElytron = new THREE.Group();
  rightElytron.position.set(0.0012 * sc, 0.0042 * sc, 0.005 * sc);
  const rShell = new THREE.Mesh(elytronGeo, elytraMat);
  rShell.rotation.y = Math.PI / 2;
  rShell.position.set(0.001 * sc, -0.002 * sc, -0.0095 * sc);
  rightElytron.add(rShell);
  bodyRoot.add(leftElytron, rightElytron);
  disposables.push(abdomenGeo, pronotumGeo, elytronGeo);

  // Head + mandibles + compound eyes + paired segmented antennae
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.0008 * sc, 0.0175 * sc);
  bodyRoot.add(headPivot);

  const headGeo = new THREE.SphereGeometry(0.0062 * sc, 8, 6);
  headGeo.scale(1.05, 0.74, 0.92);
  const head = new THREE.Mesh(headGeo, chitinDarkMat);
  head.position.z = 0.003 * sc;
  headPivot.add(head);

  // Pronounced jewel-horn / mandibles
  const mandibleGeo = new THREE.ConeGeometry(0.0016 * sc, 0.0068 * sc, 4);
  mandibleGeo.rotateX(Math.PI / 2);
  for (const side of [-1, 1]) {
    const mand = new THREE.Mesh(mandibleGeo, accentMat);
    mand.position.set(side * 0.0032 * sc, -0.0008 * sc, 0.0092 * sc);
    mand.rotation.y = side * -0.35;
    headPivot.add(mand);
  }

  const eyeGeo = new THREE.SphereGeometry(0.0021 * sc, 6, 5);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(side * 0.0055 * sc, 0.0012 * sc, 0.0048 * sc);
    headPivot.add(eye);
  }

  const antGeo = new THREE.CylinderGeometry(0.0006 * sc, 0.001 * sc, 0.014 * sc * antLen, 4);
  antGeo.rotateX(Math.PI / 2);
  const antClubGeo = new THREE.SphereGeometry(0.0015 * sc, 5, 4);

  const makeAntenna = (side: -1 | 1): THREE.Group => {
    const p = new THREE.Group();
    p.position.set(side * 0.0036 * sc, 0.002 * sc, 0.0075 * sc);
    const stalk = new THREE.Mesh(antGeo, chitinDarkMat);
    stalk.position.set(side * 0.0035 * sc, 0.0022 * sc, 0.006 * sc * antLen);
    stalk.rotation.set(-0.28, side * 0.52, 0);
    const club = new THREE.Mesh(antClubGeo, accentMat);
    club.position.set(side * 0.0072 * sc, 0.0042 * sc, 0.012 * sc * antLen);
    p.add(stalk, club);
    headPivot.add(p);
    return p;
  };
  const leftAntenna = makeAntenna(-1);
  const rightAntenna = makeAntenna(1);
  disposables.push(headGeo, mandibleGeo, eyeGeo, antGeo, antClubGeo);

  // Six articulated insectoid legs (femur + tibia segments)
  const femurLen = 0.0105 * sc * g.legLength;
  const tibiaLen = 0.0115 * sc * g.legLength;
  const femurGeo = new THREE.CylinderGeometry(0.0014 * sc, 0.0016 * sc, femurLen, 4);
  const tibiaGeo = new THREE.CylinderGeometry(0.001 * sc, 0.0008 * sc, tibiaLen, 4);
  disposables.push(femurGeo, tibiaGeo);

  const makeInsectLeg = (side: -1 | 1, zPos: number, yawBias: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.0082 * sc, -0.0022 * sc, zPos);
    pivot.rotation.y = yawBias;
    const femur = new THREE.Mesh(femurGeo, chitinDarkMat);
    femur.rotation.z = side * 1.15;
    femur.position.set(side * femurLen * 0.45, 0.0012 * sc, 0);
    const tibia = new THREE.Mesh(tibiaGeo, accentMat);
    tibia.rotation.z = side * -0.22;
    tibia.position.set(side * femurLen * 0.94, -tibiaLen * 0.36, 0);
    pivot.add(femur, tibia);
    bodyRoot.add(pivot);
    return pivot;
  };

  const l1 = makeInsectLeg(-1, 0.0095 * sc, 0.42);
  const l2 = makeInsectLeg(-1, 0.0005 * sc, 0.0);
  const l3 = makeInsectLeg(-1, -0.0085 * sc, -0.45);
  const r1 = makeInsectLeg(1, 0.0095 * sc, -0.42);
  const r2 = makeInsectLeg(1, 0.0005 * sc, 0.0);
  const r3 = makeInsectLeg(1, -0.0085 * sc, 0.45);

  const hitTarget = makeHitTarget(wildling, 0.044 * sc, 0.016 * sc, disposables);
  group.add(hitTarget);

  return {
    kind: 'jewelback',
    group,
    hitTarget,
    bodyRoot,
    shadowDisc,
    headPivot,
    leftAntenna,
    rightAntenna,
    leftElytron,
    rightElytron,
    legs: { l1, l2, l3, r1, r2, r3 },
    baseBodyY,
  };
}

export function animateJewelback(
  rig: JewelbackRigHandles,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  detailLod: boolean,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const dt = motion?.dt ?? 1 / 60;
  const speedNorm = motion?.speedNorm ?? 0.3;
  const turnRate = motion?.turnRate ?? 0;
  const act = wildling.activity;

  const isResting = act === 'resting' || act === 'sheltering';
  const isDefending = act === 'defending' || act === 'evading';
  const isClimbing = act === 'climbing';
  const moving = !isResting && speedNorm > 0.05;

  // Alternating tripod hexapod gait: Tripod A = (L1, R2, L3), Tripod B = (R1, L2, R3)
  const p = elapsedSeconds * (7.5 + speedNorm * 6.5) + indexOffset * 2.1;
  const amp = moving ? Math.min(1, 0.32 + speedNorm * 0.72) : 0;
  const tripA = Math.sin(p) * amp * 0.44;
  const tripB = -tripA;

  const targetY = isDefending
    ? rig.baseBodyY * 0.58
    : isResting
      ? rig.baseBodyY * 0.68
      : rig.baseBodyY + Math.abs(Math.sin(p)) * 0.0012 * amp;
  const targetPitch = isClimbing ? -0.28 : act === 'foraging' || act === 'scavenging' ? 0.14 : 0;

  const rate = moving ? 15 : 8;
  rig.bodyRoot.position.y = blendPose(rig.bodyRoot.position.y, targetY, rate, dt);
  rig.bodyRoot.rotation.x = blendPose(rig.bodyRoot.rotation.x, targetPitch, rate, dt);
  rig.bodyRoot.rotation.z = blendPose(rig.bodyRoot.rotation.z, -turnRate * 0.12 * amp, 9, dt);

  // Six articulated legs driven by alternating tripod phase
  rig.legs.l1.rotation.y = blendPose(rig.legs.l1.rotation.y, 0.42 + tripA, rate, dt);
  rig.legs.r2.rotation.y = blendPose(rig.legs.r2.rotation.y, 0.0 + tripA, rate, dt);
  rig.legs.l3.rotation.y = blendPose(rig.legs.l3.rotation.y, -0.45 + tripA, rate, dt);

  rig.legs.r1.rotation.y = blendPose(rig.legs.r1.rotation.y, -0.42 + tripB, rate, dt);
  rig.legs.l2.rotation.y = blendPose(rig.legs.l2.rotation.y, 0.0 + tripB, rate, dt);
  rig.legs.r3.rotation.y = blendPose(rig.legs.r3.rotation.y, 0.45 + tripB, rate, dt);

  // Subtle defensive elytra flare when threatened or pollinating
  const flare = isDefending ? 0.22 : act === 'pollinating' ? 0.12 : 0;
  rig.leftElytron.rotation.y = blendPose(rig.leftElytron.rotation.y, -flare, 8, dt);
  rig.rightElytron.rotation.y = blendPose(rig.rightElytron.rotation.y, flare, 8, dt);
  rig.leftElytron.rotation.x = blendPose(rig.leftElytron.rotation.x, flare * 0.5, 8, dt);
  rig.rightElytron.rotation.x = blendPose(rig.rightElytron.rotation.x, flare * 0.5, 8, dt);

  if (detailLod) {
    const antTwitch = Math.sin(elapsedSeconds * 5.2 + indexOffset) * 0.22;
    rig.leftAntenna.rotation.x = antTwitch;
    rig.rightAntenna.rotation.x = -antTwitch * 0.8;
    rig.headPivot.rotation.x = act === 'scavenging' || act === 'foraging' ? 0.2 : 0;
  }
}

// ============================================================================
// SPECIES 8: GLIMMERDART (INSECTOID — FOUR-WINGED DRAGONFLY AERIAL HUNTER)
// ============================================================================

export interface GlimmerdartRigHandles {
  kind: 'glimmerdart';
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  shadowDisc: THREE.Mesh;
  headPivot: THREE.Group;
  abdomenPivot: THREE.Group;
  foreLeftWing: THREE.Group;
  foreRightWing: THREE.Group;
  hindLeftWing: THREE.Group;
  hindRightWing: THREE.Group;
  legCluster: THREE.Group;
  baseBodyY: number;
}

export function buildArticulatedGlimmerdart(
  wildling: WildlingIndividual,
  _matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): GlimmerdartRigHandles {
  const g = wildling.genome;
  const stageScale = wildling.lifeStage === 'juvenile' ? 0.78 : 1.0;
  const sc = g.bodyScale * stageScale * 1.0;
  const wingSpan = g.wingspan;
  const irid = g.iridescence ?? 0.9;

  const group = new THREE.Group();
  group.name = `wildling-${wildling.id}`;

  const thoraxMat = new THREE.MeshStandardMaterial({
    color: g.primaryColorHex,
    roughness: 0.2,
    metalness: 0.68,
    emissive: g.accentColorHex,
    emissiveIntensity: 0.14,
  });
  const abdomenMat = new THREE.MeshStandardMaterial({
    color: g.secondaryColorHex,
    roughness: 0.26,
    metalness: 0.55,
  });
  const bandMat = new THREE.MeshStandardMaterial({
    color: g.accentColorHex,
    roughness: 0.2,
    metalness: 0.45,
    emissive: g.accentColorHex,
    emissiveIntensity: 0.35 + g.bioluminescence * 0.35,
  });
  const eyeMat = new THREE.MeshStandardMaterial({
    color: g.eyeColorHex,
    roughness: 0.12,
    metalness: 0.5,
    emissive: g.eyeColorHex,
    emissiveIntensity: 0.3,
  });
  const wingMat = new THREE.MeshStandardMaterial({
    color: g.accentColorHex,
    roughness: 0.12,
    metalness: 0.25 + irid * 0.25,
    transparent: true,
    opacity: 0.46,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const legMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    roughness: 0.45,
    metalness: 0.2,
  });
  disposables.push(thoraxMat, abdomenMat, bandMat, eyeMat, wingMat, legMat);

  const shadowDisc = makeGroundShadow(0.018 * sc, disposables);
  group.add(shadowDisc);

  const baseBodyY = 0.014 * sc;
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = baseBodyY;
  group.add(bodyRoot);

  // Robust angled flight thorax
  const thoraxGeo = new THREE.CapsuleGeometry(0.0052 * sc, 0.009 * sc, 5, 8);
  thoraxGeo.rotateX(Math.PI / 2 - 0.22);
  const thorax = new THREE.Mesh(thoraxGeo, thoraxMat);
  bodyRoot.add(thorax);

  // Broad compound-eyed dragonfly head
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.0018 * sc, 0.01 * sc);
  bodyRoot.add(headPivot);

  const headCoreGeo = new THREE.SphereGeometry(0.0044 * sc, 7, 6);
  const headCore = new THREE.Mesh(headCoreGeo, thoraxMat);
  headPivot.add(headCore);

  const compoundEyeGeo = new THREE.SphereGeometry(0.0036 * sc, 7, 6);
  for (const side of [-1, 1]) {
    const cEye = new THREE.Mesh(compoundEyeGeo, eyeMat);
    cEye.position.set(side * 0.0036 * sc, 0.0005 * sc, 0.0016 * sc);
    headPivot.add(cEye);
  }
  disposables.push(thoraxGeo, headCoreGeo, compoundEyeGeo);

  // Long slender segmented iridescent abdomen with glowing rings
  const abdomenPivot = new THREE.Group();
  abdomenPivot.position.set(0, -0.0005 * sc, -0.007 * sc);
  bodyRoot.add(abdomenPivot);

  const segGeo = new THREE.CylinderGeometry(0.0021 * sc, 0.0024 * sc, 0.0075 * sc * g.bodyLength, 6);
  segGeo.rotateX(Math.PI / 2);
  const ringGeo = new THREE.TorusGeometry(0.0022 * sc, 0.0006 * sc, 4, 8);
  for (let i = 0; i < 5; i++) {
    const z = -(0.004 + i * 0.0072) * sc * g.bodyLength;
    const taper = 1 - i * 0.1;
    const seg = new THREE.Mesh(segGeo, i % 2 === 0 ? abdomenMat : thoraxMat);
    seg.position.set(0, -i * 0.0004 * sc, z);
    seg.scale.set(taper, taper, 1);
    abdomenPivot.add(seg);

    const ring = new THREE.Mesh(ringGeo, bandMat);
    ring.position.set(0, -i * 0.0004 * sc, z - 0.0032 * sc * g.bodyLength);
    ring.scale.setScalar(taper);
    abdomenPivot.add(ring);
  }
  disposables.push(segGeo, ringGeo);

  // 4 distinct transparent iridescent veined wings (fore pair + hind pair)
  const makeWing = (side: -1 | 1, zPos: number, lengthFactor: number): THREE.Group => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.0042 * sc, 0.0035 * sc, zPos);

    const wLen = 0.032 * sc * wingSpan * lengthFactor;
    const wWidth = 0.0085 * sc * g.wingArea;
    const bladeGeo = new THREE.PlaneGeometry(wLen, wWidth, 2, 1);
    bladeGeo.rotateX(-Math.PI / 2);
    const blade = new THREE.Mesh(bladeGeo, wingMat);
    blade.position.set(side * wLen * 0.5, 0, -0.0005 * sc);

    // Leading-edge wing vein spar
    const veinGeo = new THREE.CylinderGeometry(0.00045 * sc, 0.0007 * sc, wLen * 0.96, 4);
    veinGeo.rotateZ(Math.PI / 2);
    const vein = new THREE.Mesh(veinGeo, thoraxMat);
    vein.position.set(side * wLen * 0.48, 0.0003 * sc, wWidth * 0.42);

    pivot.add(blade, vein);
    disposables.push(bladeGeo, veinGeo);
    bodyRoot.add(pivot);
    return pivot;
  };

  const foreLeftWing = makeWing(-1, 0.0032 * sc, 1.04);
  const foreRightWing = makeWing(1, 0.0032 * sc, 1.04);
  const hindLeftWing = makeWing(-1, -0.0032 * sc, 0.94);
  const hindRightWing = makeWing(1, -0.0032 * sc, 0.94);

  // Six delicate perching legs beneath thorax
  const legCluster = new THREE.Group();
  legCluster.position.set(0, -0.0042 * sc, 0.002 * sc);
  const dLegGeo = new THREE.CylinderGeometry(0.0006 * sc, 0.00045 * sc, 0.011 * sc, 4);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(dLegGeo, legMat);
      leg.position.set(side * 0.0032 * sc, -0.0045 * sc, (0.0035 - i * 0.0035) * sc);
      leg.rotation.z = side * -0.26;
      leg.rotation.x = 0.25;
      legCluster.add(leg);
    }
  }
  bodyRoot.add(legCluster);
  disposables.push(dLegGeo);

  const hitTarget = makeHitTarget(wildling, 0.048 * sc, 0.02 * sc, disposables);
  group.add(hitTarget);

  return {
    kind: 'glimmerdart',
    group,
    hitTarget,
    bodyRoot,
    shadowDisc,
    headPivot,
    abdomenPivot,
    foreLeftWing,
    foreRightWing,
    hindLeftWing,
    hindRightWing,
    legCluster,
    baseBodyY,
  };
}

export function animateGlimmerdart(
  rig: GlimmerdartRigHandles,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  _detailLod: boolean,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const dt = motion?.dt ?? 1 / 60;
  const speedNorm = motion?.speedNorm ?? 0.4;
  const turnRate = motion?.turnRate ?? 0;
  const act = wildling.activity;
  const inAir =
    wildling.locomotion.medium === 'air' ||
    act === 'hovering' ||
    act === 'gliding' ||
    act === 'hunting' ||
    act === 'pollinating';

  let targetY = rig.baseBodyY;
  let targetPitch = 0;
  let targetRoll = 0;
  let foreFlap = 0;
  let hindFlap = 0;
  let wingSweepBack = 0;
  let legTuck = 0;
  let abdomenPitch = 0;

  if (inAir) {
    // Authentic dragonfly dual-pair out-of-phase high-frequency wingbeat + agile hover bobbing
    const beatSpeed = act === 'hovering' || act === 'pollinating' ? 32 : 26 + speedNorm * 8;
    const p = elapsedSeconds * beatSpeed + indexOffset * 2.7;
    const isGliding = wildling.locomotion.isGliding && act === 'gliding';
    foreFlap = isGliding ? 0.14 : Math.sin(p) * 0.56;
    hindFlap = isGliding ? 0.08 : Math.sin(p + Math.PI * 0.65) * 0.54;
    targetY = rig.baseBodyY + Math.sin(elapsedSeconds * 4.2 + indexOffset) * 0.0038;
    targetPitch = act === 'hovering' || act === 'pollinating' ? -0.14 : 0.08 * speedNorm;
    targetRoll = THREE.MathUtils.clamp(-turnRate * 0.48, -0.58, 0.58);
    legTuck = 0.55;
    abdomenPitch = Math.sin(elapsedSeconds * 3.1 + indexOffset) * 0.08;
    rig.shadowDisc.visible = false;
  } else {
    // Perched/resting cleanly on rocks or blossoms with swept-back wings and extended gripping legs
    targetY = rig.baseBodyY * 0.62;
    targetPitch = -0.12;
    foreFlap = 0.16 + Math.sin(elapsedSeconds * 1.4 + indexOffset) * 0.03;
    hindFlap = 0.08;
    wingSweepBack = 0.24;
    legTuck = 0;
    abdomenPitch = -0.1 + Math.sin(elapsedSeconds * 1.8 + indexOffset) * 0.04;
    rig.shadowDisc.visible = true;
  }

  rig.bodyRoot.position.y = blendPose(rig.bodyRoot.position.y, targetY, 12, dt);
  rig.bodyRoot.rotation.x = blendPose(rig.bodyRoot.rotation.x, targetPitch, 10, dt);
  rig.bodyRoot.rotation.z = blendPose(rig.bodyRoot.rotation.z, targetRoll, 11, dt);

  rig.foreLeftWing.rotation.z = -foreFlap;
  rig.foreRightWing.rotation.z = foreFlap;
  rig.hindLeftWing.rotation.z = -hindFlap;
  rig.hindRightWing.rotation.z = hindFlap;

  rig.foreLeftWing.rotation.y = blendPose(rig.foreLeftWing.rotation.y, wingSweepBack, 8, dt);
  rig.foreRightWing.rotation.y = blendPose(rig.foreRightWing.rotation.y, -wingSweepBack, 8, dt);
  rig.hindLeftWing.rotation.y = blendPose(rig.hindLeftWing.rotation.y, wingSweepBack * 1.15, 8, dt);
  rig.hindRightWing.rotation.y = blendPose(rig.hindRightWing.rotation.y, -wingSweepBack * 1.15, 8, dt);

  rig.legCluster.rotation.x = blendPose(rig.legCluster.rotation.x, legTuck, 9, dt);
  rig.abdomenPivot.rotation.x = blendPose(rig.abdomenPivot.rotation.x, abdomenPitch, 8, dt);
  rig.headPivot.rotation.y = Math.sin(elapsedSeconds * 2.2 + indexOffset) * 0.24;
}
