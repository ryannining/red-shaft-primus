// =========================================================================
// RED SHAFT: PRIMUS — TURN-BASED TACTICAL BATTLE & MARS SAGA SQUAD SYSTEM
// =========================================================================

export type WeaponKind = 'melee' | 'ranged' | 'throw';

export type AttributeKey =
  | 'might'
  | 'agility'
  | 'stamina'
  | 'wisdom'
  | 'education'
  | 'charisma';

export type SkillKey =
  | 'handgun'
  | 'rifle'
  | 'blade'
  | 'heavy'
  | 'medical'
  | 'tech'
  | 'administ'
  | 'street';

export type AiDoctrine = 'aggressive' | 'balanced' | 'support';

export interface WeaponDef {
  id: string;
  objectId: string;
  category: 'weapon';
  kind: WeaponKind;
  skillReq: SkillKey;
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  damageMin: number;
  damageMax: number;
  range: number; // world tiles
  apCost: number;
  accuracy: number; // base hit % (0..100)
  aoeRadius: number; // 0 = single target, >0 = explosion splash radius
  energyCost: number;
  critChance: number; // %
  stunChance: number; // %
  vfxColor: number;
  projectileStyle?: 'laser' | 'rocket' | 'rock' | 'grenade';
}

export interface ConsumableDef {
  id: string;
  objectId: string;
  category: 'item';
  nameId: string;
  nameEn: string;
  descriptionId: string;
  descriptionEn: string;
  apCost: number;
  healHp: number;
  restoreEnergy: number;
  bonusAp: number;
  curesStun: boolean;
  scalesWithMedical: boolean;
}

export type BattleItemDef = WeaponDef | ConsumableDef;

export interface InventorySlot {
  itemId: string;
  qty: number;
}

export interface SquadMemberState {
  /** Stable runtime id. Recruits get dynamic ids like `recruit_scout_1`. */
  id: string;
  objectId: string;
  name: string;
  roleId: string;
  roleEn: string;
  sex: 'M' | 'F';
  age: number;
  credits: number;
  isProtagonist: boolean;
  aiDoctrine: AiDoctrine;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  exp: number;
  totalExp: number;
  stunnedTurns: number;
  defending?: boolean;
  attributes: Record<AttributeKey, number>; // 1..20 scale (Mars Saga)
  skills: Record<SkillKey, number>; // 0..10 scale
  equippedWeaponId: string;
  inventory: InventorySlot[];
  /** Live screen-space position for the overhead healthbar (updated by the 3D viewport each frame). */
  sx?: number;
  sy?: number;
  svisible?: boolean;
}

export interface BattleEnemyState {
  uid: string;
  objectId: string;
  nameId: string;
  nameEn: string;
  roleId: string;
  roleEn: string;
  hp: number;
  maxHp: number;
  ap: number;
  maxAp: number;
  weaponId: string;
  agility: number;
  might: number;
  skillLevel: number;
  x: number;
  z: number;
  homeX: number;
  homeZ: number;
  facingYaw: number;
  stunnedTurns: number;
  alive: boolean;
  /** Live screen-space position for the overhead healthbar (updated by the 3D viewport each frame). */
  sx?: number;
  sy?: number;
  svisible?: boolean;
}

export interface BattleLogEntry {
  id: string;
  text: string;
  tone: 'player' | 'ally' | 'enemy' | 'heal' | 'system';
}

export interface BattleUnitTurnRef {
  side: 'squad' | 'enemy';
  id: string;
  label: string;
}

export const ATTRIBUTE_LABELS: Record<AttributeKey, { id: string; en: string }> = {
  might: { id: 'MIGHT (Tenaga)', en: 'MIGHT' },
  agility: { id: 'AGILITY (Lincah)', en: 'AGILITY' },
  stamina: { id: 'STAMINA (Tahan)', en: 'STAMINA' },
  wisdom: { id: 'WISDOM (Taktik)', en: 'WISDOM' },
  education: { id: 'EDUCATION (Ilmu)', en: 'EDUCATION' },
  charisma: { id: 'CHARISMA (Karisma)', en: 'CHARISMA' },
};

