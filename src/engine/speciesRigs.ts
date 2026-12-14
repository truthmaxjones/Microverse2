import * as THREE from 'three';
import type { WildlingIdleBehavior, WildlingIndividual } from '../types/livingUniverse';
import type { MicroverseMaterialLibrary } from './materialLibrary';

export interface WildlingAnimationMotion {
  /** Normalized horizontal travel speed (0 = stationary, 1 = brisk travel / sprint). */
  speedNorm: number;
  /** Signed turning rate (-1 = sharp right, +1 = sharp left) for banking and spine bend. */
  turnRate: number;
  /** Current natural idle micro-behavior when paused or foraging slowly. */
  idleBehavior: WildlingIdleBehavior;
  /** Elapsed frame delta seconds for smooth exponential pose blending. */
  dt: number;
  /** Whether close-range secondary detail joints should animate. */
  detailLod: boolean;
}

function blendPose(current: number, target: number, lambda: number, dt: number): number {
  const alpha = 1 - Math.exp(-lambda * Math.max(0.004, Math.min(dt, 0.12)));
  return current + (target - current) * alpha;
}

export interface PrismwingRigHandles {
  kind: 'prismwing';
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  shadowDisc: THREE.Mesh;
  ring: THREE.Mesh;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  crestPivot: THREE.Group;
  tailPivot: THREE.Group;
  leftWingShoulder: THREE.Group;
  leftWingOuter: THREE.Group;
  rightWingShoulder: THREE.Group;
  rightWingOuter: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  baseBodyY: number;
}

export interface OpalfinRigHandles {
  kind: 'opalfin';
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  midTailPivot: THREE.Group;
  caudalPivot: THREE.Group;
  dorsalFin: THREE.Object3D;
  leftPectoral: THREE.Group;
  rightPectoral: THREE.Group;
  baseBodyY: number;
}

export interface DewhopperRigHandles {
  kind: 'dewhopper';
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  shadowDisc: THREE.Mesh;
  throatSac: THREE.Mesh;
  headPivot: THREE.Group;
  leftHindUpper: THREE.Group;
  leftHindLower: THREE.Group;
  rightHindUpper: THREE.Group;
  rightHindLower: THREE.Group;
  leftFrontLeg: THREE.Group;
  rightFrontLeg: THREE.Group;
  baseBodyY: number;
}

// ============================================================================
// 1. AVIAN — PRISMWING (Canopy Glider)
// Layered iridescent opal/emerald feathers, articulated 2-segment wings,
// radiant crest, curved beak, fanned tail, and retractable gripping talons.
// ============================================================================

