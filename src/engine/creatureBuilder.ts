import * as THREE from 'three';
import type {
  WildlingBodyFamily,
  WildlingCovering,
  WildlingIndividual,
} from '../types/livingUniverse';
import type { MicroverseMaterialLibrary } from './materialLibrary';
import {
  animateDewhopper,
  animateOpalfin,
  animatePrismwing,
  buildArticulatedDewhopper,
  buildArticulatedOpalfin,
  buildArticulatedPrismwing,
  type DewhopperRigHandles,
  type OpalfinRigHandles,
  type PrismwingRigHandles,
  type WildlingAnimationMotion,
} from './speciesRigs';
import {
  animateEmeraldRunner,
  animateGlimmerdart,
  animateJewelback,
  animateObsidianShellback,
  buildArticulatedEmeraldRunner,
  buildArticulatedGlimmerdart,
  buildArticulatedJewelback,
  buildArticulatedObsidianShellback,
  type EmeraldRunnerRigHandles,
  type GlimmerdartRigHandles,
  type JewelbackRigHandles,
  type ObsidianShellbackRigHandles,
} from './op4SpeciesRigs';
export type { WildlingAnimationMotion };

/**
 * Reusable biological anatomy blueprint describing body plan, locomotion gait,
 * appendages, and default surface covering for future Microverse Wildling families.
 */
export interface BiologicalAnatomyBlueprint {
  family: WildlingBodyFamily;
  defaultCovering: WildlingCovering;
  locomotion: 'quadruped' | 'biped_flight' | 'hexapod' | 'slither' | 'swim' | 'hop' | 'sessile_drift';
  limbPairs: number;
  hasTail: boolean;
  hasWings: boolean;
  hasFins: boolean;
  hasShell: boolean;
  hasAntennae: boolean;
  hasBioluminescence: boolean;
  implementedLiveMesh: boolean;
}

export const WILDLING_ANATOMY_BLUEPRINTS: Record<string, BiologicalAnatomyBlueprint> = {
  mammalian: {
    family: 'mammalian',
    defaultCovering: 'fur',
    locomotion: 'quadruped',
    limbPairs: 2,
    hasTail: true,
    hasWings: false,
    hasFins: false,
    hasShell: false,
    hasAntennae: false,
    hasBioluminescence: false,
    implementedLiveMesh: true,
  },
  reptilian: {
    family: 'reptilian',
    defaultCovering: 'scales',
    locomotion: 'quadruped',
    limbPairs: 2,
    hasTail: true,
    hasWings: false,
    hasFins: false,
    hasShell: true,
    hasAntennae: false,
    hasBioluminescence: false,
    implementedLiveMesh: true,
  },
  avian: {
    family: 'avian',
    defaultCovering: 'feathers',
    locomotion: 'biped_flight',
    limbPairs: 1,
    hasTail: true,
    hasWings: true,
    hasFins: false,
    hasShell: false,
    hasAntennae: false,
    hasBioluminescence: false,
    implementedLiveMesh: true,
  },
  insectoid: {
    family: 'insectoid',
    defaultCovering: 'chitin',
    locomotion: 'hexapod',
    limbPairs: 3,
    hasTail: false,
    hasWings: true,
    hasFins: false,
    hasShell: true,
    hasAntennae: true,
    hasBioluminescence: true,
    implementedLiveMesh: true,
  },
  amphibious: {
    family: 'amphibious',
    defaultCovering: 'membrane',
    locomotion: 'hop',
    limbPairs: 2,
    hasTail: true,
    hasWings: false,
    hasFins: true,
    hasShell: false,
    hasAntennae: false,
    hasBioluminescence: true,
    implementedLiveMesh: true,
  },
  aquatic: {
    family: 'aquatic',
    defaultCovering: 'scales',
    locomotion: 'swim',
    limbPairs: 0,
    hasTail: true,
    hasWings: false,
    hasFins: true,
    hasShell: false,
    hasAntennae: false,
    hasBioluminescence: true,
    implementedLiveMesh: true,
  },
  serpentine: {
    family: 'serpentine',
    defaultCovering: 'scales',
    locomotion: 'slither',
    limbPairs: 0,
    hasTail: true,
    hasWings: false,
    hasFins: false,
    hasShell: false,
    hasAntennae: false,
    hasBioluminescence: false,
    implementedLiveMesh: false,
  },
  crustacean: {
    family: 'crustacean',
    defaultCovering: 'chitin',
    locomotion: 'hexapod',
    limbPairs: 4,
    hasTail: true,
    hasWings: false,
    hasFins: false,
    hasShell: true,
    hasAntennae: true,
    hasBioluminescence: false,
    implementedLiveMesh: false,
  },
  fungal: {
    family: 'fungal',
    defaultCovering: 'membrane',
    locomotion: 'sessile_drift',
    limbPairs: 2,
    hasTail: false,
    hasWings: false,
    hasFins: false,
    hasShell: false,
    hasAntennae: true,
    hasBioluminescence: true,
    implementedLiveMesh: false,
  },
  botanical: {
    family: 'botanical',
    defaultCovering: 'bark',
    locomotion: 'quadruped',
    limbPairs: 2,
    hasTail: true,
    hasWings: false,
    hasFins: false,
    hasShell: false,
    hasAntennae: false,
    hasBioluminescence: true,
    implementedLiveMesh: false,
  },
  crystalline: {
    family: 'crystalline',
    defaultCovering: 'crystal',
    locomotion: 'quadruped',
    limbPairs: 2,
    hasTail: true,
    hasWings: false,
    hasFins: false,
    hasShell: true,
    hasAntennae: false,
    hasBioluminescence: true,
    implementedLiveMesh: false,
  },
  exotic: {
    family: 'exotic',
    defaultCovering: 'membrane',
    locomotion: 'sessile_drift',
    limbPairs: 3,
    hasTail: true,
    hasWings: true,
    hasFins: true,
    hasShell: false,
    hasAntennae: true,
    hasBioluminescence: true,
    implementedLiveMesh: false,
  },
};

