import * as THREE from 'three';
import { MicroVoxelRig, OBJECT_DATABASE, ObjectAnimId, createMicroVoxelRig } from './voxelObjectCatalog';
import { ATLAS_COLS, BakedCharacterAtlas } from './voxelCharacterBaker';

interface WeaponMountConfig {
  scale: number;
  offset: [number, number, number];
  rot: [number, number, number];
  muzzleLocal: [number, number, number];
}

const WEAPON_MOUNT_CONFIG: Record<string, WeaponMountConfig> = {
  wpn_laser_pistol: {
    scale: 0.72,
    offset: [0.22, -0.08, 0.34],
    rot: [0, 0, 0],
    muzzleLocal: [0.22, 0.12, 0.68],
  },
  wpn_plasma_rifle: {
    scale: 0.78,
    offset: [0.18, -0.06, 0.34],
    rot: [0, 0, 0],
    muzzleLocal: [0.18, 0.14, 0.88],
  },
  wpn_rocket_launcher: {
    scale: 0.82,
    offset: [0.26, 0.04, 0.24],
    rot: [0, 0, 0],
    muzzleLocal: [0.26, 0.22, 0.84],
  },
  wpn_electric_sword: {
    scale: 0.82,
    offset: [0.28, -0.06, 0.32],
    rot: [1.05, 0, -0.32],
    muzzleLocal: [0.14, 0.14, 0.86],
  },
  wpn_thrown_rock: {
    scale: 0.65,
    offset: [0.26, 0.18, 0.22],
    rot: [0.2, 0.3, 0],
    muzzleLocal: [0.24, 0.44, 0.5],
  },
  wpn_frag_grenade: {
    scale: 0.62,
    offset: [0.26, 0.16, 0.24],
    rot: [0.15, 0, 0],
    muzzleLocal: [0.24, 0.44, 0.5],
  },
};

export interface BillboardActor {
  id: string;
  objectId: string;
  group: THREE.Group;
  /** Live 3D low-poly Gouraud rig container */
  plane: THREE.Object3D;
  shadow?: THREE.Mesh;
  atlas?: BakedCharacterAtlas;
  material: THREE.MeshBasicMaterial;
  x: number;
  z: number;
  y: number;
  facingYaw: number;
  currentAngleIdx: number;
  currentFrameRow: number;
  animTimer: number;
  visible: boolean;
  setBattleStance: (inBattle: boolean, weaponId?: string | null) => void;
  triggerAttackAnim: (kind: 'fire' | 'slash' | 'throw') => void;
  triggerDefenseAnim: (kind: 'block' | 'dodge', attackFromYaw?: number) => void;
  getWeaponMuzzleWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  updateVisual: (
    dt: number,
    isMoving: boolean,
    cameraYaw: number,
    targetGroundY: number,
    onFootstep?: (stepIdx: number) => void,
    isRunning?: boolean,
    overrideIdleAnim?: ObjectAnimId | null
  ) => void;
  setEnvironmentTint: (tintColor: THREE.Color) => void;
  dispose: () => void;
}

/**
 * Real-Time Articulated 3D Low-Poly Gouraud-Shaded Character / Fauna Actor:
 * - Zero textures, zero 2D billboard sprites — renders the live articulated polygonal rig directly in 3D!
 * - Smooth 360° yaw rotation, real-time walk/idle/hop/slither/combat animations, and real 3D shadows.
 * - Mounts live 3D low-poly Gouraud weapons in battle stance with muzzle tracking, recoil, slash, and throw.
 * - Includes untextured low-poly X-ray occlusion silhouette when hidden behind colony structures.
 */