export function buildArticulatedPrismwing(
  wildling: WildlingIndividual,
  matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): PrismwingRigHandles {
  const g = wildling.genome;
  const ageScale = wildling.lifeStage === 'juvenile' ? 0.74 : 1.0;
  const unit = 0.044 * g.bodyScale * ageScale;

  const group = new THREE.Group();
  group.name = `wildling-${wildling.id}`;

  const primaryMat = matLib.createCreatureCoveringMaterial(g, 'primary');
  const secondaryMat = matLib.createCreatureCoveringMaterial(g, 'secondary');
  const accentMat = matLib.createCreatureCoveringMaterial(g, 'accent');

  const featherSheenMat = new THREE.MeshStandardMaterial({
    color: g.secondaryColorHex,
    emissive: g.primaryColorHex,
    emissiveIntensity: 0.16,
    roughness: 0.32,
    metalness: 0.22,
    side: THREE.DoubleSide,
  });
  const beakMat = new THREE.MeshStandardMaterial({
    color: '#d9a441',
    roughness: 0.28,
    metalness: 0.14,
  });
  const talonMat = new THREE.MeshStandardMaterial({
    color: '#4b5563',
    roughness: 0.45,
    metalness: 0.1,
  });
  const eyeIrisMat = new THREE.MeshStandardMaterial({
    color: g.eyeColorHex,
    emissive: g.eyeColorHex,
    emissiveIntensity: 0.65,
    roughness: 0.1,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#070b14' });
  disposables.push(featherSheenMat, beakMat, talonMat, eyeIrisMat, pupilMat);

  // Ground-projected contact shadow (shifted down when flying so it rests on ground!)
  const shadowGeo = new THREE.CircleGeometry(unit * 1.35, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = matLib.createSoftContactShadowMaterial(0.45);
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.0025;
  group.add(shadowDisc);
  disposables.push(shadowGeo);

  const ringGeo = new THREE.RingGeometry(unit * 1.15, unit * 1.32, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#5eead4',
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.0035;
  group.add(ring);
  disposables.push(ringGeo, ringMat);

  const legH = 0.56 * g.legLength * unit;
  const baseBodyY = legH + unit * 0.32;
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = baseBodyY;
  group.add(bodyRoot);

  // Streamlined avian breast & aerodynamic back
  const torsoGeo = new THREE.SphereGeometry(unit * 0.46, 14, 10);
  torsoGeo.scale(0.84, 0.88, 1.55 * g.bodyLength);
  const torsoMesh = new THREE.Mesh(torsoGeo, primaryMat);
  torsoMesh.castShadow = true;
  bodyRoot.add(torsoMesh);

  const breastGeo = new THREE.SphereGeometry(unit * 0.36, 12, 9);
  breastGeo.scale(0.88, 0.8, 1.25);
  const breastMesh = new THREE.Mesh(breastGeo, accentMat);
  breastMesh.position.set(0, -unit * 0.14, unit * 0.2);
  bodyRoot.add(breastMesh);

  // Layered mantle plumage across back
  const mantleGeo = new THREE.SphereGeometry(unit * 0.4, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  mantleGeo.scale(0.95, 0.72, 1.48);
  const mantleMesh = new THREE.Mesh(mantleGeo, featherSheenMat);
  mantleMesh.position.set(0, unit * 0.18, -unit * 0.05);
  bodyRoot.add(mantleMesh);
  disposables.push(torsoGeo, breastGeo, mantleGeo);

  // Articulated Neck, Avian Head, Curved Beak & Iridescent Crest
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, unit * 0.22, unit * 0.55 * g.bodyLength);
  bodyRoot.add(neckPivot);

  const neckGeo = new THREE.CylinderGeometry(unit * 0.16, unit * 0.24, unit * 0.46, 8);
  neckGeo.rotateX(Math.PI * 0.18);
  const neckMesh = new THREE.Mesh(neckGeo, primaryMat);
  neckMesh.position.set(0, unit * 0.16, unit * 0.12);
  neckPivot.add(neckMesh);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, unit * 0.36, unit * 0.24);
  neckPivot.add(headPivot);

  const headGeo = new THREE.SphereGeometry(unit * 0.28, 12, 10);
  headGeo.scale(0.88, 0.92, 1.12);
  const headMesh = new THREE.Mesh(headGeo, primaryMat);
  headPivot.add(headMesh);

  // Sculpted upper & lower beak
  const upperBeakGeo = new THREE.ConeGeometry(unit * 0.11, unit * 0.42, 6);
  upperBeakGeo.rotateX(Math.PI * 0.54);
  const upperBeak = new THREE.Mesh(upperBeakGeo, beakMat);
  upperBeak.position.set(0, -unit * 0.02, unit * 0.38);
  const lowerBeakGeo = new THREE.ConeGeometry(unit * 0.075, unit * 0.28, 5);
  lowerBeakGeo.rotateX(Math.PI * 0.48);
  const lowerBeak = new THREE.Mesh(lowerBeakGeo, beakMat);
  lowerBeak.position.set(0, -unit * 0.09, unit * 0.3);
  headPivot.add(upperBeak, lowerBeak);

  // Radiant multi-plume crest driven by genome.crestProminence
  const crestPivot = new THREE.Group();
  crestPivot.position.set(0, unit * 0.22, -unit * 0.04);
  headPivot.add(crestPivot);
  const crestFeatherGeo = new THREE.ConeGeometry(unit * 0.055, unit * 0.52 * g.crestProminence, 5);
  crestFeatherGeo.rotateX(-Math.PI * 0.34);
  for (let i = -1; i <= 1; i++) {
    const plume = new THREE.Mesh(crestFeatherGeo, i === 0 ? accentMat : featherSheenMat);
    plume.position.set(i * unit * 0.06, unit * 0.06, -Math.abs(i) * unit * 0.04);
    plume.rotation.y = i * 0.24;
    plume.scale.setScalar(i === 0 ? 1.12 : 0.86);
    crestPivot.add(plume);
  }

  // Luminous avian eyes
  const eyeGeo = new THREE.SphereGeometry(unit * 0.085, 8, 6);
  const pupilGeo = new THREE.SphereGeometry(unit * 0.045, 6, 6);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeIrisMat);
    eye.position.set(side * unit * 0.2, unit * 0.06, unit * 0.15);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * unit * 0.23, unit * 0.06, unit * 0.2);
    headPivot.add(eye, pupil);
  }
  disposables.push(neckGeo, headGeo, upperBeakGeo, lowerBeakGeo, crestFeatherGeo, eyeGeo, pupilGeo);

  // Articulated 2-Segment Feathered Wings (inner coverts + wrist joint + layered primary flight feathers)
  const wingSpanScale = g.wingspan;
  const wingAreaScale = g.wingArea;
  const innerWingGeo = new THREE.BoxGeometry(unit * 0.95 * wingSpanScale, unit * 0.055, unit * 0.56 * wingAreaScale);
  const primaryBladeGeo = new THREE.ConeGeometry(unit * 0.12 * wingAreaScale, unit * 0.96 * wingSpanScale, 4);
  primaryBladeGeo.scale(1.0, 1.0, 0.26);

  const buildWing = (side: -1 | 1): { shoulder: THREE.Group; outer: THREE.Group } => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * unit * 0.34, unit * 0.14, unit * 0.14);

    // Inner wing covert deck
    const inner = new THREE.Mesh(innerWingGeo, primaryMat);
    inner.position.set(side * unit * 0.46 * wingSpanScale, 0, -unit * 0.08);
    inner.castShadow = true;
    shoulder.add(inner);

    // Secondary trailing feather layer
    for (let s = 0; s < 3; s++) {
      const sec = new THREE.Mesh(primaryBladeGeo, secondaryMat);
      sec.rotation.z = side * (Math.PI * 0.5 + 0.12 * s);
      sec.rotation.y = side * (-0.35 - s * 0.14);
      sec.position.set(side * unit * (0.28 + s * 0.24) * wingSpanScale, -unit * 0.02, -unit * 0.34);
      sec.scale.set(0.72, 0.62, 0.8);
      shoulder.add(sec);
    }

    // Outer wrist pivot with 4 splayed primary flight pinions
    const outer = new THREE.Group();
    outer.position.set(side * unit * 0.9 * wingSpanScale, 0, -unit * 0.02);
    for (let f = 0; f < 4; f++) {
      const feather = new THREE.Mesh(primaryBladeGeo, f % 2 === 0 ? featherSheenMat : accentMat);
      feather.rotation.z = -side * (Math.PI * 0.5);
      feather.rotation.y = side * (-0.08 - f * 0.22);
      feather.position.set(
        side * unit * (0.44 - f * 0.05) * wingSpanScale,
        0,
        -unit * (0.04 + f * 0.14) * wingAreaScale,
      );
      feather.scale.set(0.85, 1.05 - f * 0.1, 0.9);
      outer.add(feather);
    }

    shoulder.add(outer);
    bodyRoot.add(shoulder);
    return { shoulder, outer };
  };

  const leftW = buildWing(-1);
  const rightW = buildWing(1);
  disposables.push(innerWingGeo, primaryBladeGeo);

  // Fanned layered tail feathers driven by genome.tailLength
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, unit * 0.04, -unit * 0.65 * g.bodyLength);
  bodyRoot.add(tailPivot);

  const tailFeatherGeo = new THREE.ConeGeometry(unit * 0.14, unit * 1.15 * g.tailLength, 4);
  tailFeatherGeo.scale(1.0, 1.0, 0.22);
  tailFeatherGeo.rotateX(-Math.PI / 2);
  for (let i = -2; i <= 2; i++) {
    const tf = new THREE.Mesh(tailFeatherGeo, Math.abs(i) === 1 ? accentMat : featherSheenMat);
    tf.position.set(i * unit * 0.08, 0, -unit * 0.52 * g.tailLength);
    tf.rotation.y = i * 0.16;
    tf.scale.set(0.85, 1.0 - Math.abs(i) * 0.08, 1);
    tailPivot.add(tf);
  }
  disposables.push(tailFeatherGeo);

  // Articulated Avian Legs & 3-Toed Gripping Talons
  const legGeo = new THREE.CylinderGeometry(unit * 0.042, unit * 0.032, legH, 6);
  const toeGeo = new THREE.CylinderGeometry(unit * 0.018, unit * 0.012, unit * 0.22, 4);
  toeGeo.rotateX(Math.PI / 2);
  const buildAvianLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * unit * 0.18, -unit * 0.28, -unit * 0.02);
    const shin = new THREE.Mesh(legGeo, talonMat);
    shin.position.y = -legH * 0.5;
    leg.add(shin);
    for (const spread of [-0.36, 0, 0.36]) {
      const toe = new THREE.Mesh(toeGeo, talonMat);
      toe.position.set(Math.sin(spread) * unit * 0.07, -legH, Math.cos(spread) * unit * 0.08);
      toe.rotation.y = spread;
      leg.add(toe);
    }
    bodyRoot.add(leg);
    return leg;
  };
  const leftLeg = buildAvianLeg(-1);
  const rightLeg = buildAvianLeg(1);
  disposables.push(legGeo, toeGeo);

  const hitGeo = new THREE.SphereGeometry(unit * 2.7, 8, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitTarget = new THREE.Mesh(hitGeo, hitMat);
  hitTarget.position.y = baseBodyY;
  hitTarget.userData = { entityType: 'wildling', entityId: wildling.id };
  group.add(hitTarget);
  disposables.push(hitGeo, hitMat);

  return {
    kind: 'prismwing',
    group,
    hitTarget,
    bodyRoot,
    shadowDisc,
    ring,
    neckPivot,
    headPivot,
    crestPivot,
    tailPivot,
    leftWingShoulder: leftW.shoulder,
    leftWingOuter: leftW.outer,
    rightWingShoulder: rightW.shoulder,
    rightWingOuter: rightW.outer,
    leftLeg,
    rightLeg,
    baseBodyY,
  };
}