export const SKILL_LABELS: Record<SkillKey, { id: string; en: string }> = {
  handgun: { id: 'MENEMBAK PISTOL', en: 'HANDGUN' },
  rifle: { id: 'MENEMBAK SENAPAN', en: 'RIFLE' },
  blade: { id: 'PEDANG / MELEE', en: 'BLADE' },
  heavy: { id: 'MELEMPAR / BERAT', en: 'THROW / HEAVY' },
  medical: { id: 'MEDIS', en: 'MEDICAL' },
  tech: { id: 'TEKNIK', en: 'TECH' },
  administ: { id: 'ADMINIST', en: 'ADMINIST' },
  street: { id: 'SURVIVAL', en: 'STREET' },
};

// =========================================================================
// WEAPONS & ITEMS REGISTRY (MATCHED 1:1 WITH OBJECT_DATABASE)
// =========================================================================
export const UNARMED_FISTS: WeaponDef = {
  id: 'wpn_fists',
  objectId: 'chr_miner_yellow',
  category: 'weapon',
  kind: 'melee',
  skillReq: 'blade',
  nameId: 'Tinju EVA (Tanpa Senjata)',
  nameEn: 'EVA Fists (Unarmed)',
  descriptionId: 'Serangan jarak dekat standar saat tidak memegang senjata.',
  descriptionEn: 'Standard close-quarters strike when unarmed.',
  damageMin: 6,
  damageMax: 10,
  range: 1.75,
  apCost: 2,
  accuracy: 84,
  aoeRadius: 0,
  energyCost: 0,
  critChance: 6,
  stunChance: 0,
  vfxColor: 0xfbbf24,
};