export interface WildlingRigHandles {
  kind?: 'forest_stalker';
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  neckPivot: THREE.Group;
  headPivot: THREE.Group;
  leftEar: THREE.Object3D;
  rightEar: THREE.Object3D;
  tailPivot: THREE.Group;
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

export type UnifiedWildlingRig =
  | WildlingRigHandles
  | PrismwingRigHandles
  | OpalfinRigHandles
  | DewhopperRigHandles
  | EmeraldRunnerRigHandles
  | ObsidianShellbackRigHandles
  | JewelbackRigHandles
  | GlimmerdartRigHandles;

/**
 * Builds an articulated, genetically individualized 18+ part stylized-realistic Forest Stalker
 * with procedural fur coat markings, sculpted chest/haunches, expressive glossy eyes,
 * layered ears, 2-segment jointed legs with clawed paws, curved plumed tail, and contact shadow.
 */
export function buildArticulatedForestStalker(
  wildling: WildlingIndividual,
  matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): WildlingRigHandles {
  const g = wildling.genome;
  const group = new THREE.Group();
  group.name = `wildling-${wildling.id}`;

  const primaryMat = matLib.createCreatureCoveringMaterial(g, 'primary');
  const secondaryMat = matLib.createCreatureCoveringMaterial(g, 'secondary');
  const accentMat = matLib.createCreatureCoveringMaterial(g, 'accent');

  const noseMat = new THREE.MeshStandardMaterial({
    color: '#1b1718',
    roughness: 0.25,
    metalness: 0.08,
  });
  const innerEarMat = new THREE.MeshStandardMaterial({
    color: '#d9a496',
    roughness: 0.72,
    metalness: 0.0,
  });
  const clawMat = new THREE.MeshStandardMaterial({
    color: '#dfd8c8',
    roughness: 0.34,
    metalness: 0.12,
  });
  const eyeScleraMat = new THREE.MeshStandardMaterial({
    color: '#f8fafc',
    roughness: 0.12,
    metalness: 0.02,
  });
  const eyeIrisMat = new THREE.MeshStandardMaterial({
    color: g.eyeColorHex,
    emissive: g.eyeColorHex,
    emissiveIntensity: 0.55,
    roughness: 0.08,
    metalness: 0.05,
  });
  const eyePupilMat = new THREE.MeshBasicMaterial({ color: '#090d16' });
  disposables.push(noseMat, innerEarMat, clawMat, eyeScleraMat, eyeIrisMat, eyePupilMat);

  // Expressive individual genetic & life-stage proportion scaling
  const ageScale = wildling.lifeStage === 'juvenile' ? 0.72 : 1.0;
  const unit = 0.048 * g.bodyScale * ageScale;
  const upperLegH = 0.44 * g.legLength * unit;
  const lowerLegH = 0.38 * g.legLength * unit;
  const totalLegH = upperLegH + lowerLegH;
  const torsoLen = 1.52 * g.bodyLength * unit;
  const chestRad = 0.37 * g.muscleMass * unit;
  const hipRad = 0.31 * (0.85 + g.muscleMass * 0.22) * unit;
  const baseBodyY = totalLegH + chestRad * 0.54;

  // Grounded soft contact shadow disc beneath paws (prevents floating appearance)
  const shadowGeo = new THREE.CircleGeometry(unit * 1.48, 20);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = matLib.createSoftContactShadowMaterial(0.5);
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.0025;
  group.add(shadowDisc);
  disposables.push(shadowGeo);

  // Subtle habitat bond locator ring flush on terrain
  const ringGeo = new THREE.RingGeometry(unit * 1.38, unit * 1.56, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: g.hasGoldenMarkings ? '#f6d365' : '#4ade80',
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.004;
  group.add(ring);
  disposables.push(ringGeo, ringMat);

  const bodyRoot = new THREE.Group();
  bodyRoot.name = 'actor-body';
  bodyRoot.position.y = baseBodyY;
  group.add(bodyRoot);

  // 1. Sculpted multi-segment quadruped torso (muscular ribcage + tapered waist + agile haunches)
  const chestGeo = new THREE.SphereGeometry(chestRad, 14, 11);
  chestGeo.scale(0.92, 0.96, 1.24);
  const chestMesh = new THREE.Mesh(chestGeo, primaryMat);
  chestMesh.position.set(0, chestRad * 0.06, torsoLen * 0.22);
  chestMesh.castShadow = true;
  chestMesh.receiveShadow = true;
  bodyRoot.add(chestMesh);

  const waistGeo = new THREE.CapsuleGeometry(chestRad * 0.72, torsoLen * 0.48, 8, 12);
  waistGeo.rotateX(Math.PI / 2);
  const waistMesh = new THREE.Mesh(waistGeo, primaryMat);
  waistMesh.position.set(0, -chestRad * 0.04, -torsoLen * 0.06);
  waistMesh.castShadow = true;
  bodyRoot.add(waistMesh);

  const haunchGeo = new THREE.SphereGeometry(hipRad, 12, 10);
  haunchGeo.scale(0.96, 0.94, 1.16);
  const haunchMesh = new THREE.Mesh(haunchGeo, primaryMat);
  haunchMesh.position.set(0, chestRad * 0.02, -torsoLen * 0.36);
  haunchMesh.castShadow = true;
  bodyRoot.add(haunchMesh);

  // Shoulder ruff / dorsal genetic mane crest (varied per geneticSeed & golden markings)
  const ruffScale = 0.92 + ((g.geneticSeed % 7) / 20);
  const ruffGeo = new THREE.ConeGeometry(chestRad * 0.92 * ruffScale, chestRad * 1.1, 9);
  ruffGeo.rotateX(-Math.PI * 0.38);
  const ruffMesh = new THREE.Mesh(ruffGeo, g.hasGoldenMarkings ? accentMat : secondaryMat);
  ruffMesh.position.set(0, chestRad * 0.34, torsoLen * 0.34);
  bodyRoot.add(ruffMesh);

  // Underbelly soft pale fur contour
  const bellyGeo = new THREE.SphereGeometry(chestRad * 0.68, 10, 8);
  bellyGeo.scale(0.82, 0.56, 1.65);
  const bellyMesh = new THREE.Mesh(bellyGeo, accentMat);
  bellyMesh.position.set(0, -chestRad * 0.34, torsoLen * 0.08);
  bodyRoot.add(bellyMesh);

  disposables.push(chestGeo, waistGeo, haunchGeo, ruffGeo, bellyGeo);

  // 2. Articulated Neck & Expressive Sculpted Head Assembly
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, chestRad * 0.32, torsoLen * 0.46);
  bodyRoot.add(neckPivot);

  const neckGeo = new THREE.CylinderGeometry(chestRad * 0.44, chestRad * 0.62, chestRad * 0.95, 10);
  neckGeo.rotateX(Math.PI * 0.24);
  const neckMesh = new THREE.Mesh(neckGeo, primaryMat);
  neckMesh.position.set(0, chestRad * 0.22, chestRad * 0.24);
  neckPivot.add(neckMesh);
  disposables.push(neckGeo);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, chestRad * 0.56, chestRad * 0.48);
  neckPivot.add(headPivot);