export function animatePrismwing(
  rig: PrismwingRigHandles,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  detailLod: boolean,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const dt = motion?.dt ?? 0.016;
  const speedNorm = motion?.speedNorm ?? 0.6;
  const turnRate = motion?.turnRate ?? 0;
  const idle = motion?.idleBehavior ?? wildling.navigation?.idleBehavior ?? 'none';

  const act = wildling.activity;
  const isAirborne = wildling.locomotion.medium === 'air';
  const isGliding = isAirborne && wildling.locomotion.isGliding && act !== 'evading';
  const isFlapping = isAirborne && !isGliding;
  const isForaging = act === 'foraging' || act === 'pollinating' || act === 'drinking';
  const isResting = act === 'resting' || act === 'sheltering' || act === 'perching';

  // Keep ground contact shadow anchored on the terrain beneath the soaring bird
  const alt = Math.max(0, wildling.locomotion.altitudeOffset);
  rig.shadowDisc.position.y = blendPose(rig.shadowDisc.position.y, 0.0025 - alt, 10, dt);
  const shadowScale = Math.max(0.45, 1.0 - alt * 3.2);
  rig.shadowDisc.scale.setScalar(shadowScale);
  rig.ring.position.y = blendPose(rig.ring.position.y, 0.0035 - alt, 10, dt);

  let targetBodyY = rig.baseBodyY;
  let targetBodyPitch = 0;
  let targetBodyBank = 0;
  let targetWingShX = 0.18;
  let targetWingShY = 0.85;
  let targetWingShZ = -1.08;
  let targetWingOutY = 0.45;
  let targetWingOutZ = 0.68;
  let targetLeftLeg = 0;
  let targetRightLeg = 0;
  let targetTailX = -0.14;
  let targetTailZ = 0;
  let targetNeckX = 0;

  if (isFlapping) {
    const flapSpeed = act === 'evading' ? 11.4 : 7.4 + speedNorm * 2.2;
    const flapPhase = elapsedSeconds * flapSpeed + indexOffset * 1.9;
    const flap = Math.sin(flapPhase);
    const wristLag = Math.sin(flapPhase - 0.72);

    targetBodyY = rig.baseBodyY + Math.cos(flapPhase) * 0.008;
    targetBodyPitch = -0.11 + flap * 0.055;
    targetBodyBank =
      THREE.MathUtils.clamp(-turnRate * 0.48, -0.45, 0.45) +
      Math.sin(elapsedSeconds * 1.1 + indexOffset) * 0.08;

    targetWingShX = 0.08;
    targetWingShY = 0;
    targetWingShZ = flap * 0.72 + 0.14;
    targetWingOutY = 0;
    targetWingOutZ = wristLag * 0.42;

    targetLeftLeg = -1.15;
    targetRightLeg = -1.15;
    targetTailX = 0.1 + flap * 0.08;
    targetTailZ = -targetBodyBank * 0.35;
    targetNeckX = 0.12;
  } else if (isGliding) {
    const naturalThermal = Math.sin(elapsedSeconds * 0.85 + indexOffset) * 0.14;
    const bank = THREE.MathUtils.clamp(-turnRate * 0.58 + naturalThermal, -0.52, 0.52);
    const flex = Math.sin(elapsedSeconds * 2.1 + indexOffset) * 0.07;

    targetBodyY = rig.baseBodyY + Math.sin(elapsedSeconds * 1.4 + indexOffset) * 0.006;
    targetBodyPitch = -0.04;
    targetBodyBank = bank;

    targetWingShX = 0.04;
    targetWingShY = 0;
    targetWingShZ = 0.12 + flex;
    targetWingOutY = 0;
    targetWingOutZ = 0.06 + flex * 0.6;

    targetLeftLeg = -1.2;
    targetRightLeg = -1.2;
    targetTailX = 0.04;
    targetTailZ = -bank * 0.48;
    targetNeckX = 0.08;
  } else {
    const groundMoving = !isResting && !isForaging && speedNorm > 0.12;
    const hop = groundMoving
      ? Math.max(0, Math.sin(elapsedSeconds * (5.2 + speedNorm * 2.4) + indexOffset * 2.1))
      : 0;
    const stretchLift = idle === 'stretching' ? Math.max(0, Math.sin(elapsedSeconds * 1.8 + indexOffset)) : 0;

    targetBodyY = rig.baseBodyY + hop * 0.011;
    targetBodyPitch = isForaging ? 0.28 : isResting ? -0.07 : 0.05;
    targetBodyBank = THREE.MathUtils.clamp(-turnRate * 0.18, -0.18, 0.18);

    // Fold wings smoothly against torso (slight feather stretch during stretching idle)
    targetWingShX = 0.18;
    targetWingShY = 0.85 - stretchLift * 0.42;
    targetWingShZ = -1.08 + stretchLift * 0.58;
    targetWingOutY = 0.45 - stretchLift * 0.25;
    targetWingOutZ = 0.68 - stretchLift * 0.35;

    targetLeftLeg = hop * 0.36;
    targetRightLeg = -hop * 0.36;
    targetTailX = -0.18 + Math.sin(elapsedSeconds * 2.0 + indexOffset) * 0.06;
    targetNeckX = isForaging
      ? 0.42 + Math.sin(elapsedSeconds * 4.2 + indexOffset) * 0.14
      : idle === 'grooming'
        ? 0.36
        : idle === 'calling'
          ? -0.22 + Math.sin(elapsedSeconds * 6.0) * 0.08
          : 0.02;
  }

  const rate = isFlapping ? 16 : 9;
  rig.bodyRoot.position.y = blendPose(rig.bodyRoot.position.y, targetBodyY, rate, dt);
  rig.bodyRoot.rotation.x = blendPose(rig.bodyRoot.rotation.x, targetBodyPitch, rate, dt);
  rig.bodyRoot.rotation.z = blendPose(rig.bodyRoot.rotation.z, targetBodyBank, 8.5, dt);

  rig.leftWingShoulder.rotation.x = blendPose(rig.leftWingShoulder.rotation.x, targetWingShX, rate, dt);
  rig.leftWingShoulder.rotation.y = blendPose(rig.leftWingShoulder.rotation.y, targetWingShY, rate, dt);
  rig.leftWingShoulder.rotation.z = blendPose(rig.leftWingShoulder.rotation.z, targetWingShZ, rate, dt);
  rig.leftWingOuter.rotation.y = blendPose(rig.leftWingOuter.rotation.y, targetWingOutY, rate, dt);
  rig.leftWingOuter.rotation.z = blendPose(rig.leftWingOuter.rotation.z, targetWingOutZ, rate, dt);

  rig.rightWingShoulder.rotation.x = blendPose(rig.rightWingShoulder.rotation.x, targetWingShX, rate, dt);
  rig.rightWingShoulder.rotation.y = blendPose(rig.rightWingShoulder.rotation.y, -targetWingShY, rate, dt);
  rig.rightWingShoulder.rotation.z = blendPose(rig.rightWingShoulder.rotation.z, -targetWingShZ, rate, dt);
  rig.rightWingOuter.rotation.y = blendPose(rig.rightWingOuter.rotation.y, -targetWingOutY, rate, dt);
  rig.rightWingOuter.rotation.z = blendPose(rig.rightWingOuter.rotation.z, -targetWingOutZ, rate, dt);

  rig.leftLeg.rotation.x = blendPose(rig.leftLeg.rotation.x, targetLeftLeg, 10, dt);
  rig.rightLeg.rotation.x = blendPose(rig.rightLeg.rotation.x, targetRightLeg, 10, dt);
  rig.tailPivot.rotation.x = blendPose(rig.tailPivot.rotation.x, targetTailX, 9, dt);
  rig.tailPivot.rotation.z = blendPose(rig.tailPivot.rotation.z, targetTailZ, 9, dt);
  rig.neckPivot.rotation.x = blendPose(rig.neckPivot.rotation.x, targetNeckX, 9, dt);

  if (detailLod) {
    const headLook =
      idle === 'grooming'
        ? 0.62 + Math.sin(elapsedSeconds * 3.8 + indexOffset) * 0.14
        : idle === 'scanning'
          ? Math.sin(elapsedSeconds * 1.4 + indexOffset) * 0.52
          : THREE.MathUtils.clamp(turnRate * 0.35, -0.35, 0.35) +
            Math.sin(elapsedSeconds * 1.8 + indexOffset * 2.3) * 0.24;
    rig.headPivot.rotation.y = blendPose(rig.headPivot.rotation.y, headLook, 8, dt);
    const crestTarget =
      act === 'courting' || act === 'socializing' || idle === 'calling'
        ? 0.3 + Math.sin(elapsedSeconds * 5.0) * 0.12
        : 0.04;
    rig.crestPivot.rotation.x = blendPose(rig.crestPivot.rotation.x, crestTarget, 9, dt);
  }
}