export const WEAPON_LIST: WeaponDef[] = [
  {
    id: 'wpn_laser_pistol',
    objectId: 'wpn_laser_pistol',
    category: 'weapon',
    kind: 'ranged',
    skillReq: 'handgun',
    nameId: 'Pistol Laser Mk-II',
    nameEn: 'Mk-II Laser Pistol',
    descriptionId: 'Senjata jarak jauh ringan dengan biaya AP rendah dan akurasi tinggi.',
    descriptionEn: 'Fast sidearm laser pistol with low AP cost and reliable mid-range accuracy.',
    damageMin: 13,
    damageMax: 20,
    range: 7.5,
    apCost: 2,
    accuracy: 86,
    aoeRadius: 0,
    energyCost: 2,
    critChance: 12,
    stunChance: 0,
    vfxColor: 0xef4444,
  },
  {
    id: 'wpn_plasma_rifle',
    objectId: 'wpn_plasma_rifle',
    category: 'weapon',
    kind: 'ranged',
    skillReq: 'rifle',
    nameId: 'Senapan Pulsa Mars',
    nameEn: 'Mars Pulse Rifle',
    descriptionId: 'Senapan jarak jauh presisi tinggi dengan damage besar dan jangkauan 11 petak.',
    descriptionEn: 'High-impact precision pulse rifle effective up to 11 tiles.',
    damageMin: 20,
    damageMax: 30,
    range: 11.0,
    apCost: 3,
    accuracy: 83,
    aoeRadius: 0,
    energyCost: 4,
    critChance: 16,
    stunChance: 0,
    vfxColor: 0x38bdf8,
  },
  {
    id: 'wpn_rocket_launcher',
    objectId: 'wpn_rocket_launcher',
    category: 'weapon',
    kind: 'ranged',
    skillReq: 'heavy',
    nameId: 'Peluncur Roket Mikro',
    nameEn: 'Micro-Rocket Launcher',
    descriptionId: 'Senjata berat peledak area (AoE 2.8 petak) yang menghantam musuh bergerombol.',
    descriptionEn: 'Heavy explosive ordnance with 2.8-tile splash radius that devastates enemy packs.',
    damageMin: 28,
    damageMax: 42,
    range: 9.5,
    apCost: 4,
    accuracy: 78,
    aoeRadius: 2.8,
    energyCost: 6,
    critChance: 10,
    stunChance: 25,
    vfxColor: 0xf97316,
  },
  {
    id: 'wpn_electric_sword',
    objectId: 'wpn_electric_sword',
    category: 'weapon',
    kind: 'melee',
    skillReq: 'blade',
    nameId: 'Pedang Listrik Arkus',
    nameEn: 'Arc Electric Sword',
    descriptionId: 'Senjata melee berbilah plasma tegangan tinggi dengan peluang Stun 35%.',
    descriptionEn: 'High-voltage melee energy sabre dealing heavy damage with 35% shock stun chance.',
    damageMin: 24,
    damageMax: 35,
    range: 2.1,
    apCost: 2,
    accuracy: 92,
    aoeRadius: 0,
    energyCost: 2,
    critChance: 20,
    stunChance: 35,
    vfxColor: 0x22d3ee,
  },
  {
    id: 'wpn_thrown_rock',
    objectId: 'wpn_thrown_rock',
    category: 'weapon',
    kind: 'throw',
    skillReq: 'heavy',
    nameId: 'Lempar Batu Mars',
    nameEn: 'Hurled Mars Rock',
    descriptionId: 'Aksi melempar bongkahan batu Mars secara melengkung tanpa energi; kerusakan mengikuti MIGHT & berpeluang Stun 15%.',
    descriptionEn: 'Lobbed Mars boulder in a high arc with zero energy cost; damage scales with MIGHT and has 15% Stun chance.',
    damageMin: 14,
    damageMax: 22,
    range: 6.5,
    apCost: 2,
    accuracy: 82,
    aoeRadius: 0,
    energyCost: 0,
    critChance: 10,
    stunChance: 15,
    vfxColor: 0xc26938,
    projectileStyle: 'rock',
  },
  {
    id: 'wpn_frag_grenade',
    objectId: 'wpn_frag_grenade',
    category: 'weapon',
    kind: 'throw',
    skillReq: 'heavy',
    nameId: 'Granat Lempar Mars',
    nameEn: 'Mars Frag Grenade',
    descriptionId: 'Aksi melempar granat peledak area (AoE 2.4 petak) dengan lintasan melengkung untuk membubarkan musuh.',
    descriptionEn: 'Thrown explosive grenade arcing over cover with a 2.4-tile blast radius.',
    damageMin: 22,
    damageMax: 34,
    range: 6.5,
    apCost: 3,
    accuracy: 80,
    aoeRadius: 2.4,
    energyCost: 0,
    critChance: 12,
    stunChance: 20,
    vfxColor: 0xf97316,
    projectileStyle: 'grenade',
  },
];

export const CONSUMABLE_LIST: ConsumableDef[] = [
  {
    id: 'itm_mars_bread',
    objectId: 'itm_mars_bread',
    category: 'item',
    nameId: 'Roti Ransum Mars',
    nameEn: 'Mars Ration Bread',
    descriptionId: 'Memulihkan +24 HP secara cepat di luar maupun saat pertempuran.',
    descriptionEn: 'Restores +24 HP quickly in the field or during combat.',
    apCost: 2,
    healHp: 24,
    restoreEnergy: 5,
    bonusAp: 0,
    curesStun: false,
    scalesWithMedical: false,
  },
  {
    id: 'itm_medicine',
    objectId: 'itm_medicine',
    category: 'item',
    nameId: 'Obat Medis Lapangan',
    nameEn: 'Field Medicine Kit',
    descriptionId: 'Memulihkan +45 HP (+5 HP per level skill Medical) & menghilangkan Stun.',
    descriptionEn: 'Restores +45 HP (+5 HP per Medical skill level) and clears Stun.',
    apCost: 2,
    healHp: 45,
    restoreEnergy: 0,
    bonusAp: 0,
    curesStun: true,
    scalesWithMedical: true,
  },
  {
    id: 'itm_stim_pack',
    objectId: 'itm_stim_pack',
    category: 'item',
    nameId: 'Injektor Stim Adrenalin',
    nameEn: 'Adrenaline Stim Injector',
    descriptionId: 'Memulihkan +18 HP dan langsung menambah +3 AP pada giliran ini.',
    descriptionEn: 'Restores +18 HP and grants +3 immediate bonus Action Points this turn.',
    apCost: 1,
    healHp: 18,
    restoreEnergy: 0,
    bonusAp: 3,
    curesStun: true,
    scalesWithMedical: false,
  },
  {
    id: 'itm_power_cell',
    objectId: 'itm_power_cell',
    category: 'item',
    nameId: 'Sel Daya Silika',
    nameEn: 'Silica Power Cell',
    descriptionId: 'Mengisi ulang +35 Wh daya baterai setelan EVA & senjata energi.',
    descriptionEn: 'Recharges +35 Wh EVA suit battery and energy weapons.',
    apCost: 1,
    healHp: 0,
    restoreEnergy: 35,
    bonusAp: 0,
    curesStun: false,
    scalesWithMedical: false,
  },
];