  // Cranium + brow + cheek ruffs
  const headGeo = new THREE.SphereGeometry(chestRad * 0.72, 14, 11);
  headGeo.scale(0.95, 0.86, 1.14);
  const headMesh = new THREE.Mesh(headGeo, primaryMat);
  headMesh.castShadow = true;
  headPivot.add(headMesh);

  const cheekGeo = new THREE.ConeGeometry(chestRad * 0.26, chestRad * 0.58, 6);
  const leftCheek = new THREE.Mesh(cheekGeo, accentMat);
  leftCheek.position.set(-chestRad * 0.54, -chestRad * 0.14, chestRad * 0.05);
  leftCheek.rotation.set(0.2, 0, Math.PI * 0.62);
  const rightCheek = new THREE.Mesh(cheekGeo, accentMat);
  rightCheek.position.set(chestRad * 0.54, -chestRad * 0.14, chestRad * 0.05);
  rightCheek.rotation.set(0.2, 0, -Math.PI * 0.62);
  headPivot.add(leftCheek, rightCheek);

  // Tapered upper muzzle, lower jaw, and glossy dark nose pad
  const snoutGeo = new THREE.CapsuleGeometry(chestRad * 0.28, chestRad * 0.46, 6, 10);
  snoutGeo.rotateX(Math.PI / 2);
  snoutGeo.scale(1.0, 0.78, 1.0);
  const snoutMesh = new THREE.Mesh(snoutGeo, accentMat);
  snoutMesh.position.set(0, -chestRad * 0.12, chestRad * 0.68);
  headPivot.add(snoutMesh);

