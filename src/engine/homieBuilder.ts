import * as THREE from 'three';
import type { HomieIndividual, LivingUniverseState } from '../types/livingUniverse';
import type { MicroverseMaterialLibrary } from './materialLibrary';
import { hashSeedString } from '../procedural/noise';
import { batchRigidHierarchy, buildSingleDrawActorLodMesh } from './meshBatching';

export interface HomieAnimBlendState {
  stridePhase: number;
  bodyY: number;
  bodyPitch: number;
  bodyRoll: number;
  headPitch: number;
  headYaw: number;
  leftArmX: number;
  leftArmZ: number;
  rightArmX: number;
  rightArmZ: number;
  leftLegX: number;
  rightLegX: number;
  blinkTimer: number;
}

export interface HomieRigHandles {
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  bodyRoot: THREE.Group;
  headGroup: THREE.Group;
  eyelidGroup: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  carryPropGroup: THREE.Group;
  lodProxy: THREE.Mesh | null;
  animState: HomieAnimBlendState;
}

export interface SettlementVisualHandles {
  group: THREE.Group;
  hitTarget: THREE.Object3D;
  armillaryRing: THREE.Object3D;
  smokePuffs: THREE.Mesh[];
  lanternGlassMat: THREE.MeshStandardMaterial;
  cisternWaterMesh: THREE.Mesh;
  milestoneRing: THREE.Mesh;
  milestoneRingMat: THREE.MeshBasicMaterial;
  hoistCraneGroup: THREE.Group;
  irrigationChannelGroup: THREE.Group;
}

// Distinct founder palettes & hairstyles so all 6 Homies read instantly at close and medium range
const FOUNDER_APPEARANCE: Record<
  string,
  { skin: string; hair: string; eye: string; hairStyle: 0 | 1 | 2 | 3 | 4 | 5; apronHex: string }
> = {
  'HOM-01': { skin: '#e6be9e', hair: '#3b281d', eye: '#3b7d64', hairStyle: 0, apronHex: '#24523b' }, // Orin: ranger hood/cap
  'HOM-02': { skin: '#d29c76', hair: '#2a1f1a', eye: '#6a462f', hairStyle: 1, apronHex: '#5c3c24' }, // Brannik: smith apron & goggles
  'HOM-03': { skin: '#ecC9ab', hair: '#6b4228', eye: '#4f7348', hairStyle: 2, apronHex: '#b7791f' }, // Talia: woven harvest sunhat
  'HOM-04': { skin: '#bf8560', hair: '#1d222b', eye: '#3b5c8a', hairStyle: 3, apronHex: '#1e4e79' }, // Sera: braided topknot & apothecary shawl
  'HOM-05': { skin: '#f0d0b8', hair: '#4a352a', eye: '#5d4a8a', hairStyle: 4, apronHex: '#43317a' }, // Kaelen: scholar circlet
  'HOM-06': { skin: '#dca885', hair: '#7c4c2f', eye: '#2c7a7b', hairStyle: 5, apronHex: '#115e59' }, // Lyra: explorer crest & scarf
};

function blendVal(current: number, target: number, lambda: number, dt: number): number {
  const alpha = 1 - Math.exp(-lambda * Math.max(0.004, Math.min(dt, 0.12)));
  return current + (target - current) * alpha;
}

/**
 * Operation 5 Visual Ascension:
 * Builds a stylized-realistic, richly readable individual Homie with:
 * - Sculpted torso, layered tunic + work apron, sash, belt, explorer pack & footwear
 * - Expressive head with ears, nose, sclera/iris/brow geometry + animated eyelid blink pivot
 * - Distinct silhouette & practical specialty gear per founder
 * - Toggleable carried resource bundle prop for hauling/water/material tasks
 * - Vertex-color pivot batching (~6 draw calls up close, 1 draw call at far LOD)
 */