export const BATTLE_ITEMS: Record<string, BattleItemDef> = Object.fromEntries(
  [...WEAPON_LIST, ...CONSUMABLE_LIST].map((item) => [item.id, item])
);

export function getWeaponDef(id: string): WeaponDef {
  const found = BATTLE_ITEMS[id];
  if (found && found.category === 'weapon') return found;
  return UNARMED_FISTS;
}

export function getBattleItemDef(id: string): BattleItemDef | undefined {
  return BATTLE_ITEMS[id];
}

// =========================================================================
// INITIAL MARS SAGA-INSPIRED SQUAD ROSTER
// =========================================================================
export const DEFAULT_PLAYER_OBJECT_ID = 'chr_miner_yellow';
export const DEFAULT_PLAYER_NAME = 'TOM VANCE';

/** Default skill set for the main character (used by the character customization page). */
export const PROTAGONIST_DEFAULT_SKILLS: Record<SkillKey, number> = {
  handgun: 5,
  rifle: 3,
  blade: 4,
  heavy: 2,
  medical: 2,
  tech: 3,
  administ: 4,
  street: 3,
};

export interface InitialSquadOptions {
  /** Main character display name (defaults to DEFAULT_PLAYER_NAME). */
  playerName?: string;
  /** Main character 3D model id (defaults to DEFAULT_PLAYER_OBJECT_ID). */
  playerObjectId?: string;
  /** Skill overrides applied to the main character. Skills stay untouched unless explicitly provided. */
  playerSkills?: Partial<Record<SkillKey, number>>;
  /**
   * ObjectId rekan awal (maks 2, urutan Maren→Lee). [] / kosong = mulai SOLO.
   * Model diganti sesuai tema; nama & stat template tetap.
   */
  companionObjectIds?: string[];
}