  const jawGeo = new THREE.CapsuleGeometry(chestRad * 0.2, chestRad * 0.34, 5, 8);
  jawGeo.rotateX(Math.PI / 2);
  const jawMesh = new THREE.Mesh(jawGeo, secondaryMat);
  jawMesh.position.set(0, -chestRad * 0.3, chestRad * 0.56);
  headPivot.add(jawMesh);

  const noseGeo = new THREE.SphereGeometry(chestRad * 0.14, 8, 6);
  noseGeo.scale(1.15, 0.85, 0.9);
  const noseMesh = new THREE.Mesh(noseGeo, noseMat);
  noseMesh.position.set(0, -chestRad * 0.06, chestRad * 0.98);
  headPivot.add(noseMesh);

  // Expressive layered eyes (sclera + luminous colored iris + pupil)
  const scleraGeo = new THREE.SphereGeometry(chestRad * 0.16, 10, 8);
  const irisGeo = new THREE.SphereGeometry(chestRad * 0.115, 8, 6);
  const pupilGeo = new THREE.SphereGeometry(chestRad * 0.065, 6, 6);
  for (const side of [-1, 1]) {
    const eyeGrp = new THREE.Group();
    eyeGrp.position.set(side * chestRad * 0.34, chestRad * 0.15, chestRad * 0.54);
    const sclera = new THREE.Mesh(scleraGeo, eyeScleraMat);
    const iris = new THREE.Mesh(irisGeo, eyeIrisMat);
    iris.position.set(side * chestRad * 0.02, 0, chestRad * 0.085);
    const pupil = new THREE.Mesh(pupilGeo, eyePupilMat);
    pupil.position.set(side * chestRad * 0.025, 0, chestRad * 0.145);
    eyeGrp.add(sclera, iris, pupil);
    headPivot.add(eyeGrp);
  }