export function createBillboardActor(
  id: string,
  objectId: string,
  startX: number,
  startZ: number,
  startY: number,
  _shadowDiscTexture?: THREE.Texture | null,
  _renderer?: THREE.WebGLRenderer | null
): BillboardActor {
  const group = new THREE.Group();
  group.position.set(startX, startY, startZ);

  const meta = OBJECT_DATABASE.find((m) => m.id === objectId);
  const isFauna = meta?.category === 'fauna';
  const rigKind = meta?.rigKind;
  const moveAnim: ObjectAnimId =
    rigKind === 'insect_hexapod'
      ? 'skitter'
      : rigKind === 'bird_flying'
      ? 'fly'
      : rigKind === 'serpent'
      ? 'slither'
      : rigKind === 'bird_ground'
      ? 'hop'
      : meta?.animations.includes('skitter')
      ? 'skitter'
      : meta?.animations.includes('fly')
      ? 'fly'
      : meta?.animations.includes('slither')
      ? 'slither'
      : meta?.animations.includes('hop')
      ? 'hop'
      : 'walk';

  // 1. Live 3D Low-Poly Gouraud Articulated Rig
  const rig = createMicroVoxelRig(objectId);
  const actorScale = isFauna ? 1.15 : 1.24;
  rig.group.scale.setScalar(actorScale);
  group.add(rig.group);

  // Collect rig's Gouraud solid materials for live Fog-of-War / environment tinting
  const tintableMats: THREE.MeshLambertMaterial[] = [];
  rig.group.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      const m = child.material;
      if (m instanceof THREE.MeshLambertMaterial && m.emissive.getHex() === 0) {
        if (!tintableMats.includes(m)) tintableMats.push(m);
      }
    }
  });

  // Compatibility proxy material (tint updates mirror to rig Gouraud materials)
  const material = new THREE.MeshBasicMaterial({ color: 0xffffff });

  // 2. 3D Held Weapon Mount Pivot (visible during battle stance for humanoid units)
  const weaponBaseY = 0.66;
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0, weaponBaseY, 0);
  weaponPivot.visible = false;
  group.add(weaponPivot);

  const weaponCache = new Map<string, MicroVoxelRig>();
  let activeWeaponId: string | null = null;
  let inBattleStance = false;
  let attackAnimKind: 'fire' | 'slash' | 'throw' | null = null;
  let attackAnimTime = 0;
  let attackAnimDuration = 0.28;
  let defenseAnimKind: 'block' | 'dodge' | null = null;
  let defenseAnimTime = 0;
  let defenseAnimDuration = 0.54;
  let dodgeSideSign = 1;
  let defenseRefYaw = 0;
  let smoothedYaw = 0;
  let smoothedLeanX = 0;
  let prevWorldX = startX;
  let prevWorldZ = startZ;
  let walkAnimTime = Math.random() * 0.75;
  let lastFootstepIdx = Math.floor((walkAnimTime * 8.4) / Math.PI);
  let moveGraceTimer = 0;

  // Exact world ground distance covered per full 2-step gait cycle (matches 8.4 rad/s rig walk cycle)
  const stridePerCycle = isFauna ? 0.85 : 1.43;
  const cycleAnimDuration = (Math.PI * 2) / 8.4;

  const ensureWeaponRig = (weaponId: string) => {
    let wRig = weaponCache.get(weaponId);
    if (!wRig) {
      wRig = createMicroVoxelRig(weaponId);
      const cfg = WEAPON_MOUNT_CONFIG[weaponId] ?? WEAPON_MOUNT_CONFIG.wpn_laser_pistol;
      wRig.group.scale.setScalar(cfg.scale);
      wRig.group.position.set(cfg.offset[0], cfg.offset[1], cfg.offset[2]);
      wRig.group.rotation.set(cfg.rot[0], cfg.rot[1], cfg.rot[2]);
      weaponCache.set(weaponId, wRig);
    }
    return wRig;
  };

  const syncWeaponMesh = (weaponId: string | null) => {
    if (isFauna) return;
    if (weaponId === activeWeaponId) return;
    while (weaponPivot.children.length > 0) {
      weaponPivot.remove(weaponPivot.children[0]);
    }
    activeWeaponId = weaponId;
    if (weaponId) {
      const wRig = ensureWeaponRig(weaponId);
      weaponPivot.add(wRig.group);
    }
  };

  const actor: BillboardActor = {
    id,
    objectId,
    group,
    plane: rig.group,
    shadow: undefined,
    atlas: undefined,
    material,
    x: startX,
    z: startZ,
    y: startY,
    facingYaw: 0,
    currentAngleIdx: 0,
    currentFrameRow: 0,
    animTimer: Math.random() * 6.28,
    visible: true,
    setBattleStance(inBattle: boolean, weaponId?: string | null) {
      inBattleStance = !isFauna && inBattle;
      if (!isFauna && weaponId !== undefined) {
        syncWeaponMesh(weaponId);
      }
      weaponPivot.visible = inBattleStance && Boolean(activeWeaponId);
    },
    triggerAttackAnim(kind: 'fire' | 'slash' | 'throw') {
      attackAnimKind = kind;
      attackAnimTime = 0;
      attackAnimDuration = kind === 'slash' ? 0.38 : kind === 'throw' ? 0.42 : 0.26;
    },
    triggerDefenseAnim(kind: 'block' | 'dodge', attackFromYaw?: number) {
      defenseAnimKind = kind;
      defenseAnimTime = 0;
      defenseAnimDuration = kind === 'dodge' ? 0.56 : 0.48;
      dodgeSideSign = Math.random() < 0.5 ? -1 : 1;
      defenseRefYaw = attackFromYaw !== undefined ? attackFromYaw : actor.facingYaw;
    },
    getWeaponMuzzleWorldPos(out: THREE.Vector3) {
      const sin = Math.sin(actor.facingYaw);
      const cos = Math.cos(actor.facingYaw);
      if (isFauna) {
        return out.set(actor.x + sin * 0.42, actor.y + 0.62, actor.z + cos * 0.42);
      }
      const cfg =
        (activeWeaponId && WEAPON_MOUNT_CONFIG[activeWeaponId]) ||
        WEAPON_MOUNT_CONFIG.wpn_laser_pistol;
      const [lx, ly, lz] = cfg.muzzleLocal;
      const wx = actor.x + lx * cos + lz * sin;
      const wy = actor.y + weaponBaseY + ly;
      const wz = actor.z - lx * sin + lz * cos;
      return out.set(wx, wy, wz);
    },
    updateVisual(dt, isMoving, cameraYaw, targetGroundY, onFootstep, isRunning = false, overrideIdleAnim = null) {
      const prevY = actor.y;
      actor.y = THREE.MathUtils.damp(actor.y, targetGroundY, 16, dt);

      // Measure actual horizontal ground displacement this frame to lock footsteps 1:1 with movement!
      const rawDistMoved = Math.hypot(actor.x - prevWorldX, actor.z - prevWorldZ);
      prevWorldX = actor.x;
      prevWorldZ = actor.z;
      // Ignore instant teleports (e.g. cave portal transitions > 1.5m in a single frame)
      const safeDist = rawDistMoved > 1.5 ? 0 : rawDistMoved;
      const actualSpeed = dt > 1e-4 ? safeDist / dt : 0;

      if (isMoving && actualSpeed > 0.12) {
        moveGraceTimer = 0.08;
      } else {
        moveGraceTimer = Math.max(0, moveGraceTimer - dt);
      }
      const effectiveMoving = moveGraceTimer > 0;

      // Advance walk/run phase directly from real distance covered (wider stride & higher speed cap when sprinting)
      if (effectiveMoving) {
        const activeStride = isRunning ? stridePerCycle * 1.18 : stridePerCycle;
        const speedCap = isRunning ? 7.4 : 5.2;
        const clampedDist = Math.min(safeDist, speedCap * dt);
        walkAnimTime += (clampedDist / activeStride) * cycleAnimDuration;
        const stepIdx = Math.floor((walkAnimTime * 8.4) / Math.PI);
        if (stepIdx > lastFootstepIdx) {
          lastFootstepIdx = stepIdx;
          if (onFootstep) onFootstep(stepIdx);
        }
      }

      const heightDiff = effectiveMoving ? Math.abs(targetGroundY - prevY) : 0;
      const hopOffset =
        heightDiff > 0.06 ? Math.sin(Math.min(1, heightDiff * 2) * Math.PI) * 0.08 : 0;

      // Fauna monsters do an energetic rearing hop + forward lunge when attacking
      let offsetX = 0;
      let offsetY = 0;
      let offsetZ = 0;
      let defensePitchX = 0;
      let defenseRollZ = 0;

      if (isFauna && attackAnimKind) {
        const p = Math.min(1, attackAnimTime / Math.max(0.01, attackAnimDuration));
        const wave = Math.sin(p * Math.PI);
        const lunge = wave * (attackAnimKind === 'throw' ? 0.26 : 0.34);
        offsetX += Math.sin(actor.facingYaw) * lunge;
        offsetZ += Math.cos(actor.facingYaw) * lunge;
        offsetY += wave * (attackAnimKind === 'throw' ? 0.28 : 0.14);
      }

      // Defensive reaction animation when attacked while in Guard/Bertahan stance!
      if (defenseAnimKind) {
        defenseAnimTime += dt;
        const p = Math.min(1, defenseAnimTime / Math.max(0.01, defenseAnimDuration));
        const wave = Math.sin(p * Math.PI);

        if (defenseAnimKind === 'dodge') {
          // Agile side-jump perpendicular to incoming attack!
          const perpX = Math.cos(defenseRefYaw) * dodgeSideSign;
          const perpZ = -Math.sin(defenseRefYaw) * dodgeSideSign;
          const lateral = wave * 0.92;
          offsetX += perpX * lateral;
          offsetZ += perpZ * lateral;
          offsetY += Math.pow(wave, 0.75) * 0.52;
          defenseRollZ = -dodgeSideSign * wave * 0.38;
          defensePitchX = wave * 0.12;
        } else {
          // Braced metallic block recoil + crouch + shake!
          const backX = -Math.sin(actor.facingYaw) * wave * 0.22;
          const backZ = -Math.cos(actor.facingYaw) * wave * 0.22;
          const shake = Math.sin(p * Math.PI * 6) * (1 - p) * 0.05;
          offsetX += backX + Math.cos(actor.facingYaw) * shake;
          offsetZ += backZ - Math.sin(actor.facingYaw) * shake;
          offsetY -= wave * 0.06;
          defensePitchX = -wave * 0.24;
        }

        if (defenseAnimTime >= defenseAnimDuration) {
          defenseAnimKind = null;
          defenseAnimTime = 0;
        }
      }

      actor.group.position.set(
        actor.x + offsetX,
        actor.y + hopOffset + offsetY,
        actor.z + offsetZ
      );

      // Smooth 360-degree shortest-arc yaw rotation of the live 3D low-poly model!
      let yawDelta = actor.facingYaw - smoothedYaw;
      while (yawDelta > Math.PI) yawDelta -= Math.PI * 2;
      while (yawDelta < -Math.PI) yawDelta += Math.PI * 2;
      smoothedYaw += yawDelta * Math.min(1, dt * 15);
      rig.group.rotation.y = smoothedYaw;

      // Dynamic forward sprint lean or defensive guard tilt
      const targetLeanX = effectiveMoving && isRunning && !isFauna ? 0.15 : 0;
      smoothedLeanX = THREE.MathUtils.damp(smoothedLeanX, targetLeanX, 12, dt);
      rig.group.rotation.x = smoothedLeanX + defensePitchX;
      rig.group.rotation.z = defenseRollZ;

      if (attackAnimKind) {
        attackAnimTime += dt;
        if (attackAnimTime >= attackAnimDuration) {
          attackAnimKind = null;
          attackAnimTime = 0;
        }
      }

      // Drive live 3D skeletal animation on the Gouraud polygonal rig (Animation Engine V3!)
      actor.animTimer += dt;
      let activeAnim: ObjectAnimId = 'idle';
      let animTime = actor.animTimer;

      if (effectiveMoving) {
        if (!isFauna && isRunning) {
          activeAnim = 'run';
          // Scale phase cleanly so run's 11.8 rad/s cycle locks to ground stride
          animTime = walkAnimTime * (8.4 / 11.8);
        } else {
          activeAnim = moveAnim;
          animTime = rigKind === 'bird_flying' ? actor.animTimer : walkAnimTime;
        }
      } else if (defenseAnimKind === 'block' && !isFauna) {
        activeAnim = 'battle_block';
        animTime = defenseAnimTime;
      } else if (defenseAnimKind === 'dodge' && !isFauna) {
        activeAnim = 'battle_dodge';
        animTime = defenseAnimTime;
      } else if (attackAnimKind && isFauna) {
        activeAnim = 'attack';
        animTime = attackAnimTime;
      } else if (attackAnimKind === 'fire' && !isFauna) {
        activeAnim = 'battle_fire';
        animTime = attackAnimTime;
      } else if (attackAnimKind === 'slash' && !isFauna) {
        activeAnim = 'battle_slash';
        animTime = attackAnimTime;
      } else if (attackAnimKind === 'throw' && !isFauna) {
        activeAnim = 'battle_throw';
        animTime = attackAnimTime;
      } else if (inBattleStance && !isFauna) {
        activeAnim = 'battle_aim';
      } else if (overrideIdleAnim) {
        activeAnim = overrideIdleAnim;
      } else if (!isFauna && actor.animTimer % 14 > 10.2) {
        // Subtle living world polish: idle explorers occasionally glance around
        activeAnim = 'idle_look';
      }

      rig.animate(activeAnim, animTime);

      // Animate 3D Held Weapon Pivot (Aiming, Fire Recoil Kick, Sword Slash, Overhand Throw, or Cross-Body Block!)
      weaponPivot.visible = inBattleStance && Boolean(activeWeaponId) && actor.group.visible;
      if (weaponPivot.visible) {
        let extraYaw = 0;
        let pitchKick = 0;
        let rollGuard = 0;
        let recoilBack = 0;
        let throwLiftY = 0;

        if (defenseAnimKind === 'block') {
          const p = Math.min(1, defenseAnimTime / Math.max(0.01, defenseAnimDuration));
          const wave = Math.sin(p * Math.PI);
          extraYaw = -1.1 * wave;
          pitchKick = -0.35 * wave;
          rollGuard = 0.85 * wave;
          throwLiftY = 0.14 * wave;
        } else if (attackAnimKind === 'fire') {
          const p = Math.min(1, attackAnimTime / attackAnimDuration);
          const kick = Math.sin(p * Math.PI);
          pitchKick = -0.28 * kick;
          recoilBack = -0.14 * kick;
        } else if (attackAnimKind === 'slash') {
          const p = Math.min(1, attackAnimTime / attackAnimDuration);
          const ease = 1 - Math.pow(1 - p, 2.5);
          extraYaw = 1.35 - ease * 2.7;
          pitchKick = 0.25 * Math.sin(p * Math.PI);
        } else if (attackAnimKind === 'throw') {
          const p = Math.min(1, attackAnimTime / attackAnimDuration);
          if (p > 0.38) {
            weaponPivot.visible = false;
          } else {
            const wind = p / 0.38;
            pitchKick = -0.9 + wind * 1.45;
            throwLiftY = 0.38 * Math.sin(wind * Math.PI);
            recoilBack = -0.12 + wind * 0.35;
          }
        } else if (!effectiveMoving) {
          pitchKick = Math.sin(actor.animTimer * 2.4) * 0.025;
        }

        const bobY = effectiveMoving ? Math.abs(Math.cos(walkAnimTime * 8.4)) * 0.036 : 0;
        const sin = Math.sin(smoothedYaw);
        const cos = Math.cos(smoothedYaw);
        weaponPivot.position.set(
          sin * recoilBack,
          weaponBaseY + bobY + throwLiftY,
          cos * recoilBack
        );
        weaponPivot.rotation.set(pitchKick, smoothedYaw + extraYaw, rollGuard);
      }

      const relYaw = actor.facingYaw - cameraYaw;
      actor.currentAngleIdx =
        ((Math.round(relYaw / (Math.PI / 4)) % ATLAS_COLS) + ATLAS_COLS) % ATLAS_COLS;
    },
    setEnvironmentTint(tintColor: THREE.Color) {
      material.color.copy(tintColor);
      for (let i = 0; i < tintableMats.length; i++) {
        tintableMats[i].color.copy(tintColor);
      }
    },
    dispose() {
      rig.dispose();
      weaponCache.forEach((w) => w.dispose());
      weaponCache.clear();
      material.dispose();
    },
  };

  return actor;
}