export function createInitialSquad(opts?: InitialSquadOptions): SquadMemberState[] {
  const playerSkills: Record<SkillKey, number> = {
    ...PROTAGONIST_DEFAULT_SKILLS,
    ...(opts?.playerSkills ?? {}),
  };
  const squad: SquadMemberState[] = [
    {
      id: 'player',
      objectId: opts?.playerObjectId ?? DEFAULT_PLAYER_OBJECT_ID,
      name: opts?.playerName?.trim() || DEFAULT_PLAYER_NAME,
      roleId: 'Komandan Regu (Player)',
      roleEn: 'Squad Leader (Player)',
      sex: 'M',
      age: 24,
      credits: 500,
      isProtagonist: true,
      aiDoctrine: 'balanced',
      hp: 105,
      maxHp: 105,
      ap: 6,
      maxAp: 6,
      exp: 160,
      totalExp: 160,
      stunnedTurns: 0,
      attributes: {
        might: 13,
        agility: 14,
        stamina: 13,
        wisdom: 12,
        education: 11,
        charisma: 14,
      },
      skills: playerSkills,
      equippedWeaponId: 'wpn_laser_pistol',
      inventory: [
        { itemId: 'wpn_laser_pistol', qty: 1 },
        { itemId: 'wpn_electric_sword', qty: 1 },
        { itemId: 'wpn_thrown_rock', qty: 1 },
        { itemId: 'wpn_frag_grenade', qty: 1 },
        { itemId: 'itm_mars_bread', qty: 2 },
        { itemId: 'itm_medicine', qty: 1 },
      ],
    },
    {
      id: 'maren',
      objectId: 'chr_hooded_scav',
      name: 'MAREN REYES',
      roleId: 'Penyerbu & Senjata Berat (AI)',
      roleEn: 'Vanguard & Heavy Arms (AI)',
      sex: 'F',
      age: 28,
      credits: 240,
      isProtagonist: false,
      aiDoctrine: 'aggressive',
      hp: 115,
      maxHp: 115,
      ap: 6,
      maxAp: 6,
      exp: 140,
      totalExp: 140,
      stunnedTurns: 0,
      attributes: {
        might: 16,
        agility: 12,
        stamina: 16,
        wisdom: 10,
        education: 9,
        charisma: 10,
      },
      skills: {
        handgun: 2,
        rifle: 6,
        blade: 6,
        heavy: 5,
        medical: 1,
        tech: 3,
        administ: 1,
        street: 6,
      },
      equippedWeaponId: 'wpn_plasma_rifle',
      inventory: [
        { itemId: 'wpn_plasma_rifle', qty: 1 },
        { itemId: 'itm_mars_bread', qty: 2 },
      ],
    },
    {
      id: 'hana',
      objectId: 'chr_trooper_blue',
      name: 'HANA SATO',
      roleId: 'Medis Taktis & Penembak (AI)',
      roleEn: 'Tactical Medic & Marksman (AI)',
      sex: 'F',
      age: 26,
      credits: 320,
      isProtagonist: false,
      aiDoctrine: 'support',
      hp: 95,
      maxHp: 95,
      ap: 6,
      maxAp: 6,
      exp: 140,
      totalExp: 140,
      stunnedTurns: 0,
      attributes: {
        might: 10,
        agility: 16,
        stamina: 12,
        wisdom: 16,
        education: 17,
        charisma: 13,
      },
      skills: {
        handgun: 6,
        rifle: 4,
        blade: 2,
        heavy: 1,
        medical: 7,
        tech: 6,
        administ: 4,
        street: 2,
      },
      equippedWeaponId: 'wpn_laser_pistol',
      inventory: [
        { itemId: 'wpn_laser_pistol', qty: 1 },
        { itemId: 'itm_medicine', qty: 2 },
        { itemId: 'itm_stim_pack', qty: 1 },
      ],
    },
  ];
  // themed/solo: override model rekan; [] = mulai sendirian (hanya protagonis).
  const companions = opts?.companionObjectIds;
  if (companions) {
    const extra = companions.slice(0, 2);
    const player = squad[0];
    const kept = squad.slice(1, 1 + extra.length).map((m, i) => ({ ...m, objectId: extra[i] ?? m.objectId }));
    return [player, ...kept];
  }
  return squad;
}

// =========================================================================
// INVENTORY HELPERS (PURE IMMUTABLE UPDATES)
// =========================================================================
export function addItemToMember(
  squad: SquadMemberState[],
  memberId: SquadMemberState['id'],
  itemId: string,
  qty = 1
): SquadMemberState[] {
  return squad.map((m) => {
    if (m.id !== memberId) return m;
    const existing = m.inventory.find((s) => s.itemId === itemId);
    const nextInv = existing
      ? m.inventory.map((s) => (s.itemId === itemId ? { ...s, qty: s.qty + qty } : s))
      : [...m.inventory, { itemId, qty }];
    return { ...m, inventory: nextInv };
  });
}