export function buildIndividualHomie(
  homie: HomieIndividual,
  matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): HomieRigHandles {
  const hash = hashSeedString(`${homie.id}:${homie.name}`) >>> 0;
  const fallbackAppearance = FOUNDER_APPEARANCE[homie.id] ?? {
    skin: '#e0b494',
    hair: '#3f2e24',
    eye: '#3c5a8a',
    hairStyle: ((hash >>> 8) % 6) as 0 | 1 | 2 | 3 | 4 | 5,
    apronHex: '#334155',
  };
  const appearance = {
    ...fallbackAppearance,
    skin: homie.phenotype?.skinHex ?? fallbackAppearance.skin,
    hair: homie.phenotype?.hairHex ?? fallbackAppearance.hair,
    eye: homie.phenotype?.eyeHex ?? fallbackAppearance.eye,
    apronHex: homie.phenotype?.coldAdapted ? '#cbd5e1' : fallbackAppearance.apronHex,
  };

  const group = new THREE.Group();
  group.name = `homie-${homie.id}`;

  const heightScale = homie.phenotype?.heightScale ?? (0.96 + ((hash % 11) / 100));
  const buildScale = homie.phenotype?.buildScale ?? (0.95 + (((hash >>> 4) % 10) / 100));

  // Untextured matte/glossy StandardMaterials so batchRigidHierarchy merges each pivot into 1-2 vertex-colored draw calls!
  const tunicMat = new THREE.MeshStandardMaterial({
    color: homie.tunicColorHex,
    roughness: 0.74,
    metalness: 0.04,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: homie.phenotype?.coldAdapted ? '#bae6fd' : homie.accentColorHex,
    roughness: 0.62,
    metalness: 0.06,
  });
  const apronMat = new THREE.MeshStandardMaterial({
    color: appearance.apronHex,
    roughness: 0.78,
    metalness: 0.05,
  });
  const trouserMat = new THREE.MeshStandardMaterial({
    color: homie.phenotype?.coldAdapted ? '#1e293b' : '#2f3b4c',
    roughness: 0.82,
    metalness: 0.04,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: appearance.skin,
    roughness: 0.62,
    metalness: 0.02,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: appearance.hair,
    roughness: 0.72,
    metalness: 0.05,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: '#4e3624',
    roughness: 0.74,
    metalness: 0.08,
  });
  const scleraMat = new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.25, metalness: 0.02 });
  const irisMat = new THREE.MeshStandardMaterial({ color: appearance.eye, roughness: 0.2, metalness: 0.1 });
  const brassMat = new THREE.MeshStandardMaterial({ color: '#d4a64a', roughness: 0.3, metalness: 0.65 });
  const timberMat = new THREE.MeshStandardMaterial({ color: '#6b492e', roughness: 0.76, metalness: 0.04 });
  const stoneToolMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.42, metalness: 0.35 });
  const glassMat = matLib.materials.settlement_glass;
  const crystalMat = new THREE.MeshStandardMaterial({
    color: '#34d399',
    roughness: 0.22,
    metalness: 0.25,
    emissive: '#10b981',
    emissiveIntensity: 0.32,
  });
  const basketMat = new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.78, metalness: 0.04 });

  disposables.push(
    tunicMat,
    accentMat,
    apronMat,
    trouserMat,
    skinMat,
    hairMat,
    leatherMat,
    scleraMat,
    irisMat,
    brassMat,
    timberMat,
    stoneToolMat,
    crystalMat,
    basketMat,
  );

  const u = 0.042 * heightScale;

  // Soft radial ground shadow flush on planet surface + subtle specialty ring
  const shadowGeo = new THREE.CircleGeometry(u * 1.0, 16);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = matLib.createSoftContactShadowMaterial(0.46);
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  shadowDisc.position.y = 0.0018;
  group.add(shadowDisc);

  const ringGeo = new THREE.RingGeometry(u * 0.96, u * 1.15, 18);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({
    color: homie.accentColorHex,
    transparent: true,
    opacity: 0.46,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.003;
  group.add(ring);
  disposables.push(shadowGeo, ringGeo, ringMat);

  const bodyRoot = new THREE.Group();
  bodyRoot.name = 'actor-body';
  group.add(bodyRoot);

  // 1. Articulated Legs + Cuffed Boots + Soles
  const thighGeo = new THREE.CapsuleGeometry(u * 0.165 * buildScale, u * 0.42, 5, 8);
  const bootCuffGeo = new THREE.CylinderGeometry(u * 0.175, u * 0.165, u * 0.1, 8);
  const bootGeo = new THREE.CylinderGeometry(u * 0.155, u * 0.175, u * 0.32, 8);
  const footGeo = new THREE.SphereGeometry(u * 0.16, 7, 6);
  footGeo.scale(0.95, 0.56, 1.48);
  disposables.push(thighGeo, bootCuffGeo, bootGeo, footGeo);

  const buildLeg = (side: -1 | 1): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * u * 0.21 * buildScale, u * 0.86, 0);
    const thigh = new THREE.Mesh(thighGeo, trouserMat);
    thigh.position.y = -u * 0.24;
    thigh.castShadow = true;
    const cuff = new THREE.Mesh(bootCuffGeo, accentMat);
    cuff.position.y = -u * 0.48;
    const boot = new THREE.Mesh(bootGeo, leatherMat);
    boot.position.y = -u * 0.65;
    const foot = new THREE.Mesh(footGeo, leatherMat);
    foot.position.set(0, -u * 0.81, u * 0.09);
    legPivot.add(thigh, cuff, boot, foot);
    bodyRoot.add(legPivot);
    return legPivot;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  // 2. Sculpted Torso, Layered Tunic Coat, Practical Apron, Belt & Field Pack
  const torsoGeo = new THREE.CapsuleGeometry(u * 0.35 * buildScale, u * 0.48, 6, 10);
  torsoGeo.scale(1.08, 1.0, 0.76);
  const torso = new THREE.Mesh(torsoGeo, tunicMat);
  torso.position.y = u * 1.25;
  torso.castShadow = true;
  bodyRoot.add(torso);

  const skirtGeo = new THREE.CylinderGeometry(u * 0.34 * buildScale, u * 0.46 * buildScale, u * 0.4, 10);
  const skirt = new THREE.Mesh(skirtGeo, tunicMat);
  skirt.position.y = u * 0.91;
  bodyRoot.add(skirt);

  // Front craft/harvest apron panel
  const apronGeo = new THREE.BoxGeometry(u * 0.42 * buildScale, u * 0.58, u * 0.08);
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.position.set(0, u * 1.04, u * 0.28 * buildScale);
  bodyRoot.add(apron);

  // Belt + brass clasp + side pouch
  const beltGeo = new THREE.CylinderGeometry(u * 0.37 * buildScale, u * 0.38 * buildScale, u * 0.11, 10);
  const belt = new THREE.Mesh(beltGeo, leatherMat);
  belt.position.y = u * 1.06;
  bodyRoot.add(belt);

  const buckleGeo = new THREE.BoxGeometry(u * 0.14, u * 0.11, u * 0.07);
  const buckle = new THREE.Mesh(buckleGeo, brassMat);
  buckle.position.set(0, u * 1.06, u * 0.33 * buildScale);
  bodyRoot.add(buckle);

  const pouchGeo = new THREE.BoxGeometry(u * 0.14, u * 0.16, u * 0.12);
  const pouch = new THREE.Mesh(pouchGeo, leatherMat);
  pouch.position.set(-u * 0.36 * buildScale, u * 1.02, u * 0.08);
  bodyRoot.add(pouch);

  // Woven shoulder shawl / collar scarf
  const scarfGeo = new THREE.TorusGeometry(u * 0.34 * buildScale, u * 0.095, 7, 14);
  scarfGeo.rotateX(Math.PI / 2);
  const scarf = new THREE.Mesh(scarfGeo, accentMat);
  scarf.position.y = u * 1.62;
  bodyRoot.add(scarf);

  // Field backpack + bedroll + strap buckles
  const packGeo = new THREE.BoxGeometry(u * 0.48, u * 0.54, u * 0.25);
  const pack = new THREE.Mesh(packGeo, leatherMat);
  pack.position.set(0, u * 1.28, -u * 0.34 * buildScale);
  pack.castShadow = true;
  bodyRoot.add(pack);

  const bedrollGeo = new THREE.CylinderGeometry(u * 0.1, u * 0.1, u * 0.54, 8);
  bedrollGeo.rotateZ(Math.PI / 2);
  const bedroll = new THREE.Mesh(bedrollGeo, accentMat);
  bedroll.position.set(0, u * 1.59, -u * 0.34 * buildScale);
  bodyRoot.add(bedroll);

  disposables.push(
    torsoGeo,
    skirtGeo,
    apronGeo,
    beltGeo,
    buckleGeo,
    pouchGeo,
    scarfGeo,
    packGeo,
    bedrollGeo,
  );

  // Toggleable Carried Resource Bundle (visible during carrying/water/material tasks)
  const carryPropGroup = new THREE.Group();
  carryPropGroup.position.set(0, u * 1.15, u * 0.52 * buildScale);
  const crateGeo = new THREE.CylinderGeometry(u * 0.22, u * 0.18, u * 0.3, 8);
  const crate = new THREE.Mesh(crateGeo, basketMat);
  const bundleTopGeo = new THREE.SphereGeometry(u * 0.19, 8, 6);
  bundleTopGeo.scale(1.0, 0.55, 1.0);
  const bundleTop = new THREE.Mesh(bundleTopGeo, accentMat);
  bundleTop.position.y = u * 0.16;
  carryPropGroup.add(crate, bundleTop);
  carryPropGroup.visible = Boolean(homie.carryingItem);
  bodyRoot.add(carryPropGroup);
  disposables.push(crateGeo, bundleTopGeo);

  // 3. Articulated Arms, Cuffs, Hands & Practical Specialty Equipment
  const sleeveGeo = new THREE.CapsuleGeometry(u * 0.12 * buildScale, u * 0.44, 5, 8);
  const wristCuffGeo = new THREE.CylinderGeometry(u * 0.125, u * 0.125, u * 0.08, 8);
  const handGeo = new THREE.SphereGeometry(u * 0.105, 7, 6);
  disposables.push(sleeveGeo, wristCuffGeo, handGeo);

  const buildArm = (side: -1 | 1): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(side * u * 0.45 * buildScale, u * 1.54, 0);
    const sleeve = new THREE.Mesh(sleeveGeo, tunicMat);
    sleeve.position.y = -u * 0.25;
    sleeve.rotation.z = side * 0.07;
    const wrist = new THREE.Mesh(wristCuffGeo, accentMat);
    wrist.position.set(side * u * 0.03, -u * 0.47, u * 0.02);
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.set(side * u * 0.04, -u * 0.56, u * 0.04);
    armPivot.add(sleeve, wrist, hand);
    bodyRoot.add(armPivot);
    return armPivot;
  };
  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Distinctive practical tool in right hand
  const equipGroup = new THREE.Group();
  equipGroup.position.set(u * 0.05, -u * 0.56, u * 0.1);
  if (homie.specialty === 'naturalist') {
    const staffGeo = new THREE.CylinderGeometry(u * 0.038, u * 0.044, u * 1.38, 6);
    const staff = new THREE.Mesh(staffGeo, timberMat);
    staff.rotation.x = 0.22;
    const leafTopGeo = new THREE.OctahedronGeometry(u * 0.13, 0);
    const leafTop = new THREE.Mesh(leafTopGeo, crystalMat);
    leafTop.position.set(0, u * 0.68, u * 0.15);
    equipGroup.add(staff, leafTop);
    disposables.push(staffGeo, leafTopGeo);
  } else if (homie.specialty === 'engineer') {
    const handleGeo = new THREE.CylinderGeometry(u * 0.036, u * 0.04, u * 0.58, 6);
    handleGeo.rotateX(Math.PI * 0.4);
    const handle = new THREE.Mesh(handleGeo, timberMat);
    const headMalletGeo = new THREE.BoxGeometry(u * 0.22, u * 0.12, u * 0.13);
    const headMallet = new THREE.Mesh(headMalletGeo, brassMat);
    headMallet.position.set(0, u * 0.1, u * 0.27);
    equipGroup.add(handle, headMallet);
    disposables.push(handleGeo, headMalletGeo);
  } else if (homie.specialty === 'farmer') {
    const handleGeo = new THREE.CylinderGeometry(u * 0.036, u * 0.036, u * 1.12, 6);
    const handle = new THREE.Mesh(handleGeo, timberMat);
    handle.rotation.x = 0.32;
    const bladeGeo = new THREE.BoxGeometry(u * 0.25, u * 0.05, u * 0.16);
    const blade = new THREE.Mesh(bladeGeo, stoneToolMat);
    blade.position.set(0, u * 0.48, u * 0.22);
    equipGroup.add(handle, blade);
    disposables.push(handleGeo, bladeGeo);
  } else if (homie.specialty === 'medic') {
    const lanternGeo = new THREE.CylinderGeometry(u * 0.12, u * 0.1, u * 0.24, 8);
    const lantern = new THREE.Mesh(lanternGeo, glassMat);
    lantern.position.set(0, -u * 0.12, u * 0.06);
    const capGeo = new THREE.ConeGeometry(u * 0.15, u * 0.1, 8);
    const cap = new THREE.Mesh(capGeo, brassMat);
    cap.position.set(0, u * 0.04, u * 0.06);
    equipGroup.add(lantern, cap);
    disposables.push(lanternGeo, capGeo);
  } else if (homie.specialty === 'scientist') {
    const bookGeo = new THREE.BoxGeometry(u * 0.22, u * 0.06, u * 0.28);
    const book = new THREE.Mesh(bookGeo, leatherMat);
    book.position.set(0, 0, u * 0.12);
    const ring1Geo = new THREE.TorusGeometry(u * 0.14, u * 0.022, 6, 12);
    const ring1 = new THREE.Mesh(ring1Geo, brassMat);
    ring1.position.set(0, u * 0.12, u * 0.14);
    equipGroup.add(book, ring1);
    disposables.push(bookGeo, ring1Geo);
  } else {
    const scopeGeo = new THREE.CylinderGeometry(u * 0.075, u * 0.046, u * 0.48, 8);
    scopeGeo.rotateX(Math.PI * 0.45);
    const scope = new THREE.Mesh(scopeGeo, brassMat);
    scope.position.set(0, u * 0.05, u * 0.18);
    equipGroup.add(scope);
    disposables.push(scopeGeo);
  }
  rightArm.add(equipGroup);

  // 4. Sculpted Neck, Expressive Head, Ears, Eyes, Brows, Blink Eyelids & Individual Hairstyles
  const headGroup = new THREE.Group();
  headGroup.position.set(0, u * 1.72, 0);
  bodyRoot.add(headGroup);

  const neckGeo = new THREE.CylinderGeometry(u * 0.14, u * 0.16, u * 0.2, 8);
  const neck = new THREE.Mesh(neckGeo, skinMat);
  neck.position.y = u * 0.08;
  headGroup.add(neck);

  const headGeo = new THREE.SphereGeometry(u * 0.42, 14, 11);
  headGeo.scale(0.95, 1.05, 0.96);
  const head = new THREE.Mesh(headGeo, skinMat);
  head.position.y = u * 0.36;
  head.castShadow = true;
  headGroup.add(head);

  // Subtle sculpted ears & nose
  const earGeo = new THREE.SphereGeometry(u * 0.085, 6, 5);
  earGeo.scale(0.55, 1.0, 0.8);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * u * 0.39, u * 0.35, -u * 0.02);
    headGroup.add(ear);
  }

  const noseGeo = new THREE.ConeGeometry(u * 0.062, u * 0.13, 5);
  noseGeo.rotateX(Math.PI / 2);
  const nose = new THREE.Mesh(noseGeo, skinMat);
  nose.position.set(0, u * 0.33, u * 0.41);
  headGroup.add(nose);

  const eyeWGeo = new THREE.SphereGeometry(u * 0.075, 8, 6);
  const eyeIGeo = new THREE.SphereGeometry(u * 0.05, 6, 6);
  const browGeo = new THREE.BoxGeometry(u * 0.145, u * 0.032, u * 0.042);
  for (const side of [-1, 1]) {
    const ew = new THREE.Mesh(eyeWGeo, scleraMat);
    ew.position.set(side * u * 0.15, u * 0.4, u * 0.35);
    const ei = new THREE.Mesh(eyeIGeo, irisMat);
    ei.position.set(side * u * 0.15, u * 0.4, u * 0.396);
    const brow = new THREE.Mesh(browGeo, hairMat);
    brow.position.set(side * u * 0.15, u * 0.495, u * 0.37);
    brow.rotation.z = -side * 0.07;
    headGroup.add(ew, ei, brow);
  }

  // Subtle blink eyelid visor (scales Y briefly during blinks)
  const eyelidGroup = new THREE.Group();
  eyelidGroup.position.set(0, u * 0.41, u * 0.375);
  const lidGeo = new THREE.BoxGeometry(u * 0.16, u * 0.11, u * 0.045);
  const lidL = new THREE.Mesh(lidGeo, skinMat);
  lidL.position.x = -u * 0.15;
  const lidR = new THREE.Mesh(lidGeo, skinMat);
  lidR.position.x = u * 0.15;
  eyelidGroup.add(lidL, lidR);
  eyelidGroup.scale.y = 0.05;
  headGroup.add(eyelidGroup);

  // Distinct Hairstyles & Practical Headgear per Founder
  const crownHairGeo = new THREE.SphereGeometry(u * 0.445, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58);
  const crownHair = new THREE.Mesh(
    crownHairGeo,
    appearance.hairStyle === 0 || appearance.hairStyle === 2 ? tunicMat : hairMat,
  );
  crownHair.position.set(0, u * 0.4, -u * 0.02);
  headGroup.add(crownHair);

  if (appearance.hairStyle === 0) {
    // Naturalist ranger hood/cap brim
    const brimGeo = new THREE.CylinderGeometry(u * 0.54, u * 0.56, u * 0.05, 12);
    const brim = new THREE.Mesh(brimGeo, accentMat);
    brim.position.set(0, u * 0.54, u * 0.04);
    brim.rotation.x = -0.12;
    headGroup.add(brim);
    disposables.push(brimGeo);
  } else if (appearance.hairStyle === 1) {
    // Engineer brass workshop goggles resting on forehead
    const goggleStrapGeo = new THREE.TorusGeometry(u * 0.44, u * 0.032, 6, 14);
    goggleStrapGeo.rotateX(Math.PI / 2);
    const strap = new THREE.Mesh(goggleStrapGeo, leatherMat);
    strap.position.set(0, u * 0.56, 0);
    const lensRingGeo = new THREE.TorusGeometry(u * 0.1, u * 0.028, 6, 10);
    const gL = new THREE.Mesh(lensRingGeo, brassMat);
    gL.position.set(-u * 0.15, u * 0.58, u * 0.39);
    const gR = new THREE.Mesh(lensRingGeo, brassMat);
    gR.position.set(u * 0.15, u * 0.58, u * 0.39);
    headGroup.add(strap, gL, gR);
    disposables.push(goggleStrapGeo, lensRingGeo);
  } else if (appearance.hairStyle === 2) {
    // Farmer wide woven harvest sunhat
    const sunBrimGeo = new THREE.CylinderGeometry(u * 0.72, u * 0.76, u * 0.05, 14);
    const sunBrim = new THREE.Mesh(sunBrimGeo, basketMat);
    sunBrim.position.set(0, u * 0.56, 0);
    const hatCrownGeo = new THREE.CylinderGeometry(u * 0.42, u * 0.47, u * 0.24, 12);
    const hatCrown = new THREE.Mesh(hatCrownGeo, basketMat);
    hatCrown.position.set(0, u * 0.69, 0);
    headGroup.add(sunBrim, hatCrown);
    disposables.push(sunBrimGeo, hatCrownGeo);
  } else if (appearance.hairStyle === 3) {
    // Medic braided topknot bun + brass hair pin
    const bunGeo = new THREE.SphereGeometry(u * 0.2, 8, 7);
    const bun = new THREE.Mesh(bunGeo, hairMat);
    bun.position.set(0, u * 0.84, -u * 0.1);
    const pinGeo = new THREE.CylinderGeometry(u * 0.018, u * 0.018, u * 0.44, 5);
    pinGeo.rotateZ(Math.PI / 2);
    const pin = new THREE.Mesh(pinGeo, brassMat);
    pin.position.set(0, u * 0.84, -u * 0.1);
    headGroup.add(bun, pin);
    disposables.push(bunGeo, pinGeo);
  } else if (appearance.hairStyle === 4) {
    // Scientist swept crest + brass scholar circlet
    const bandGeo = new THREE.TorusGeometry(u * 0.435, u * 0.032, 6, 14);
    bandGeo.rotateX(Math.PI / 2);
    const band = new THREE.Mesh(bandGeo, brassMat);
    band.position.set(0, u * 0.57, 0);
    headGroup.add(band);
    disposables.push(bandGeo);
  } else {
    // Explorer shoulder-length swept bob
    const bobGeo = new THREE.CapsuleGeometry(u * 0.16, u * 0.36, 5, 8);
    const bobL = new THREE.Mesh(bobGeo, hairMat);
    bobL.position.set(-u * 0.35, u * 0.24, -u * 0.08);
    const bobR = new THREE.Mesh(bobGeo, hairMat);
    bobR.position.set(u * 0.35, u * 0.24, -u * 0.08);
    headGroup.add(bobL, bobR);
    disposables.push(bobGeo);
  }

  disposables.push(neckGeo, headGeo, earGeo, noseGeo, eyeWGeo, eyeIGeo, browGeo, lidGeo, crownHairGeo);

  // Generous touch hit-sphere
  const hitGeo = new THREE.SphereGeometry(u * 2.8, 8, 8);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitTarget = new THREE.Mesh(hitGeo, hitMat);
  hitTarget.position.y = u * 1.15;
  hitTarget.userData = { entityType: 'homie', entityId: homie.id };
  group.add(hitTarget);
  disposables.push(hitGeo, hitMat);

  // Batch articulated rigid sub-parts with vertex colors (~6 draw calls!) and bake 1-draw-call far LOD proxy
  const skipBatch = new Set<THREE.Object3D>([
    hitTarget,
    shadowDisc,
    ring,
    carryPropGroup,
    eyelidGroup,
  ]);
  batchRigidHierarchy(bodyRoot, skipBatch, disposables);
  const lodProxy = buildSingleDrawActorLodMesh(bodyRoot, skipBatch, disposables);
  if (lodProxy) {
    group.add(lodProxy);
  }

  return {
    group,
    hitTarget,
    bodyRoot,
    headGroup,
    eyelidGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    carryPropGroup,
    lodProxy,
    animState: {
      stridePhase: (hash % 100) * 0.06,
      bodyY: 0,
      bodyPitch: 0,
      bodyRoll: 0,
      headPitch: 0,
      headYaw: 0,
      leftArmX: 0,
      leftArmZ: 0,
      rightArmX: 0,
      rightArmZ: 0,
      leftLegX: 0,
      rightLegX: 0,
      blinkTimer: 1.8 + (hash % 30) * 0.1,
    },
  };
}