  // Dual articulated sculpted ears with inner-ear shell + lynx tuft tips
  const outerEarGeo = new THREE.ConeGeometry(chestRad * 0.25 * g.earSize, chestRad * 0.76 * g.earSize, 7);
  const innerEarGeo = new THREE.ConeGeometry(chestRad * 0.15 * g.earSize, chestRad * 0.52 * g.earSize, 6);
  const buildEar = (side: -1 | 1): THREE.Group => {
    const earGrp = new THREE.Group();
    earGrp.position.set(side * chestRad * 0.42, chestRad * 0.52, -chestRad * 0.08);
    earGrp.rotation.set(-0.12, side * 0.18, -side * 0.24);
    const outer = new THREE.Mesh(outerEarGeo, secondaryMat);
    outer.position.y = chestRad * 0.28 * g.earSize;
    const inner = new THREE.Mesh(innerEarGeo, innerEarMat);
    inner.position.set(0, chestRad * 0.24 * g.earSize, chestRad * 0.08 * g.earSize);
    earGrp.add(outer, inner);
    return earGrp;
  };
  const leftEar = buildEar(-1);
  const rightEar = buildEar(1);
  headPivot.add(leftEar, rightEar);

  disposables.push(
    headGeo,
    cheekGeo,
    snoutGeo,
    jawGeo,
    noseGeo,
    scleraGeo,
    irisGeo,
    pupilGeo,
    outerEarGeo,
    innerEarGeo,
  );

  // 3. Curved Plumed Tail driven by genome.tailLength
  const tailPivot = new THREE.Group();
  tailPivot.name = 'actor-tail';
  tailPivot.position.set(0, chestRad * 0.22, -torsoLen * 0.56);
  bodyRoot.add(tailPivot);