export function removeItemFromMember(
  squad: SquadMemberState[],
  memberId: SquadMemberState['id'],
  itemId: string,
  qty = 1
): SquadMemberState[] {
  return squad.map((m) => {
    if (m.id !== memberId) return m;
    const nextInv = m.inventory
      .map((s) => (s.itemId === itemId ? { ...s, qty: s.qty - qty } : s))
      .filter((s) => s.qty > 0);
    let nextEquipped = m.equippedWeaponId;
    if (nextEquipped === itemId && !nextInv.some((s) => s.itemId === itemId)) {
      const fallbackWeapon = nextInv.find((s) => BATTLE_ITEMS[s.itemId]?.category === 'weapon');
      nextEquipped = fallbackWeapon ? fallbackWeapon.itemId : UNARMED_FISTS.id;
    }
    return { ...m, inventory: nextInv, equippedWeaponId: nextEquipped };
  });
}

export function transferItemBetweenMembers(
  squad: SquadMemberState[],
  fromId: SquadMemberState['id'],
  toId: SquadMemberState['id'],
  itemId: string
): SquadMemberState[] {
  if (fromId === toId) return squad;
  const removed = removeItemFromMember(squad, fromId, itemId, 1);
  return addItemToMember(removed, toId, itemId, 1);
}

// =========================================================================
// COMBAT FORMULAS & ENEMY TEST PACK GENERATOR
// =========================================================================
export function computeHealAmount(item: ConsumableDef, medicalSkill: number): number {
  if (item.healHp <= 0) return 0;
  return item.scalesWithMedical ? item.healHp + medicalSkill * 5 : item.healHp;
}

export function computeAttackPreview(
  might: number,
  skillLevel: number,
  weapon: WeaponDef,
  dist: number,
  targetAgility = 11
): { minDmg: number; maxDmg: number; hitChance: number; inRange: boolean } {
  const inRange = dist <= weapon.range + 0.35;
  const statBonus =
    weapon.kind === 'melee'
      ? Math.round((might - 10) * 0.8 + skillLevel * 1.6)
      : weapon.kind === 'throw'
      ? Math.round((might - 10) * 0.75 + skillLevel * 1.3)
      : Math.round(skillLevel * 1.4);
  const minDmg = Math.max(3, weapon.damageMin + statBonus);
  const maxDmg = Math.max(minDmg + 2, weapon.damageMax + statBonus);
  const rangePenalty =
    (weapon.kind === 'ranged' || weapon.kind === 'throw') && dist > weapon.range * 0.72 ? 8 : 0;
  const rawAcc = weapon.accuracy + skillLevel * 2 - Math.max(0, targetAgility - 10) - rangePenalty;
  const hitChance = Math.min(98, Math.max(35, Math.round(rawAcc)));
  return { minDmg, maxDmg, hitChance, inRange };
}

export function rollAttackOutcome(
  might: number,
  skillLevel: number,
  weapon: WeaponDef,
  dist: number,
  targetAgility = 11
): { hit: boolean; crit: boolean; damage: number; stunned: boolean; hitChance: number } {
  const preview = computeAttackPreview(might, skillLevel, weapon, dist, targetAgility);
  const roll = Math.random() * 100;
  if (roll > preview.hitChance) {
    return { hit: false, crit: false, damage: 0, stunned: false, hitChance: preview.hitChance };
  }
  const baseDmg =
    preview.minDmg + Math.floor(Math.random() * (preview.maxDmg - preview.minDmg + 1));
  const crit = Math.random() * 100 < weapon.critChance + skillLevel * 1.5;
  const damage = crit ? Math.round(baseDmg * 1.5) : baseDmg;
  const stunned = weapon.stunChance > 0 && Math.random() * 100 < weapon.stunChance;
  return { hit: true, crit, damage, stunned, hitChance: preview.hitChance };
}