// ============================================================================
// 2. AQUATIC — OPALFIN (Open-Water Pelagic Swimmer)
// Streamlined iridescent scaled body, translucent dorsal/pectoral/caudal fins,
// articulated multi-segment swim tail, and bright marine eyes.
// ============================================================================

export function buildArticulatedOpalfin(
  wildling: WildlingIndividual,
  matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): OpalfinRigHandles {
  const g = wildling.genome;
  const ageScale = wildling.lifeStage === 'juvenile' ? 0.72 : 1.0;
  const unit = 0.048 * g.bodyScale * ageScale;

  const group = new THREE.Group();
  group.name = `wildling-${wildling.id}`;

  const scalePrimaryMat = matLib.createCreatureCoveringMaterial(g, 'primary');
  const scaleBellyMat = matLib.createCreatureCoveringMaterial(g, 'secondary');

  // Translucent iridescent fin membrane material
  const finMat = new THREE.MeshStandardMaterial({
    color: g.accentColorHex,
    emissive: g.secondaryColorHex,
    emissiveIntensity: 0.26 + g.bioluminescence * 0.3,
    roughness: 0.2,
    metalness: 0.12,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const eyeIrisMat = new THREE.MeshStandardMaterial({
    color: g.eyeColorHex,
    emissive: g.eyeColorHex,
    emissiveIntensity: 0.55,
    roughness: 0.1,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#050914' });
  disposables.push(finMat, eyeIrisMat, pupilMat);

  // Subtle submerged water-current shimmer ring (visible clearly through translucent ocean)
  const ringGeo = new THREE.RingGeometry(unit * 1.15, unit * 1.32, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#67e8f9',
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const currentRing = new THREE.Mesh(ringGeo, ringMat);
  currentRing.position.y = 0.001;
  group.add(currentRing);
  disposables.push(ringGeo, ringMat);

  const baseBodyY = unit * 0.38;
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = baseBodyY;
  group.add(bodyRoot);

  const slim = g.hydroSlimness;
  const bodyLen = 1.48 * g.bodyLength * slim;

  // Streamlined pelagic fuselage
  const torsoGeo = new THREE.SphereGeometry(unit * 0.44, 14, 11);
  torsoGeo.scale(0.62 / Math.sqrt(slim), 0.92, bodyLen);
  const torsoMesh = new THREE.Mesh(torsoGeo, scalePrimaryMat);
  bodyRoot.add(torsoMesh);

  // Shimmering pale belly keel
  const bellyGeo = new THREE.SphereGeometry(unit * 0.34, 10, 8);
  bellyGeo.scale(0.55, 0.52, bodyLen * 0.88);
  const bellyMesh = new THREE.Mesh(bellyGeo, scaleBellyMat);
  bellyMesh.position.set(0, -unit * 0.18, unit * 0.04);
  bodyRoot.add(bellyMesh);

  // Sculpted dorsal sail fin scaled by genome.finSpan
  const dorsalGeo = new THREE.ConeGeometry(unit * 0.24 * g.finSpan, unit * 0.95 * g.finSpan, 4);
  dorsalGeo.scale(0.18, 1.0, 1.65);
  dorsalGeo.rotateX(-0.35);
  const dorsalFin = new THREE.Mesh(dorsalGeo, finMat);
  dorsalFin.position.set(0, unit * 0.44, -unit * 0.14);
  bodyRoot.add(dorsalFin);

  // Expressive lateral marine eyes
  const eyeGeo = new THREE.SphereGeometry(unit * 0.095, 8, 6);
  const pupilGeo = new THREE.SphereGeometry(unit * 0.052, 6, 6);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeIrisMat);
    eye.position.set(side * unit * 0.22, unit * 0.08, unit * 0.44 * g.bodyLength);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * unit * 0.26, unit * 0.08, unit * 0.47 * g.bodyLength);
    bodyRoot.add(eye, pupil);
  }
  disposables.push(torsoGeo, bellyGeo, dorsalGeo, eyeGeo, pupilGeo);

  // Articulated Pectoral Glide Fins
  const pecGeo = new THREE.ConeGeometry(unit * 0.2 * g.finSpan, unit * 0.72 * g.finSpan, 4);
  pecGeo.scale(0.22, 1.0, 1.1);
  const buildPectoral = (side: -1 | 1): THREE.Group => {
    const piv = new THREE.Group();
    piv.position.set(side * unit * 0.24, -unit * 0.08, unit * 0.2);
    const fin = new THREE.Mesh(pecGeo, finMat);
    fin.rotation.z = side * Math.PI * 0.58;
    fin.rotation.y = side * -0.42;
    fin.position.set(side * unit * 0.28 * g.finSpan, -unit * 0.04, -unit * 0.12);
    piv.add(fin);
    bodyRoot.add(piv);
    return piv;
  };
  const leftPectoral = buildPectoral(-1);
  const rightPectoral = buildPectoral(1);
  disposables.push(pecGeo);

  // Articulated 2-Segment Swimming Tail (peduncle -> split lunate caudal veil fin)
  const midTailPivot = new THREE.Group();
  midTailPivot.position.set(0, 0, -unit * 0.56 * bodyLen);
  bodyRoot.add(midTailPivot);

  const peduncleGeo = new THREE.ConeGeometry(unit * 0.26, unit * 0.72, 8);
  peduncleGeo.rotateX(-Math.PI / 2);
  peduncleGeo.scale(0.65, 1.0, 1.0);
  const peduncleMesh = new THREE.Mesh(peduncleGeo, scalePrimaryMat);
  peduncleMesh.position.z = -unit * 0.3;
  midTailPivot.add(peduncleMesh);

  const caudalPivot = new THREE.Group();
  caudalPivot.position.set(0, 0, -unit * 0.62);
  midTailPivot.add(caudalPivot);

  const lobeGeo = new THREE.ConeGeometry(unit * 0.16 * g.finSpan, unit * 0.85 * g.finSpan, 4);
  lobeGeo.scale(0.18, 1.0, 1.15);
  const upperLobe = new THREE.Mesh(lobeGeo, finMat);
  upperLobe.rotation.x = -Math.PI * 0.72;
  upperLobe.position.set(0, unit * 0.24 * g.finSpan, -unit * 0.32);
  const lowerLobe = new THREE.Mesh(lobeGeo, finMat);
  lowerLobe.rotation.x = -Math.PI * 0.28;
  lowerLobe.position.set(0, -unit * 0.24 * g.finSpan, -unit * 0.32);
  caudalPivot.add(upperLobe, lowerLobe);
  disposables.push(peduncleGeo, lobeGeo);

  const hitGeo = new THREE.SphereGeometry(unit * 2.6, 8, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitTarget = new THREE.Mesh(hitGeo, hitMat);
  hitTarget.position.y = baseBodyY;
  hitTarget.userData = { entityType: 'wildling', entityId: wildling.id };
  group.add(hitTarget);
  disposables.push(hitGeo, hitMat);

  return {
    kind: 'opalfin',
    group,
    hitTarget,
    bodyRoot,
    midTailPivot,
    caudalPivot,
    dorsalFin,
    leftPectoral,
    rightPectoral,
    baseBodyY,
  };
}

export function animateOpalfin(
  rig: OpalfinRigHandles,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  detailLod: boolean,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const dt = motion?.dt ?? 0.016;
  const speedNorm = motion?.speedNorm ?? 0.6;
  const turnRate = motion?.turnRate ?? 0;

  const act = wildling.activity;
  const baseSpeed =
    act === 'evading' ? 11.4 : act === 'resting' ? 2.6 : act === 'schooling' ? 7.4 : 5.4;
  const swimFreq = baseSpeed * (0.72 + speedNorm * 0.45);
  const amp =
    (act === 'evading' ? 0.54 : act === 'resting' ? 0.13 : 0.28) * (0.65 + speedNorm * 0.5);
  const phase = elapsedSeconds * swimFreq + indexOffset * 1.6;
  const turnBend = THREE.MathUtils.clamp(turnRate * 0.42, -0.42, 0.42);

  // Sinuous S-curve swimming wave + natural body curve into turns
  const targetY = rig.baseBodyY + Math.sin(elapsedSeconds * 1.9 + indexOffset) * 0.0045;
  const targetBodyYaw = Math.sin(phase) * (amp * 0.26) + turnBend * 0.22;
  const targetBodyRoll = Math.sin(phase * 0.5) * 0.07 - turnBend * 0.45;
  const targetMidYaw = Math.sin(phase - 0.85) * amp - turnBend * 0.55;
  const targetCaudalYaw = Math.sin(phase - 1.65) * (amp * 1.28) - turnBend * 0.72;

  rig.bodyRoot.position.y = blendPose(rig.bodyRoot.position.y, targetY, 10, dt);
  rig.bodyRoot.rotation.y = blendPose(rig.bodyRoot.rotation.y, targetBodyYaw, 14, dt);
  rig.bodyRoot.rotation.z = blendPose(rig.bodyRoot.rotation.z, targetBodyRoll, 10, dt);
  rig.midTailPivot.rotation.y = blendPose(rig.midTailPivot.rotation.y, targetMidYaw, 15, dt);
  rig.caudalPivot.rotation.y = blendPose(rig.caudalPivot.rotation.y, targetCaudalYaw, 15, dt);

  if (detailLod) {
    const scull = Math.sin(elapsedSeconds * (swimFreq * 0.68) + indexOffset) * (0.22 + (1 - speedNorm) * 0.18);
    rig.leftPectoral.rotation.y = blendPose(rig.leftPectoral.rotation.y, -0.15 + scull - turnBend * 0.25, 11, dt);
    rig.rightPectoral.rotation.y = blendPose(rig.rightPectoral.rotation.y, 0.15 - scull - turnBend * 0.25, 11, dt);
    rig.dorsalFin.rotation.z = blendPose(rig.dorsalFin.rotation.z, Math.sin(phase - 0.5) * 0.12 - turnBend * 0.2, 11, dt);
  }
}

// ============================================================================
// 3. AMPHIBIOUS — DEWHOPPER (Shoreline & Wetland Leaper)
// Moist glistening skin, bioluminescent dorsal/throat spots, bulbous golden eyes,
// powerful folded leaping hind legs with webbed feet, and sturdy front limbs.
// ============================================================================

export function buildArticulatedDewhopper(
  wildling: WildlingIndividual,
  matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): DewhopperRigHandles {
  const g = wildling.genome;
  const ageScale = wildling.lifeStage === 'juvenile' ? 0.72 : 1.0;
  const unit = 0.044 * g.bodyScale * ageScale;

  const group = new THREE.Group();
  group.name = `wildling-${wildling.id}`;

  // Glistening moisture-rich amphibian skin material
  const skinMat = matLib.createCreatureCoveringMaterial(g, 'primary');
  const bellySkinMat = matLib.createCreatureCoveringMaterial(g, 'secondary');
  const bioSpotMat = new THREE.MeshStandardMaterial({
    color: g.accentColorHex,
    emissive: g.accentColorHex,
    emissiveIntensity: 0.3 + g.bioluminescence * 0.85,
    roughness: 0.22,
    metalness: 0.05,
  });
  const eyeIrisMat = new THREE.MeshStandardMaterial({
    color: g.eyeColorHex,
    emissive: g.eyeColorHex,
    emissiveIntensity: 0.55,
    roughness: 0.08,
  });
  const pupilMat = new THREE.MeshBasicMaterial({ color: '#080c14' });
  disposables.push(bioSpotMat, eyeIrisMat, pupilMat);

  const shadowGeo = new THREE.CircleGeometry(unit * 1.28, 18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = matLib.createSoftContactShadowMaterial(0.48);
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.0025;
  group.add(shadowDisc);
  disposables.push(shadowGeo);

  const ringGeo = new THREE.RingGeometry(unit * 1.15, unit * 1.3, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: '#86efac',
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.0035;
  group.add(ring);
  disposables.push(ringGeo, ringMat);

  const baseBodyY = unit * 0.52;
  const bodyRoot = new THREE.Group();
  bodyRoot.position.y = baseBodyY;
  group.add(bodyRoot);

  // Sleek arched amphibian torso
  const torsoGeo = new THREE.SphereGeometry(unit * 0.5, 14, 11);
  torsoGeo.scale(1.06, 0.74, 1.32 * g.bodyLength);
  const torsoMesh = new THREE.Mesh(torsoGeo, skinMat);
  torsoMesh.rotation.x = -0.18;
  torsoMesh.castShadow = true;
  bodyRoot.add(torsoMesh);

  // Bioluminescent dorsal & lateral markings
  const spotGeo = new THREE.SphereGeometry(unit * 0.09, 7, 6);
  spotGeo.scale(1.1, 0.45, 1.4);
  const spotOffsets: Array<[number, number, number]> = [
    [0, unit * 0.34, 0.08 * unit],
    [-unit * 0.24, unit * 0.28, -unit * 0.16],
    [unit * 0.24, unit * 0.28, -unit * 0.16],
    [0, unit * 0.26, -unit * 0.42],
  ];
  for (const [sx, sy, sz] of spotOffsets) {
    const spot = new THREE.Mesh(spotGeo, bioSpotMat);
    spot.position.set(sx, sy, sz);
    bodyRoot.add(spot);
  }

  // Head & expressive pulsing throat sac + prominent bulbous amber eyes
  const headPivot = new THREE.Group();
  headPivot.position.set(0, unit * 0.14, unit * 0.56 * g.bodyLength);
  bodyRoot.add(headPivot);

  const headGeo = new THREE.SphereGeometry(unit * 0.38, 12, 10);
  headGeo.scale(1.18, 0.72, 1.05);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headPivot.add(headMesh);

  const throatGeo = new THREE.SphereGeometry(unit * 0.26, 10, 8);
  throatGeo.scale(1.08, 0.74, 0.96);
  const throatSac = new THREE.Mesh(throatGeo, g.bioluminescence > 0.5 ? bioSpotMat : bellySkinMat);
  throatSac.position.set(0, -unit * 0.16, unit * 0.12);
  headPivot.add(throatSac);

  const eyeDomeGeo = new THREE.SphereGeometry(unit * 0.15, 10, 8);
  const irisGeo = new THREE.SphereGeometry(unit * 0.11, 8, 6);
  const pupilGeo = new THREE.SphereGeometry(unit * 0.055, 6, 6);
  for (const side of [-1, 1]) {
    const dome = new THREE.Mesh(eyeDomeGeo, skinMat);
    dome.position.set(side * unit * 0.26, unit * 0.22, unit * 0.12);
    const iris = new THREE.Mesh(irisGeo, eyeIrisMat);
    iris.position.set(side * unit * 0.29, unit * 0.24, unit * 0.2);
    const pupil = new THREE.Mesh(pupilGeo, pupilMat);
    pupil.position.set(side * unit * 0.31, unit * 0.24, unit * 0.27);
    headPivot.add(dome, iris, pupil);
  }
  disposables.push(torsoGeo, spotGeo, headGeo, throatGeo, eyeDomeGeo, irisGeo, pupilGeo);

  // Powerful folded 2-segment leaping hind legs scaled by genome.hindLegPower + webbed feet
  const thighLen = 0.58 * g.hindLegPower * unit;
  const shinLen = 0.56 * g.hindLegPower * unit;
  const thighGeo = new THREE.CapsuleGeometry(unit * 0.16, thighLen * 0.65, 5, 8);
  const shinGeo = new THREE.CapsuleGeometry(unit * 0.11, shinLen * 0.68, 5, 8);
  const webFootGeo = new THREE.ConeGeometry(unit * 0.22, unit * 0.38, 4);
  webFootGeo.scale(1.15, 1.0, 0.22);
  webFootGeo.rotateX(Math.PI / 2);

  const buildHindLeg = (side: -1 | 1): { upper: THREE.Group; lower: THREE.Group } => {
    const upper = new THREE.Group();
    upper.position.set(side * unit * 0.42, -unit * 0.08, -unit * 0.36);
    const thigh = new THREE.Mesh(thighGeo, skinMat);
    thigh.rotation.x = -0.78;
    thigh.rotation.z = side * -0.22;
    thigh.position.set(side * unit * 0.08, -thighLen * 0.28, thighLen * 0.32);
    upper.add(thigh);

    const lower = new THREE.Group();
    lower.position.set(side * unit * 0.14, -thighLen * 0.54, thighLen * 0.52);
    const shin = new THREE.Mesh(shinGeo, bellySkinMat);
    shin.rotation.x = 0.92;
    shin.position.set(0, -shinLen * 0.26, -shinLen * 0.32);
    lower.add(shin);

    const foot = new THREE.Mesh(webFootGeo, bellySkinMat);
    foot.position.set(0, -shinLen * 0.42, -shinLen * 0.44);
    lower.add(foot);

    upper.add(lower);
    bodyRoot.add(upper);
    return { upper, lower };
  };
  const lh = buildHindLeg(-1);
  const rh = buildHindLeg(1);

  // Sturdy front supporting limbs
  const frontLegGeo = new THREE.CapsuleGeometry(unit * 0.095, unit * 0.36, 4, 7);
  const buildFrontLeg = (side: -1 | 1): THREE.Group => {
    const fl = new THREE.Group();
    fl.position.set(side * unit * 0.36, -unit * 0.12, unit * 0.34);
    const arm = new THREE.Mesh(frontLegGeo, bellySkinMat);
    arm.position.y = -unit * 0.2;
    fl.add(arm);
    bodyRoot.add(fl);
    return fl;
  };
  const leftFrontLeg = buildFrontLeg(-1);
  const rightFrontLeg = buildFrontLeg(1);
  disposables.push(thighGeo, shinGeo, webFootGeo, frontLegGeo);

  const hitGeo = new THREE.SphereGeometry(unit * 2.5, 8, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitTarget = new THREE.Mesh(hitGeo, hitMat);
  hitTarget.position.y = baseBodyY;
  hitTarget.userData = { entityType: 'wildling', entityId: wildling.id };
  group.add(hitTarget);
  disposables.push(hitGeo, hitMat);

  return {
    kind: 'dewhopper',
    group,
    hitTarget,
    bodyRoot,
    shadowDisc,
    throatSac,
    headPivot,
    leftHindUpper: lh.upper,
    leftHindLower: lh.lower,
    rightHindUpper: rh.upper,
    rightHindLower: rh.lower,
    leftFrontLeg,
    rightFrontLeg,
    baseBodyY,
  };
}

export function animateDewhopper(
  rig: DewhopperRigHandles,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  detailLod: boolean,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const dt = motion?.dt ?? 0.016;
  const speedNorm = motion?.speedNorm ?? 0.5;
  const turnRate = motion?.turnRate ?? 0;
  const idle = motion?.idleBehavior ?? wildling.navigation?.idleBehavior ?? 'none';

  const act = wildling.activity;
  const isSwimming = act === 'swimming' || wildling.locomotion.medium === 'water';
  const isResting = act === 'resting' || act === 'sheltering';
  const isHopping =
    !isSwimming &&
    !isResting &&
    (act === 'hopping' || act === 'evading' || act === 'exploring' || speedNorm > 0.16);

  let targetBodyY = rig.baseBodyY;
  let targetBodyPitch = -0.06;
  let targetBodyRoll = THREE.MathUtils.clamp(-turnRate * 0.22, -0.22, 0.22);
  let targetHindUpper = 0.14;
  let targetHindLower = -0.1;
  let targetFront = 0;

  if (isSwimming) {
    const kick = Math.sin(elapsedSeconds * (5.6 + speedNorm * 2.4) + indexOffset * 1.4);
    targetBodyY = rig.baseBodyY * 0.72 + Math.sin(elapsedSeconds * 2.4) * 0.004;
    targetBodyPitch = 0.06;
    targetHindUpper = -0.65 - kick * 0.55;
    targetHindLower = 0.4 + kick * 0.65;
    targetFront = 0.55 + kick * 0.25;
    rig.shadowDisc.visible = false;
  } else if (isHopping) {
    const cycleSpeed = act === 'evading' ? 4.6 : 2.2 + speedNorm * 1.4;
    const t = (elapsedSeconds * cycleSpeed + indexOffset * 0.73) % 1;
    const inAir = t < 0.52;
    const arc = inAir ? Math.sin((t / 0.52) * Math.PI) : 0;
    const hopHeight =
      (act === 'evading' ? 0.044 : 0.02 + speedNorm * 0.014) * wildling.genome.hindLegPower;

    targetBodyY = rig.baseBodyY + arc * hopHeight;
    targetBodyPitch = inAir ? -0.28 + (t / 0.52) * 0.48 : 0.08;
    targetHindUpper = -arc * 0.95;
    targetHindLower = arc * 0.85;
    targetFront = -arc * 0.5;
    rig.shadowDisc.visible = true;
    rig.shadowDisc.scale.setScalar(Math.max(0.55, 1.0 - arc * 0.4));
  } else {
    const breath = Math.sin(elapsedSeconds * 2.8 + indexOffset) * 0.002;
    targetBodyY = rig.baseBodyY * (isResting ? 0.76 : 0.92) + breath;
    targetBodyPitch = isResting ? 0.04 : idle === 'calling' ? -0.16 : -0.08;
    targetBodyRoll *= 0.4;
    rig.shadowDisc.visible = true;
    rig.shadowDisc.scale.setScalar(1);
  }

  const rate = isHopping ? 18 : 10;
  rig.bodyRoot.position.y = blendPose(rig.bodyRoot.position.y, targetBodyY, rate, dt);
  rig.bodyRoot.rotation.x = blendPose(rig.bodyRoot.rotation.x, targetBodyPitch, rate, dt);
  rig.bodyRoot.rotation.z = blendPose(rig.bodyRoot.rotation.z, targetBodyRoll, 9, dt);
  rig.leftHindUpper.rotation.x = blendPose(rig.leftHindUpper.rotation.x, targetHindUpper, rate, dt);
  rig.leftHindLower.rotation.x = blendPose(rig.leftHindLower.rotation.x, targetHindLower, rate, dt);
  rig.rightHindUpper.rotation.x = blendPose(rig.rightHindUpper.rotation.x, targetHindUpper, rate, dt);
  rig.rightHindLower.rotation.x = blendPose(rig.rightHindLower.rotation.x, targetHindLower, rate, dt);
  rig.leftFrontLeg.rotation.x = blendPose(rig.leftFrontLeg.rotation.x, targetFront, rate, dt);
  rig.rightFrontLeg.rotation.x = blendPose(rig.rightFrontLeg.rotation.x, targetFront, rate, dt);

  if (detailLod) {
    const callAmp =
      act === 'socializing' || act === 'courting' || idle === 'calling' ? 0.34 : 0.1;
    const sacPulse = 1.0 + Math.max(0, Math.sin(elapsedSeconds * 4.4 + indexOffset)) * callAmp;
    rig.throatSac.scale.set(sacPulse, sacPulse, sacPulse);
    const lookTarget =
      idle === 'scanning'
        ? Math.sin(elapsedSeconds * 1.4 + indexOffset) * 0.38
        : THREE.MathUtils.clamp(turnRate * 0.25, -0.25, 0.25) +
          Math.sin(elapsedSeconds * 1.7 + indexOffset) * 0.18;
    rig.headPivot.rotation.y = blendPose(rig.headPivot.rotation.y, lookTarget, 8, dt);
  }
}