/**
 * Operation 5 State-Driven Blended Homie Animation System:
 * Zero per-frame allocations; supports idle breathing/blinking/weight shift, smooth walk/turn,
 * carrying, farming, crafting/hammering, building, researching/observing, teaching/socializing,
 * healing, eating/drinking, and resting/sheltering, with distance-based animation LOD.
 */
export function animateHomie(
  rig: HomieRigHandles,
  homie: HomieIndividual,
  elapsedSeconds: number,
  indexOffset: number,
  dt = 0.016,
  motionSpeedNorm = 0.2,
  turnRate = 0,
  lodTier: 0 | 1 | 2 = 0,
): void {
  const safeDt = Math.max(0.004, Math.min(dt, 0.1));
  const st = rig.animState;
  const act = homie.activity;
  const isCarrying = Boolean(homie.carryingItem) || act === 'carrying';
  rig.carryPropGroup.visible = isCarrying;

  // Far LOD swaps articulated hierarchy to 1-draw-call proxy mesh
  if (rig.lodProxy) {
    const useProxy = lodTier >= 2;
    rig.lodProxy.visible = useProxy;
    rig.bodyRoot.visible = !useProxy;
    if (useProxy) return;
  }

  const resting = act === 'resting' || act === 'sheltering';
  const hammering = act === 'crafting' || act === 'building';
  const farming = act === 'farming' || act === 'foraging_materials';
  const observing = act === 'researching' || act === 'observing_wildlings' || act === 'planning';
  const socializing = act === 'teaching' || act === 'socializing';
  const healing = act === 'healing';
  const consuming = act === 'eating' || act === 'drinking';
  const walking = motionSpeedNorm > 0.12 && !resting;

  if (walking) {
    st.stridePhase += safeDt * (4.2 + motionSpeedNorm * 3.2);
  }
  const stride = walking ? Math.sin(st.stridePhase) : 0;
  const strideAbs = walking ? Math.abs(stride) : 0;

  // Target pose channels
  let tBodyY = Math.sin(elapsedSeconds * 2.1 + indexOffset) * 0.0012;
  let tBodyPitch = 0;
  let tBodyRoll = walking ? -turnRate * 0.12 : Math.sin(elapsedSeconds * 0.85 + indexOffset) * 0.025;
  let tHeadPitch = 0;
  let tHeadYaw = Math.sin(elapsedSeconds * 1.1 + indexOffset * 2.1) * 0.22;
  let tLArmX = 0;
  let tLArmZ = 0.04;
  let tRArmX = -0.14;
  let tRArmZ = -0.04;
  let tLLegX = stride * 0.44 * Math.min(1, motionSpeedNorm + 0.35);
  let tRLegX = -tLLegX;

  if (resting) {
    tBodyY = -0.008 + Math.sin(elapsedSeconds * 1.4 + indexOffset) * 0.0008;
    tBodyPitch = 0.14;
    tHeadPitch = 0.18;
    tHeadYaw = Math.sin(elapsedSeconds * 0.45 + indexOffset) * 0.1;
    tLArmX = -0.22;
    tRArmX = -0.22;
    tLLegX = -0.18;
    tRLegX = -0.18;
  } else if (isCarrying) {
    tBodyY = walking ? strideAbs * 0.0028 : 0.0006;
    tBodyPitch = 0.08;
    tLArmX = -0.78;
    tLArmZ = -0.18;
    tRArmX = -0.78;
    tRArmZ = 0.18;
  } else if (walking) {
    tBodyY = strideAbs * 0.0034;
    tBodyPitch = 0.06 * motionSpeedNorm;
    tLArmX = -stride * 0.38;
    tRArmX = stride * 0.34 - 0.16;
  } else if (hammering) {
    const swing = Math.sin(elapsedSeconds * 6.8 + indexOffset);
    tBodyPitch = 0.14 + Math.max(0, swing) * 0.05;
    tRArmX = -0.82 + swing * 0.46;
    tLArmX = -0.52 + Math.cos(elapsedSeconds * 3.4 + indexOffset) * 0.1;
    tHeadPitch = 0.22;
    tHeadYaw = Math.sin(elapsedSeconds * 1.4 + indexOffset) * 0.12;
  } else if (farming) {
    const scoop = Math.sin(elapsedSeconds * 3.6 + indexOffset);
    tBodyPitch = 0.22 + scoop * 0.08;
    tRArmX = -0.72 + scoop * 0.34;
    tLArmX = -0.56 - scoop * 0.2;
    tHeadPitch = 0.26;
    tHeadYaw = Math.sin(elapsedSeconds * 1.2 + indexOffset) * 0.18;
  } else if (socializing) {
    const gesture = Math.sin(elapsedSeconds * 3.4 + indexOffset);
    tRArmX = -0.58 + gesture * 0.22;
    tRArmZ = -0.22 - gesture * 0.12;
    tLArmX = -0.45 - gesture * 0.18;
    tLArmZ = 0.18 + gesture * 0.1;
    tHeadPitch = Math.sin(elapsedSeconds * 2.2 + indexOffset) * 0.08;
    tHeadYaw = Math.sin(elapsedSeconds * 1.6 + indexOffset) * 0.28;
  } else if (observing) {
    tRArmX = -0.84 + Math.sin(elapsedSeconds * 2.1 + indexOffset) * 0.12;
    tLArmX = -0.42;
    tHeadPitch = -0.06 + Math.sin(elapsedSeconds * 0.9 + indexOffset) * 0.08;
    tHeadYaw = Math.sin(elapsedSeconds * 1.0 + indexOffset) * 0.34;
  } else if (healing) {
    const stir = Math.sin(elapsedSeconds * 4.0 + indexOffset);
    tBodyPitch = 0.1;
    tRArmX = -0.68 + stir * 0.18;
    tLArmX = -0.58 - stir * 0.14;
    tHeadPitch = 0.18;
  } else if (consuming) {
    const sip = Math.sin(elapsedSeconds * 3.0 + indexOffset);
    tRArmX = -0.95 + sip * 0.22;
    tLArmX = -0.32;
    tHeadPitch = 0.06 - sip * 0.08;
  }

  const rate = lodTier === 0 ? 9.0 : 5.5;
  st.bodyY = blendVal(st.bodyY, tBodyY, rate, safeDt);
  st.bodyPitch = blendVal(st.bodyPitch, tBodyPitch, rate, safeDt);
  st.bodyRoll = blendVal(st.bodyRoll, tBodyRoll, rate, safeDt);
  st.headPitch = blendVal(st.headPitch, tHeadPitch, rate, safeDt);
  st.headYaw = blendVal(st.headYaw, tHeadYaw, rate, safeDt);
  st.leftArmX = blendVal(st.leftArmX, tLArmX, rate, safeDt);
  st.leftArmZ = blendVal(st.leftArmZ, tLArmZ, rate, safeDt);
  st.rightArmX = blendVal(st.rightArmX, tRArmX, rate, safeDt);
  st.rightArmZ = blendVal(st.rightArmZ, tRArmZ, rate, safeDt);
  st.leftLegX = blendVal(st.leftLegX, tLLegX, rate, safeDt);
  st.rightLegX = blendVal(st.rightLegX, tRLegX, rate, safeDt);

  rig.bodyRoot.position.y = st.bodyY;
  rig.bodyRoot.rotation.x = st.bodyPitch;
  rig.bodyRoot.rotation.z = st.bodyRoll;
  rig.headGroup.rotation.x = st.headPitch;
  rig.headGroup.rotation.y = st.headYaw;
  rig.leftArm.rotation.x = st.leftArmX;
  rig.leftArm.rotation.z = st.leftArmZ;
  rig.rightArm.rotation.x = st.rightArmX;
  rig.rightArm.rotation.z = st.rightArmZ;
  rig.leftLeg.rotation.x = st.leftLegX;
  rig.rightLeg.rotation.x = st.rightLegX;

  // Natural eye blink every ~3.2–4.8 seconds at close LOD
  if (lodTier === 0) {
    st.blinkTimer -= safeDt;
    if (st.blinkTimer <= 0) {
      st.blinkTimer = 3.2 + ((indexOffset * 0.73) % 1.8);
    }
    const blinking = st.blinkTimer < 0.14 || resting;
    rig.eyelidGroup.scale.y = blinking ? 1.0 : 0.04;
  }
}