export function createTestEnemyPack(anchorX: number, anchorZ: number): BattleEnemyState[] {  return [
    {
      uid: 'enm_raider_1',
      objectId: 'chr_desert_scout',
      nameId: 'Perompak Gurun #1',
      nameEn: 'Dune Raider #1',
      roleId: 'Penembak Laser',
      roleEn: 'Laser Skirmisher',
      hp: 62,
      maxHp: 62,
      ap: 5,
      maxAp: 5,
      weaponId: 'wpn_laser_pistol',
      agility: 13,
      might: 11,
      skillLevel: 3,
      x: Math.round(anchorX + 6),
      z: Math.round(anchorZ - 2),
      homeX: Math.round(anchorX + 6),
      homeZ: Math.round(anchorZ - 2),
      facingYaw: -Math.PI * 0.5,
      stunnedTurns: 0,
      alive: true,
    },
    {
      uid: 'enm_bruiser_1',
      objectId: 'chr_exo_heavy',
      nameId: 'Exo-Penyerbu Berat',
      nameEn: 'Heavy Exo-Bruiser',
      roleId: 'Petarung Melee',
      roleEn: 'Shock Melee',
      hp: 96,
      maxHp: 96,
      ap: 5,
      maxAp: 5,
      weaponId: 'wpn_electric_sword',
      agility: 9,
      might: 15,
      skillLevel: 4,
      x: Math.round(anchorX + 5),
      z: Math.round(anchorZ + 1),
      homeX: Math.round(anchorX + 5),
      homeZ: Math.round(anchorZ + 1),
      facingYaw: -Math.PI * 0.5,
      stunnedTurns: 0,
      alive: true,
    },
    {
      uid: 'enm_sniper_1',
      objectId: 'chr_cave_neon',
      nameId: 'Penembak Gua Neon',
      nameEn: 'Cavern Pulse Gunner',
      roleId: 'Senapan Pulsa',
      roleEn: 'Pulse Rifleman',
      hp: 68,
      maxHp: 68,
      ap: 5,
      maxAp: 5,
      weaponId: 'wpn_plasma_rifle',
      agility: 14,
      might: 10,
      skillLevel: 4,
      x: Math.round(anchorX + 8),
      z: Math.round(anchorZ + 2),
      homeX: Math.round(anchorX + 8),
      homeZ: Math.round(anchorZ + 2),
      facingYaw: -Math.PI * 0.5,
      stunnedTurns: 0,
      alive: true,
    },
    {
      uid: 'enm_viper_1',
      objectId: 'fau_mars_lizard',
      nameId: 'Monster Kadal Pelempar Batu',
      nameEn: 'Mars Rock-Hurler Beast',
      roleId: 'Monster Pelempar Batu',
      roleEn: 'Rock-Hurling Monster',
      hp: 58,
      maxHp: 58,
      ap: 6,
      maxAp: 6,
      weaponId: 'wpn_thrown_rock',
      agility: 14,
      might: 15,
      skillLevel: 3,
      x: Math.round(anchorX + 5),
      z: Math.round(anchorZ - 3),
      homeX: Math.round(anchorX + 5),
      homeZ: Math.round(anchorZ - 3),
      facingYaw: -Math.PI * 0.5,
      stunnedTurns: 0,
      alive: true,
    },
  ];
}

// =========================================================================
// MISSION & WORLD PACK GENERATORS
// =========================================================================
let worldEnemySeq = 0;
let missionEnemySeq = 0;

interface PackMemberSpec {
  objectId: string;
  nameId: string;
  nameEn: string;
  hp: number;
  weaponId: string;
  agility: number;
  might: number;
}

/** Light roaming roster — early-game credit farming (loot system drops 25-70 CR each). */
const SMALL_PACK_ROSTER: PackMemberSpec[] = [
  { objectId: 'fau_mars_lizard', nameId: 'Kadal Buas Mars', nameEn: 'Feral Mars Lizard', hp: 38, weaponId: 'wpn_thrown_rock', agility: 14, might: 12 },
  { objectId: 'fau_mars_wolf', nameId: 'Serigala Gurun', nameEn: 'Dune Wolf', hp: 44, weaponId: 'wpn_thrown_rock', agility: 15, might: 13 },
  { objectId: 'chr_desert_scout', nameId: 'Pengintai Preman', nameEn: 'Rogue Scout', hp: 42, weaponId: 'wpn_laser_pistol', agility: 12, might: 10 },
  { objectId: 'chr_cave_neon', nameId: 'Penjarah Neon', nameEn: 'Neon Marauder', hp: 40, weaponId: 'wpn_laser_pistol', agility: 13, might: 11 },
];