  const tailLen = torsoLen * 0.78 * g.tailLength;
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, tailLen * 0.22, -tailLen * 0.34),
    new THREE.Vector3(0, tailLen * 0.56, -tailLen * 0.72),
    new THREE.Vector3(0, tailLen * 0.74, -tailLen * 1.02),
  ]);
  const tailGeo = new THREE.TubeGeometry(tailCurve, 10, chestRad * 0.17, 7, false);
  const tailMesh = new THREE.Mesh(tailGeo, secondaryMat);
  tailPivot.add(tailMesh);

  const tailTipGeo = new THREE.SphereGeometry(chestRad * 0.22, 8, 7);
  tailTipGeo.scale(0.88, 0.9, 1.55);
  const tailTip = new THREE.Mesh(tailTipGeo, accentMat);
  tailTip.position.set(0, tailLen * 0.74, -tailLen * 1.02);
  tailPivot.add(tailTip);
  disposables.push(tailGeo, tailTipGeo);

  // 4. Four Articulated 2-Segment Limbs + Sculpted Paw Pads + Claws scaled by genome.clawProminence
  const upperLegGeo = new THREE.CapsuleGeometry(chestRad * 0.22, upperLegH * 0.62, 5, 8);
  const lowerLegGeo = new THREE.CapsuleGeometry(chestRad * 0.15, lowerLegH * 0.66, 5, 8);
  const pawGeo = new THREE.SphereGeometry(chestRad * 0.2, 8, 6);
  pawGeo.scale(1.0, 0.58, 1.38);
  const clawGeo = new THREE.ConeGeometry(
    chestRad * 0.045 * g.clawProminence,
    chestRad * 0.18 * g.clawProminence,
    4,
  );
  clawGeo.rotateX(Math.PI * 0.52);
  disposables.push(upperLegGeo, lowerLegGeo, pawGeo, clawGeo);

  const buildJointedLeg = (x: number, z: number, isFront: boolean): { upper: THREE.Group; lower: THREE.Group } => {
    const upper = new THREE.Group();
    upper.position.set(x, -chestRad * 0.16, z);
    const upperMesh = new THREE.Mesh(upperLegGeo, primaryMat);
    upperMesh.position.y = -upperLegH * 0.48;
    upperMesh.rotation.x = isFront ? -0.08 : 0.16;
    upperMesh.castShadow = true;
    upper.add(upperMesh);

    const lower = new THREE.Group();
    lower.position.set(0, -upperLegH * 0.92, isFront ? -chestRad * 0.04 : -chestRad * 0.08);
    const lowerMesh = new THREE.Mesh(lowerLegGeo, secondaryMat);
    lowerMesh.position.y = -lowerLegH * 0.48;
    lowerMesh.rotation.x = isFront ? 0.1 : -0.14;
    lower.add(lowerMesh);

    const paw = new THREE.Mesh(pawGeo, accentMat);
    paw.position.set(0, -lowerLegH * 0.94, chestRad * 0.08);
    lower.add(paw);

    // Three distinct claws per paw
    for (const cOffset of [-0.09, 0, 0.09]) {
      const claw = new THREE.Mesh(clawGeo, clawMat);
      claw.position.set(cOffset * chestRad, -lowerLegH * 0.98, chestRad * 0.3);
      lower.add(claw);
    }

    upper.add(lower);
    bodyRoot.add(upper);
    return { upper, lower };
  };

  const fl = buildJointedLeg(-chestRad * 0.62, torsoLen * 0.32, true);
  const fr = buildJointedLeg(chestRad * 0.62, torsoLen * 0.32, true);
  const bl = buildJointedLeg(-hipRad * 0.68, -torsoLen * 0.36, false);
  const br = buildJointedLeg(hipRad * 0.68, -torsoLen * 0.36, false);

  // Generous invisible touch hit-sphere for mobile tapping
  const hitGeo = new THREE.SphereGeometry(unit * 2.5, 8, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitTarget = new THREE.Mesh(hitGeo, hitMat);
  hitTarget.position.y = baseBodyY;
  hitTarget.userData = { entityType: 'wildling', entityId: wildling.id };
  group.add(hitTarget);
  disposables.push(hitGeo, hitMat);

  return {
    group,
    hitTarget,
    bodyRoot,
    neckPivot,
    headPivot,
    leftEar,
    rightEar,
    tailPivot,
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

function blendJoint(current: number, target: number, lambda: number, dt: number): number {
  const alpha = 1 - Math.exp(-lambda * Math.max(0.004, Math.min(dt, 0.12)));
  return current + (target - current) * alpha;
}

/**
 * Activity- and velocity-driven natural animation for Forest Stalkers:
 * smooth pose-blended walk/trot/hunt quadruped gaits, turn leaning,
 * foraging/drinking head dip, crouched breathing rest, and distinct idle behaviors.
 */
export function animateForestStalker(
  rig: WildlingRigHandles,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const dt = motion?.dt ?? 0.016;
  const speedNorm = motion?.speedNorm ?? 0.5;
  const turnRate = motion?.turnRate ?? 0;
  const idle = motion?.idleBehavior ?? wildling.navigation?.idleBehavior ?? 'none';
  const detailLod = motion?.detailLod ?? true;

  const act = wildling.activity;
  const resting = act === 'resting' || act === 'sheltering';
  const foraging = act === 'foraging' || act === 'drinking' || act === 'investigating';
  const hunting = act === 'hunting' || act === 'evading';
  const moving = !resting && act !== 'drinking' && speedNorm > 0.07;

  const breath = Math.sin(elapsedSeconds * 2.3 + indexOffset) * 0.0022;

  let targetBodyY = rig.baseBodyY + breath;
  let targetBodyPitch = 0;
  let targetBodyRoll = THREE.MathUtils.clamp(-turnRate * 0.16, -0.18, 0.18);
  let targetNeckX = 0;
  let targetHeadY = 0;
  let targetHeadX = 0;
  let targetFlUpper = 0;
  let targetFlLower = 0;
  let targetFrUpper = 0;
  let targetFrLower = 0;
  let targetBlUpper = 0;
  let targetBlLower = 0;
  let targetBrUpper = 0;
  let targetBrLower = 0;
  let targetTailZ = 0;
  let targetTailX = 0;

  if (resting) {
    targetBodyY = rig.baseBodyY * 0.56 + breath * 0.8;
    targetBodyPitch = 0.06;
    targetBodyRoll = 0;
    targetNeckX = 0.28;
    targetHeadY = Math.sin(elapsedSeconds * 0.8 + indexOffset) * 0.22;
    targetHeadX = 0.14;
    targetFlUpper = -0.85;
    targetFlLower = 1.35;
    targetFrUpper = -0.85;
    targetFrLower = 1.35;
    targetBlUpper = 0.78;
    targetBlLower = -1.2;
    targetBrUpper = 0.78;
    targetBrLower = -1.2;
    targetTailZ = 0.45 + Math.sin(elapsedSeconds * 1.2 + indexOffset) * 0.08;
    targetTailX = -0.35;
  } else {
    // Speed-scaled cadence: unhurried walk -> rhythmic diagonal trot -> bounding chase
    const gaitRate = hunting ? 7.4 : 4.0 + speedNorm * 2.8;
    const p = elapsedSeconds * gaitRate + indexOffset * 1.7;
    const strideScale = moving ? Math.min(1, 0.25 + speedNorm * 0.85) : 0;
    const strideA = Math.sin(p) * strideScale;
    const strideB = Math.sin(p + Math.PI) * strideScale;
    const liftA = Math.max(0, Math.cos(p)) * strideScale;
    const liftB = Math.max(0, Math.cos(p + Math.PI)) * strideScale;
    const swing = hunting ? 0.56 : 0.42;

    const stretchBow = !moving && idle === 'stretching' ? 0.24 : 0;
    targetBodyY = rig.baseBodyY + Math.abs(strideA) * 0.0042 + breath - stretchBow * 0.015;
    targetBodyPitch = hunting
      ? 0.08
      : foraging
        ? 0.12
        : stretchBow > 0
          ? 0.22
          : strideA * 0.035;

    targetFlUpper = strideA * swing - stretchBow * 0.65;
    targetFlLower = -liftA * 0.52;
    targetBrUpper = strideA * swing;
    targetBrLower = liftA * 0.46;

    targetFrUpper = strideB * swing - stretchBow * 0.65;
    targetFrLower = -liftB * 0.52;
    targetBlUpper = strideB * swing;
    targetBlLower = liftB * 0.46;

    const turnHeadBias = THREE.MathUtils.clamp(turnRate * 0.34, -0.36, 0.36);

    if (foraging || (!moving && idle === 'sniffing')) {
      targetNeckX = 0.48 + Math.sin(elapsedSeconds * 3.1 + indexOffset) * 0.1;
      targetHeadY = turnHeadBias + Math.sin(elapsedSeconds * 2.4 + indexOffset) * 0.3;
      targetHeadX = 0.18;
    } else if (act === 'socializing' || (!moving && idle === 'calling')) {
      targetNeckX = idle === 'calling' ? -0.22 : -0.05;
      targetHeadY = Math.sin(elapsedSeconds * 2.6 + indexOffset) * 0.34;
      targetHeadX = idle === 'calling' ? -0.18 : Math.sin(elapsedSeconds * 3.4) * 0.1;
    } else if (!moving && idle === 'grooming') {
      targetNeckX = 0.32;
      targetHeadY = 0.58 + Math.sin(elapsedSeconds * 3.0 + indexOffset) * 0.14;
      targetHeadX = 0.2;
    } else if (!moving && idle === 'scanning') {
      targetNeckX = -0.08;
      targetHeadY = Math.sin(elapsedSeconds * 1.15 + indexOffset) * 0.48;
      targetHeadX = -0.06;
    } else {
      targetNeckX = hunting ? 0.18 : 0.02 + Math.sin(p) * 0.04 * strideScale;
      targetHeadY = turnHeadBias + Math.sin(elapsedSeconds * 1.1 + indexOffset * 2.1) * 0.16;
      targetHeadX = -0.04;
    }

    const wagSpeed = act === 'socializing' ? 6.2 : 2.8 + speedNorm * 1.2;
    const wagAmp = act === 'socializing' ? 0.42 : 0.22;
    targetTailZ = Math.sin(elapsedSeconds * wagSpeed + indexOffset) * wagAmp - turnRate * 0.24;
    targetTailX = Math.cos(elapsedSeconds * 2.2 + indexOffset) * 0.12;
  }

  const rate = moving ? 14 : 8.5;
  rig.bodyRoot.position.y = blendJoint(rig.bodyRoot.position.y, targetBodyY, rate, dt);
  rig.bodyRoot.rotation.x = blendJoint(rig.bodyRoot.rotation.x, targetBodyPitch, rate, dt);
  rig.bodyRoot.rotation.z = blendJoint(rig.bodyRoot.rotation.z, targetBodyRoll, 8, dt);

  rig.neckPivot.rotation.x = blendJoint(rig.neckPivot.rotation.x, targetNeckX, 8, dt);
  rig.headPivot.rotation.y = blendJoint(rig.headPivot.rotation.y, targetHeadY, 8, dt);
  rig.headPivot.rotation.x = blendJoint(rig.headPivot.rotation.x, targetHeadX, 8, dt);

  rig.legs.flUpper.rotation.x = blendJoint(rig.legs.flUpper.rotation.x, targetFlUpper, rate, dt);
  rig.legs.flLower.rotation.x = blendJoint(rig.legs.flLower.rotation.x, targetFlLower, rate, dt);
  rig.legs.frUpper.rotation.x = blendJoint(rig.legs.frUpper.rotation.x, targetFrUpper, rate, dt);
  rig.legs.frLower.rotation.x = blendJoint(rig.legs.frLower.rotation.x, targetFrLower, rate, dt);
  rig.legs.blUpper.rotation.x = blendJoint(rig.legs.blUpper.rotation.x, targetBlUpper, rate, dt);
  rig.legs.blLower.rotation.x = blendJoint(rig.legs.blLower.rotation.x, targetBlLower, rate, dt);
  rig.legs.brUpper.rotation.x = blendJoint(rig.legs.brUpper.rotation.x, targetBrUpper, rate, dt);
  rig.legs.brLower.rotation.x = blendJoint(rig.legs.brLower.rotation.x, targetBrLower, rate, dt);

  rig.tailPivot.rotation.z = blendJoint(rig.tailPivot.rotation.z, targetTailZ, 9, dt);
  rig.tailPivot.rotation.x = blendJoint(rig.tailPivot.rotation.x, targetTailX, 9, dt);

  if (detailLod) {
    const earTwitch =
      Math.pow(Math.max(0, Math.sin(elapsedSeconds * 1.7 + indexOffset * 3.1)), 12) * 0.28;
    rig.leftEar.rotation.z = 0.24 + earTwitch;
    rig.rightEar.rotation.z = -0.24 - earTwitch * 0.6;
  }
}

/**
 * Unified biological rig factory dispatching all 8 live species to their dedicated
 * articulated anatomy builder (Mammalian, Avian, Aquatic, Amphibious, Reptilian, Insectoid).
 */
export function buildWildlingRig(
  wildling: WildlingIndividual,
  matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): UnifiedWildlingRig {
  switch (wildling.speciesId) {
    case 'prismwing':
      return buildArticulatedPrismwing(wildling, matLib, disposables);
    case 'opalfin':
      return buildArticulatedOpalfin(wildling, matLib, disposables);
    case 'dewhopper':
      return buildArticulatedDewhopper(wildling, matLib, disposables);
    case 'emerald_runner':
      return buildArticulatedEmeraldRunner(wildling, matLib, disposables);
    case 'obsidian_shellback':
      return buildArticulatedObsidianShellback(wildling, matLib, disposables);
    case 'jewelback':
      return buildArticulatedJewelback(wildling, matLib, disposables);
    case 'glimmerdart':
      return buildArticulatedGlimmerdart(wildling, matLib, disposables);
    default:
      return buildArticulatedForestStalker(wildling, matLib, disposables);
  }
}

/**
 * Unified procedural animation driver with distance-aware detail LOD and smooth motion blending.
 */
export function animateWildlingRig(
  rig: UnifiedWildlingRig,
  wildling: WildlingIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  cameraDistance = 5.0,
  motion?: Partial<WildlingAnimationMotion>,
): void {
  const detailLod = motion?.detailLod ?? cameraDistance < 6.4;
  switch (rig.kind) {
    case 'prismwing':
      animatePrismwing(rig, wildling, elapsedSeconds, indexOffset, detailLod, motion);
      break;
    case 'opalfin':
      animateOpalfin(rig, wildling, elapsedSeconds, indexOffset, detailLod, motion);
      break;
    case 'dewhopper':
      animateDewhopper(rig, wildling, elapsedSeconds, indexOffset, detailLod, motion);
      break;
    case 'emerald_runner':
      animateEmeraldRunner(rig, wildling, elapsedSeconds, indexOffset, detailLod, motion);
      break;
    case 'obsidian_shellback':
      animateObsidianShellback(rig, wildling, elapsedSeconds, indexOffset, detailLod, motion);
      break;
    case 'jewelback':
      animateJewelback(rig, wildling, elapsedSeconds, indexOffset, detailLod, motion);
      break;
    case 'glimmerdart':
      animateGlimmerdart(rig, wildling, elapsedSeconds, indexOffset, detailLod, motion);
      break;
    default:
      animateForestStalker(rig, wildling, elapsedSeconds, indexOffset, {
        ...motion,
        detailLod,
      });
      break;
  }
}