/**
 * Operation 5 Visual Ascension:
 * Builds the upgraded stylized-realistic Verdant Haven Settlement containing all 6 distinct
 * architectural facilities, radial footpaths, gathering plaza, freshwater cistern, apothecary
 * drying rack, storage pavilion, warm night-responsive lanterns, workshop smoke, and invention-unlocked
 * structural props (pulley hoist crane & terrace irrigation channels) — batched for low draw calls!
 */
export function buildDetailedVerdantHaven(
  state: LivingUniverseState,
  matLib: MicroverseMaterialLibrary,
  disposables: Array<{ dispose: () => void }>,
): SettlementVisualHandles {
  const group = new THREE.Group();
  group.name = 'verdant-haven-settlement';

  const clayMat = matLib.materials.settlement_clay;
  const roofMat = matLib.materials.settlement_terracotta;
  const timberMat = matLib.materials.settlement_timber;
  const stoneMat = matLib.materials.settlement_stone;
  const soilMat = matLib.materials.settlement_terrace_soil;
  const cropMat = matLib.materials.settlement_crop;
  const brassMat = matLib.materials.settlement_brass;
  const waterMat = matLib.materials.oasis_water;

  // Dedicated dynamic lantern/window glass material so twilight/night glow shifts smoothly!
  const lanternGlassMat = matLib.materials.settlement_glass.clone() as THREE.MeshStandardMaterial;
  lanternGlassMat.emissiveIntensity = 0.9;
  const clinicAwningMat = new THREE.MeshStandardMaterial({
    color: '#2c7a7b',
    roughness: 0.72,
    metalness: 0.04,
  });
  const marketAwningMat = new THREE.MeshStandardMaterial({
    color: '#b7791f',
    roughness: 0.74,
    metalness: 0.04,
  });
  const pathMat = new THREE.MeshStandardMaterial({
    color: '#8c765a',
    roughness: 0.92,
    metalness: 0.02,
  });
  const smokeMat = new THREE.MeshBasicMaterial({
    color: '#e2e8f0',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });
  disposables.push(lanternGlassMat, clinicAwningMat, marketAwningMat, pathMat, smokeMat);

  // Soft radial settlement contact shadow & tiered stone plaza foundation
  const shadowGeo = new THREE.CircleGeometry(0.195, 28);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowDisc = new THREE.Mesh(shadowGeo, matLib.createSoftContactShadowMaterial(0.42));
  shadowDisc.position.y = 0.0018;
  group.add(shadowDisc);

  const outerPadGeo = new THREE.CylinderGeometry(0.145, 0.168, 0.014, 20);
  const outerPad = new THREE.Mesh(outerPadGeo, stoneMat);
  outerPad.position.y = 0.007;
  outerPad.receiveShadow = true;
  group.add(outerPad);

  const innerPlazaGeo = new THREE.CylinderGeometry(0.088, 0.096, 0.006, 16);
  const innerPlaza = new THREE.Mesh(innerPlazaGeo, clayMat);
  innerPlaza.position.y = 0.016;
  innerPlaza.receiveShadow = true;
  group.add(innerPlaza);

  // Radial packed-earth footpaths connecting central plaza to all outer facilities
  const pathGeo = new THREE.BoxGeometry(0.016, 0.004, 0.095);
  const pathAngles = [0.35, 1.35, 2.35, 3.35, 4.45, 5.45];
  for (const ang of pathAngles) {
    const path = new THREE.Mesh(pathGeo, pathMat);
    path.position.set(Math.sin(ang) * 0.055, 0.0155, Math.cos(ang) * 0.055);
    path.rotation.y = ang;
    group.add(path);
  }
  disposables.push(shadowGeo, outerPadGeo, innerPlazaGeo, pathGeo);

  // 1. TIMBER-CLAY COMMONS HALL (Central Habitat & Council Hearth)
  const commonsGroup = new THREE.Group();
  commonsGroup.position.set(0, 0.018, 0);

  const hallPlinthGeo = new THREE.CylinderGeometry(0.044, 0.05, 0.01, 10);
  const hallPlinth = new THREE.Mesh(hallPlinthGeo, stoneMat);
  hallPlinth.position.y = 0.005;
  commonsGroup.add(hallPlinth);

  const hallWallGeo = new THREE.CylinderGeometry(0.036, 0.04, 0.032, 10);
  const hallWall = new THREE.Mesh(hallWallGeo, clayMat);
  hallWall.position.y = 0.026;
  hallWall.castShadow = true;
  hallWall.receiveShadow = true;
  commonsGroup.add(hallWall);

  const postGeo = new THREE.BoxGeometry(0.0045, 0.034, 0.0045);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const post = new THREE.Mesh(postGeo, timberMat);
    post.position.set(Math.cos(a) * 0.038, 0.026, Math.sin(a) * 0.038);
    post.rotation.y = -a;
    commonsGroup.add(post);
  }

  const clerestoryGeo = new THREE.CylinderGeometry(0.0382, 0.0382, 0.0085, 10);
  const clerestory = new THREE.Mesh(clerestoryGeo, lanternGlassMat);
  clerestory.position.y = 0.033;
  commonsGroup.add(clerestory);

  const roofEaveGeo = new THREE.ConeGeometry(0.054, 0.033, 10);
  const roofEave = new THREE.Mesh(roofEaveGeo, roofMat);
  roofEave.position.y = 0.058;
  roofEave.castShadow = true;
  commonsGroup.add(roofEave);

  const finialGeo = new THREE.CylinderGeometry(0.002, 0.006, 0.016, 6);
  const finial = new THREE.Mesh(finialGeo, brassMat);
  finial.position.y = 0.079;
  commonsGroup.add(finial);

  const porchGeo = new THREE.BoxGeometry(0.02, 0.018, 0.015);
  const porch = new THREE.Mesh(porchGeo, timberMat);
  porch.position.set(0, 0.018, 0.039);
  commonsGroup.add(porch);

  // Outdoor community hearth bench ring
  const benchGeo = new THREE.BoxGeometry(0.018, 0.005, 0.006);
  for (let b = 0; b < 3; b++) {
    const a = 0.55 + b * 0.72;
    const bench = new THREE.Mesh(benchGeo, timberMat);
    bench.position.set(Math.cos(a) * 0.056, 0.004, Math.sin(a) * 0.056);
    bench.rotation.y = -a + Math.PI / 2;
    commonsGroup.add(bench);
  }
  group.add(commonsGroup);
  disposables.push(hallPlinthGeo, hallWallGeo, postGeo, clerestoryGeo, roofEaveGeo, finialGeo, porchGeo, benchGeo);

  // 2. BASALT KILN WORKSHOP (Masonry Hall, Forge Glow, Chimney + Smoke, Exterior Workbench & Pulley Crane)
  const workshopGroup = new THREE.Group();
  workshopGroup.position.set(0.074, 0.014, 0.028);
  workshopGroup.rotation.y = -0.35;

  const shopWallGeo = new THREE.BoxGeometry(0.048, 0.027, 0.04);
  const shopWall = new THREE.Mesh(shopWallGeo, clayMat);
  shopWall.position.y = 0.0135;
  shopWall.castShadow = true;
  workshopGroup.add(shopWall);

  const shopRoofGeo = new THREE.ConeGeometry(0.04, 0.021, 4);
  shopRoofGeo.rotateY(Math.PI / 4);
  const shopRoof = new THREE.Mesh(shopRoofGeo, roofMat);
  shopRoof.position.y = 0.036;
  shopRoof.scale.set(1.2, 1.0, 0.98);
  workshopGroup.add(shopRoof);

  const hearthGlowGeo = new THREE.BoxGeometry(0.013, 0.013, 0.005);
  const hearthGlow = new THREE.Mesh(hearthGlowGeo, lanternGlassMat);
  hearthGlow.position.set(-0.006, 0.011, 0.02);
  workshopGroup.add(hearthGlow);

  // Exterior workbench + ceramic amphorae
  const workBenchGeo = new THREE.BoxGeometry(0.022, 0.009, 0.01);
  const workBench = new THREE.Mesh(workBenchGeo, timberMat);
  workBench.position.set(0.014, 0.005, 0.026);
  workshopGroup.add(workBench);

  const chimneyGeo = new THREE.CylinderGeometry(0.0065, 0.0115, 0.054, 7);
  const chimney = new THREE.Mesh(chimneyGeo, stoneMat);
  chimney.position.set(0.018, 0.031, -0.01);
  workshopGroup.add(chimney);

  const smokePuffs: THREE.Mesh[] = [];
  const smokeGeo = new THREE.SphereGeometry(0.0065, 6, 5);
  for (let i = 0; i < 4; i++) {
    const puff = new THREE.Mesh(smokeGeo, smokeMat);
    puff.position.set(0.018, 0.062 + i * 0.014, -0.01);
    workshopGroup.add(puff);
    smokePuffs.push(puff);
  }

  // Invention-unlocked Workshop Pulley Hoist Crane (visible once tools/hoist invention completes!)
  const hoistCraneGroup = new THREE.Group();
  hoistCraneGroup.position.set(-0.028, 0.002, 0.016);
  const mastGeo = new THREE.CylinderGeometry(0.003, 0.0038, 0.044, 6);
  const mast = new THREE.Mesh(mastGeo, timberMat);
  mast.position.y = 0.022;
  const boomGeo = new THREE.CylinderGeometry(0.0024, 0.003, 0.028, 6);
  boomGeo.rotateZ(Math.PI / 2.6);
  const boom = new THREE.Mesh(boomGeo, timberMat);
  boom.position.set(-0.01, 0.04, 0);
  const pulleyGeo = new THREE.TorusGeometry(0.0045, 0.0014, 5, 10);
  const pulley = new THREE.Mesh(pulleyGeo, brassMat);
  pulley.position.set(-0.02, 0.044, 0);
  hoistCraneGroup.add(mast, boom, pulley);
  hoistCraneGroup.visible = state.inventions.some(
    (inv) =>
      inv.id === 'inv-pulley-hoist-rig' ||
      inv.id === 'inv-improved-hand-tools' ||
      inv.id === 'inv-insulated-thermal-boiler',
  );
  workshopGroup.add(hoistCraneGroup);

  group.add(workshopGroup);
  disposables.push(
    shopWallGeo,
    shopRoofGeo,
    hearthGlowGeo,
    workBenchGeo,
    chimneyGeo,
    smokeGeo,
    mastGeo,
    boomGeo,
    pulleyGeo,
  );

  // 3. MERIDIAN BRASS OBSERVATORY & TEACHING COURTYARD
  const obsGroup = new THREE.Group();
  obsGroup.position.set(-0.068, 0.014, -0.042);

  const obsBaseGeo = new THREE.CylinderGeometry(0.026, 0.032, 0.038, 12);
  const obsBase = new THREE.Mesh(obsBaseGeo, stoneMat);
  obsBase.position.y = 0.019;
  obsBase.castShadow = true;
  obsGroup.add(obsBase);

  const obsBandGeo = new THREE.CylinderGeometry(0.0278, 0.0278, 0.006, 12);
  const obsBand = new THREE.Mesh(obsBandGeo, lanternGlassMat);
  obsBand.position.y = 0.028;
  obsGroup.add(obsBand);

  const obsDomeGeo = new THREE.SphereGeometry(0.027, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);
  const obsDome = new THREE.Mesh(obsDomeGeo, brassMat);
  obsDome.position.y = 0.038;
  obsGroup.add(obsDome);

  const scopeGeo = new THREE.CylinderGeometry(0.0045, 0.006, 0.034, 8);
  const scope = new THREE.Mesh(scopeGeo, brassMat);
  scope.position.set(0.012, 0.056, 0.012);
  scope.rotation.set(0.65, 0, -0.45);
  obsGroup.add(scope);

  const armillaryGeo = new THREE.TorusGeometry(0.034, 0.0022, 6, 20);
  const armillaryRing = new THREE.Mesh(armillaryGeo, brassMat);
  armillaryRing.position.y = 0.052;
  armillaryRing.rotation.x = Math.PI * 0.34;
  obsGroup.add(armillaryRing);

  group.add(obsGroup);
  disposables.push(obsBaseGeo, obsBandGeo, obsDomeGeo, scopeGeo, armillaryGeo);

  // 4. BOTANICAL APOTHECARY CLINIC (Teal Awning, Clay Cottage, Herb Drying Rack)
  const clinicGroup = new THREE.Group();
  clinicGroup.position.set(-0.082, 0.014, 0.024);
  clinicGroup.rotation.y = 0.45;

  const clinicWallGeo = new THREE.BoxGeometry(0.038, 0.024, 0.032);
  const clinicWall = new THREE.Mesh(clinicWallGeo, clayMat);
  clinicWall.position.y = 0.012;
  clinicWall.castShadow = true;
  const clinicRoofGeo = new THREE.ConeGeometry(0.032, 0.018, 4);
  clinicRoofGeo.rotateY(Math.PI / 4);
  const clinicRoof = new THREE.Mesh(clinicRoofGeo, clinicAwningMat);
  clinicRoof.position.y = 0.032;
  const clinicWinGeo = new THREE.BoxGeometry(0.012, 0.008, 0.004);
  const clinicWin = new THREE.Mesh(clinicWinGeo, lanternGlassMat);
  clinicWin.position.set(0, 0.013, 0.016);
  const herbRackGeo = new THREE.BoxGeometry(0.018, 0.012, 0.005);
  const herbRack = new THREE.Mesh(herbRackGeo, cropMat);
  herbRack.position.set(0.022, 0.008, 0.008);
  clinicGroup.add(clinicWall, clinicRoof, clinicWin, herbRack);
  group.add(clinicGroup);
  disposables.push(clinicWallGeo, clinicRoofGeo, clinicWinGeo, herbRackGeo);

  // 5. HAVEN STORAGE & EXCHANGE PAVILION + FRESHWATER CISTERN POOL
  const marketGroup = new THREE.Group();
  marketGroup.position.set(0.058, 0.014, -0.056);
  marketGroup.rotation.y = -0.52;

  const pavRoofGeo = new THREE.ConeGeometry(0.032, 0.015, 4);
  pavRoofGeo.rotateY(Math.PI / 4);
  const pavRoof = new THREE.Mesh(pavRoofGeo, marketAwningMat);
  pavRoof.position.y = 0.028;
  marketGroup.add(pavRoof);

  const pavPostGeo = new THREE.CylinderGeometry(0.0024, 0.0026, 0.022, 5);
  for (const sx of [-0.014, 0.014]) {
    for (const sz of [-0.014, 0.014]) {
      const p = new THREE.Mesh(pavPostGeo, timberMat);
      p.position.set(sx, 0.011, sz);
      marketGroup.add(p);
    }
  }
  // Ceramic storage amphorae & supply crates beneath pavilion
  const jarGeo = new THREE.CylinderGeometry(0.0045, 0.0055, 0.011, 7);
  for (let j = 0; j < 3; j++) {
    const jar = new THREE.Mesh(jarGeo, roofMat);
    jar.position.set(-0.008 + j * 0.008, 0.006, 0.005);
    marketGroup.add(jar);
  }
  const stackGeo = new THREE.BoxGeometry(0.012, 0.009, 0.01);
  const stack = new THREE.Mesh(stackGeo, timberMat);
  stack.position.set(0, 0.005, -0.008);
  marketGroup.add(stack);
  group.add(marketGroup);
  disposables.push(pavRoofGeo, pavPostGeo, jarGeo, stackGeo);

  // Freshwater Stone Cistern Pool adjacent to Storage Pavilion
  const poolRimGeo = new THREE.TorusGeometry(0.022, 0.0045, 6, 14);
  poolRimGeo.rotateX(Math.PI / 2);
  const poolRim = new THREE.Mesh(poolRimGeo, stoneMat);
  poolRim.position.set(0.018, 0.016, -0.072);
  const poolWaterGeo = new THREE.CircleGeometry(0.021, 14);
  poolWaterGeo.rotateX(-Math.PI / 2);
  const cisternWaterMesh = new THREE.Mesh(poolWaterGeo, waterMat);
  cisternWaterMesh.position.set(0.018, 0.0175, -0.072);
  group.add(poolRim, cisternWaterMesh);

  // 6. STEPPED AGRICULTURAL TERRACES WITH CROP ROWS + IRRIGATION CHANNEL
  const wallGeo = new THREE.BoxGeometry(0.068, 0.01, 0.026);
  const soilGeo = new THREE.BoxGeometry(0.062, 0.005, 0.02);
  const cropRowGeo = new THREE.BoxGeometry(0.056, 0.0075, 0.0042);
  for (let tier = 0; tier < 3; tier++) {
    const tGrp = new THREE.Group();
    tGrp.position.set(-0.056 + tier * 0.011, 0.011 + tier * 0.0038, 0.064 + tier * 0.025);
    tGrp.rotation.y = 0.2;
    const wall = new THREE.Mesh(wallGeo, stoneMat);
    const soil = new THREE.Mesh(soilGeo, soilMat);
    soil.position.y = 0.005;
    tGrp.add(wall, soil);
    for (let r = -1; r <= 1; r++) {
      const row = new THREE.Mesh(cropRowGeo, cropMat);
      row.position.set(0, 0.01, r * 0.0065);
      tGrp.add(row);
    }
    group.add(tGrp);
  }

  // Gravity Irrigation Aqueduct Sluice (visible once irrigation/filtration invention completes)
  const irrigationChannelGroup = new THREE.Group();
  const sluiceGeo = new THREE.BoxGeometry(0.007, 0.006, 0.072);
  const sluice = new THREE.Mesh(sluiceGeo, stoneMat);
  sluice.position.set(-0.018, 0.018, 0.052);
  sluice.rotation.y = -0.35;
  const sluiceWaterGeo = new THREE.BoxGeometry(0.004, 0.002, 0.068);
  const sluiceWater = new THREE.Mesh(sluiceWaterGeo, waterMat);
  sluiceWater.position.set(-0.018, 0.0215, 0.052);
  sluiceWater.rotation.y = -0.35;
  irrigationChannelGroup.add(sluice, sluiceWater);
  irrigationChannelGroup.visible = state.inventions.some(
    (inv) => inv.id === 'inv-hydro-filtration-mill',
  );
  group.add(irrigationChannelGroup);

  // 6 Warm Perimeter Plaza Lanterns
  const lanternPostGeo = new THREE.CylinderGeometry(0.002, 0.0026, 0.024, 5);
  const lanternBulbGeo = new THREE.SphereGeometry(0.0044, 6, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const lx = Math.cos(a) * 0.112;
    const lz = Math.sin(a) * 0.112;
    const lp = new THREE.Mesh(lanternPostGeo, timberMat);
    lp.position.set(lx, 0.02, lz);
    const lb = new THREE.Mesh(lanternBulbGeo, lanternGlassMat);
    lb.position.set(lx, 0.033, lz);
    group.add(lp, lb);
  }

  // Subtle amber settlement landmark ring + restrained milestone celebration ring
  const haloGeo = new THREE.RingGeometry(0.162, 0.176, 32);
  haloGeo.rotateX(-Math.PI / 2);
  const haloMat = new THREE.MeshBasicMaterial({
    color: '#fbbf24',
    transparent: true,
    opacity: 0.56,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(haloGeo, haloMat);
  halo.position.y = 0.0045;
  group.add(halo);

  const milestoneRingGeo = new THREE.RingGeometry(0.178, 0.194, 32);
  milestoneRingGeo.rotateX(-Math.PI / 2);
  const milestoneRingMat = new THREE.MeshBasicMaterial({
    color: '#6ee7b7',
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const milestoneRing = new THREE.Mesh(milestoneRingGeo, milestoneRingMat);
  milestoneRing.position.y = 0.0052;
  group.add(milestoneRing);

  const hitGeo = new THREE.SphereGeometry(0.185, 10, 10);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const hitTarget = new THREE.Mesh(hitGeo, hitMat);
  hitTarget.position.y = 0.04;
  hitTarget.userData = { entityType: 'settlement', entityId: state.settlement.id };
  group.add(hitTarget);

  disposables.push(
    wallGeo,
    soilGeo,
    cropRowGeo,
    sluiceGeo,
    sluiceWaterGeo,
    poolRimGeo,
    poolWaterGeo,
    lanternPostGeo,
    lanternBulbGeo,
    haloGeo,
    haloMat,
    milestoneRingGeo,
    milestoneRingMat,
    hitGeo,
    hitMat,
  );

  return {
    group,
    hitTarget,
    armillaryRing,
    smokePuffs,
    lanternGlassMat,
    cisternWaterMesh,
    milestoneRing,
    milestoneRingMat,
    hoistCraneGroup,
    irrigationChannelGroup,
  };
}