function buildEnemyFromSpec(
  uid: string,
  spec: PackMemberSpec,
  x: number,
  z: number
): BattleEnemyState {
  return {
    uid,
    objectId: spec.objectId,
    nameId: spec.nameId,
    nameEn: spec.nameEn,
    roleId: 'Musuh Dunia Terbuka',
    roleEn: 'Open-World Hostile',
    hp: spec.hp,
    maxHp: spec.hp,
    ap: 5,
    maxAp: 5,
    weaponId: spec.weaponId,
    agility: spec.agility,
    might: spec.might,
    skillLevel: 2,
    x,
    z,
    homeX: x,
    homeZ: z,
    facingYaw: Math.random() * Math.PI * 2,
    stunnedTurns: 0,
    alive: true,
  };
}

/** 2-3 light hostiles roaming the dunes — the early-money loop. */
export function createSmallEnemyPack(anchorX: number, anchorZ: number): BattleEnemyState[] {
  const seq = (worldEnemySeq += 1);
  const count = 2 + Math.floor(Math.random() * 2);
  const pack: BattleEnemyState[] = [];
  for (let i = 0; i < count; i++) {
    const spec = SMALL_PACK_ROSTER[Math.floor(Math.random() * SMALL_PACK_ROSTER.length)];
    pack.push(
      buildEnemyFromSpec(
        `world_${seq}_${i}`,
        spec,
        Math.round(anchorX + (Math.random() - 0.5) * 3),
        Math.round(anchorZ + (Math.random() - 0.5) * 3)
      )
    );
  }
  return pack;
}

/**
 * Enemies for an accepted mission objective (boss = 1 tough unit, pack = targetCount).
 * uids are prefixed `mis_<missionId>_` so kills can be attributed back to the mission.
 * `names` overrides the display names (AI-generated bosses).
 */
export function createMissionEnemyPack(
  missionId: string,
  targetObjectId: string,
  count: number,
  isBoss: boolean,
  anchorX: number,
  anchorZ: number,
  names?: { nameId: string; nameEn: string },
  difficulty?: number
): BattleEnemyState[] {
  const diff = Math.max(1, Math.min(5, Math.round(difficulty ?? 3)));
  const spec = SMALL_PACK_ROSTER.find((s) => s.objectId === targetObjectId);
  const pack: BattleEnemyState[] = [];
  const safeCount = Math.max(1, Math.min(5, count));
  const spawnSeq = (missionEnemySeq += 1); // uid selalu unik walau misi sama di-spawn ulang
  for (let i = 0; i < safeCount; i++) {
    const fallback: PackMemberSpec = isBoss
      ? {
          objectId: targetObjectId,
          nameId: names?.nameId ?? 'Boss Misi',
          nameEn: names?.nameEn ?? 'Mission Boss',
          hp: 80 + diff * 50, // diff1 130 · diff3 230 · diff5 330
          weaponId: 'wpn_laser_pistol',
          agility: 10 + diff,
          might: 10 + diff * 1.5,
        }
      : {
          objectId: targetObjectId,
          nameId: names?.nameId ?? 'Musuh Misi',
          nameEn: names?.nameEn ?? 'Mission Hostile',
          hp: 40 + diff * 10,
          weaponId: 'wpn_thrown_rock',
          agility: 10 + Math.ceil(diff / 2),
          might: 9 + diff,
        };
    const base = spec && !isBoss ? { ...fallback, hp: spec.hp } : fallback;
    const enemy = buildEnemyFromSpec(
      `mis_${missionId}_${spawnSeq}_${i}`,
      { ...base, objectId: targetObjectId },
      Math.round(anchorX + (Math.random() - 0.5) * 2.5),
      Math.round(anchorZ + (Math.random() - 0.5) * 2.5)
    );
    enemy.skillLevel = Math.max(1, Math.round(1 + diff / 1.6));
    pack.push(enemy);
  }
  return pack;
}
