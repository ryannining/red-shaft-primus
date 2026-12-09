import { AttributeKey, SkillKey, SquadMemberState, WeaponDef } from './battleSystem';
import { OBJECT_DATABASE } from './voxelObjectCatalog';

// ============================================================================
// COLONY FACILITIES: WEAPON SHOP, FOOD & MEDS SHOP, BLUEPRINT SHOP, TRAINING
// ============================================================================
export type ColonyFacilityKind =
  | 'weapon_shop'
  | 'supply_shop'
  | 'blueprint_shop'
  | 'training_hall'
  | 'bar';

export interface ColonyFacilityDef {
  kind: ColonyFacilityKind;
  buildingKey: string;
  nameId: string;
  nameEn: string;
  shortLabelId: string;
  shortLabelEn: string;
  keeperNameId: string;
  keeperNameEn: string;
  keeperObjectId: string;
  greetingId: string;
  greetingEn: string;
  accentHex: string;
  x: number;
  z: number;
}

export const COLONY_BUILDING_FACILITIES: Record<string, ColonyFacilityDef> = {
  colony_bldg_0: {
    kind: 'weapon_shop',
    buildingKey: 'colony_bldg_0',
    nameId: 'Toko Senjata "Arsenal Primus"',
    nameEn: '"Primus Arsenal" Weapon Shop',
    shortLabelId: 'Toko Senjata',
    shortLabelEn: 'Weapon Shop',
    keeperNameId: 'Komandan Vance-K (Penjual Senjata)',
    keeperNameEn: 'Quartermaster Kael (Arms Dealer)',
    keeperObjectId: 'chr_trooper_blue',
    greetingId: 'Butuh daya tembak lebih besar di gurun Mars? Pilih senjata atau jual perlengkapan lamamu di sini.',
    greetingEn: 'Need stronger firepower out in the Mars wastes? Stock up or trade in surplus weapons here.',
    accentHex: '#f59e0b',
    x: 7.2,
    z: 7.2,
  },
  colony_bldg_3: {
    kind: 'supply_shop',
    buildingKey: 'colony_bldg_3',
    nameId: 'Toko Makanan & Obat "Apotek Bio-Primus"',
    nameEn: '"Bio-Primus" Food & Meds Shop',
    shortLabelId: 'Makanan & Obat',
    shortLabelEn: 'Food & Meds',
    keeperNameId: 'Dr. Lin (Apoteker & Ransum)',
    keeperNameEn: 'Dr. Lin (Medbay & Rations)',
    keeperObjectId: 'chr_eva_white',
    greetingId: 'Stok roti ransum segar, obat medis lapangan, stim adrenalin, dan sel daya tersedia. Kami juga melayani pemulihan cepat regu.',
    greetingEn: 'Fresh Mars rations, field medkits, adrenaline stims, and power cells in stock. Emergency squad patching also available.',
    accentHex: '#10b981',
    x: 17.5,
    z: 16.5,
  },
  colony_bldg_5: {
    kind: 'blueprint_shop',
    buildingKey: 'colony_bldg_5',
    nameId: 'Toko Blueprint "Arsip Skema Primus"',
    nameEn: '"Primus Schematics" Blueprint Shop',
    shortLabelId: 'Toko Blueprint',
    shortLabelEn: 'Blueprint Shop',
    keeperNameId: 'Arsitek Ardi (Arsiparis Skema)',
    keeperNameEn: 'Architect Ardi (Blueprint Broker)',
    keeperObjectId: 'chr_worker_vest',
    greetingId: 'Beli blueprint resmi koloni agar timmu bisa merakit senjata dan obat sendiri dari bahan rongsokan Mars.',
    greetingEn: 'Purchase official colony blueprints so your squad can assemble weapons and medkits from salvaged Mars parts.',
    accentHex: '#38bdf8',
    x: 5.5,
    z: 0.5,
  },
  colony_bldg_2: {
    kind: 'training_hall',
    buildingKey: 'colony_bldg_2',
    nameId: 'Pusat Latihan "Akademi Tempur Primus"',
    nameEn: '"Primus Combat Academy" Training Hall',
    shortLabelId: 'Pusat Latihan',
    shortLabelEn: 'Training Hall',
    keeperNameId: 'Sersan Raka (Instruktur Tempur)',
    keeperNameEn: 'Sgt. Raka (Combat Instructor)',
    keeperObjectId: 'chr_exo_heavy',
    greetingId: 'Pengalaman tempur (EXP) saja tidak cukup tanpa disiplin! Bayar biaya simulasi dan gunakan EXP-mu untuk menaikkan stat menembak, melempar, hingga bertahan.',
    greetingEn: 'Combat EXP needs proper drills! Pay the simulator fee and invest earned EXP to upgrade shooting, throwing, defense, and survival stats.',
    accentHex: '#f97316',
    x: 21.5,
    z: 5.5,
  },
  colony_bldg_1: {
    kind: 'bar',
    buildingKey: 'colony_bldg_1',
    nameId: 'Bar "Red Dust Saloon"',
    nameEn: '"Red Dust Saloon" Bar',
    shortLabelId: 'Bar',
    shortLabelEn: 'Bar',
    keeperNameId: 'Bartender Juno',
    keeperNameEn: 'Bartender Juno',
    keeperObjectId: 'chr_desert_scout',
    greetingId: 'Roti ransum hangat, stimulan, dan P3K buat penambang Mars. Duduk sebentar atau borong bekal!',
    greetingEn: 'Warm rations, stims, and field meds for Mars prospectors. Stock up before heading into the dunes!',
    accentHex: '#10b981',
    x: 1.2,
    z: 16.5,
  },
  colony_bldg_4: {
    kind: 'blueprint_shop',
    buildingKey: 'colony_bldg_4',
    nameId: 'Lab Blueprint & Riset Agronomi',
    nameEn: 'Agronomy Research Blueprint Lab',
    shortLabelId: 'Toko Blueprint',
    shortLabelEn: 'Blueprint Shop',
    keeperNameId: 'Peneliti Sera',
    keeperNameEn: 'Researcher Sera',
    keeperObjectId: 'chr_eva_white',
    greetingId: 'Kami menyimpan salinan skema fabrikasi koloni. Silakan cek blueprint yang belum terbuka.',
    greetingEn: 'We maintain fabrication schematics for colony crews. Check which blueprints you still need.',
    accentHex: '#38bdf8',
    x: 16.8,
    z: 2.5,
  },
  colony_bldg_6: {
    kind: 'weapon_shop',
    buildingKey: 'colony_bldg_6',
    nameId: 'Hanggar Senjata Berat Primus',
    nameEn: 'Primus Heavy Arms Hangar',
    shortLabelId: 'Toko Senjata',
    shortLabelEn: 'Weapon Shop',
    keeperNameId: 'Teknisi Gudang Daro',
    keeperNameEn: 'Armorer Daro',
    keeperObjectId: 'chr_exo_heavy',
    greetingId: 'Peluncur roket, granat, dan senjata laser terkalibrasi penuh. Siap pakai di medan berat!',
    greetingEn: 'Rocket launchers, frag grenades, and calibrated laser arms ready for heavy frontier duty.',
    accentHex: '#f59e0b',
    x: 4.0,
    z: 22.0,
  },
  colony_bldg_11: {
    kind: 'weapon_shop',
    buildingKey: 'colony_bldg_11',
    nameId: 'Gudang Senjata Pos Relay Timur',
    nameEn: 'East Relay Outpost Armory',
    shortLabelId: 'Toko Senjata',
    shortLabelEn: 'Weapon Shop',
    keeperNameId: 'Penjaga Pos Relay',
    keeperNameEn: 'Relay Quartermaster',
    keeperObjectId: 'chr_trooper_blue',
    greetingId: 'Pos perbatasan selalu butuh cadangan amunisi dan senjata. Ambil yang kamu butuhkan.',
    greetingEn: 'Frontier relay armory is open for authorized expedition squads.',
    accentHex: '#f59e0b',
    x: 75.5,
    z: 5.4,
  },
  colony_bldg_12: {
    kind: 'supply_shop',
    buildingKey: 'colony_bldg_12',
    nameId: 'Kantin & Medis Pos Relay Timur',
    nameEn: 'East Relay Supply & Medbay',
    shortLabelId: 'Makanan & Obat',
    shortLabelEn: 'Food & Meds',
    keeperNameId: 'Petugas Medis Pos',
    keeperNameEn: 'Relay Field Medic',
    keeperObjectId: 'chr_eva_white',
    greetingId: 'Istirahat sejenak sebelum masuk ke Gua Timur. Ransum dan obat darurat tersedia.',
    greetingEn: 'Patch up before descending into the East Shaft Mine. Rations and medkits available.',
    accentHex: '#10b981',
    x: 83.2,
    z: 5.8,
  },
};

/** The Bar facility where the player recruits & dismisses squad members (for a fee). */
export const BAR_FACILITY: ColonyFacilityDef = {
  kind: 'bar',
  buildingKey: 'colony_bldg_bar',
  nameId: 'Bar "Red Dust Saloon"',
  nameEn: '"Red Dust Saloon" Bar',
  shortLabelId: 'Bar',
  shortLabelEn: 'Bar',
  keeperNameId: 'Bartender Juno',
  keeperNameEn: 'Bartender Juno',
  keeperObjectId: 'chr_desert_scout',
  greetingId: 'Cari anggota regu baru? Bujuk pendatang di bar ini — tentu saja dengan upah. Atau berhentikan anggota yang tak lagi berguna.',
  greetingEn: 'Looking for a new squadmate? Sweet-talk the patrons at this bar — for a price. Or let go of anyone who no longer pulls their weight.',
  accentHex: '#f59e0b',
  x: 0,
  z: 0,
};

/** True when a (custom-placed) building should act as the recruit Bar. */
export function isBarBuilding(objectId: string): boolean {
  const meta = OBJECT_DATABASE.find((m) => m.id === objectId);
  if (!meta) return false;
  return /bar/i.test(meta.nameId) || /bar/i.test(meta.nameEn);
}

export const PRIMARY_COLONY_FACILITIES: ColonyFacilityDef[] = [
  COLONY_BUILDING_FACILITIES.colony_bldg_0,
  COLONY_BUILDING_FACILITIES.colony_bldg_3,
  COLONY_BUILDING_FACILITIES.colony_bldg_5,
  COLONY_BUILDING_FACILITIES.colony_bldg_2,
  BAR_FACILITY,
];

export function getFacilityForBuilding(buildingKey: string): ColonyFacilityDef | null {
  if (buildingKey === BAR_FACILITY.buildingKey) return BAR_FACILITY;
  return COLONY_BUILDING_FACILITIES[buildingKey] ?? null;
}

// ============================================================================
// BALANCED SHOP PRICES (WEAPONS & FOOD/MEDS)
// ============================================================================
export interface ShopCatalogEntry {
  itemId: string;
  price: number;
  tagId: string;
  tagEn: string;
}

export const WEAPON_SHOP_CATALOG: ShopCatalogEntry[] = [
  { itemId: 'wpn_thrown_rock', price: 20, tagId: 'Lempar · 0 Energi', tagEn: 'Throw · 0 Energy' },
  { itemId: 'wpn_frag_grenade', price: 95, tagId: 'Peledak AoE', tagEn: 'AoE Explosive' },
  { itemId: 'wpn_laser_pistol', price: 160, tagId: 'Pistol Cepat', tagEn: 'Fast Sidearm' },
  { itemId: 'wpn_electric_sword', price: 260, tagId: 'Melee + Stun', tagEn: 'Melee + Stun' },
  { itemId: 'wpn_plasma_rifle', price: 340, tagId: 'Senapan Jauh', tagEn: 'Long-Range Rifle' },
  { itemId: 'wpn_rocket_launcher', price: 580, tagId: 'Berat AoE Besar', tagEn: 'Heavy AoE' },
];

export const SUPPLY_SHOP_CATALOG: ShopCatalogEntry[] = [
  { itemId: 'itm_mars_bread', price: 35, tagId: 'Makanan (+24 HP)', tagEn: 'Food (+24 HP)' },
  { itemId: 'itm_power_cell', price: 55, tagId: 'Baterai (+35 Wh)', tagEn: 'Battery (+35 Wh)' },
  { itemId: 'itm_medicine', price: 85, tagId: 'Obat (+45 HP · Anti-Stun)', tagEn: 'Meds (+45 HP · Cure)' },
  { itemId: 'itm_stim_pack', price: 140, tagId: 'Stim (+18 HP · +3 AP)', tagEn: 'Stim (+18 HP · +3 AP)' },
];

export const CLINIC_FULL_HEAL_COST = 40;

const ALL_PRICE_MAP: Record<string, number> = Object.fromEntries(
  [...WEAPON_SHOP_CATALOG, ...SUPPLY_SHOP_CATALOG].map((e) => [e.itemId, e.price])
);

export function getItemSellPrice(itemId: string): number {
  const buy = ALL_PRICE_MAP[itemId] ?? 40;
  return Math.max(8, Math.round(buy * 0.5));
}

// ============================================================================
// TRAINING HALL COURSES (CREDITS + EXP THRESHOLD PROGRESSION)
// ============================================================================
export interface TrainingCourseDef {
  id: string;
  targetType: 'skill' | 'attribute';
  skillKey?: SkillKey;
  attributeKey?: AttributeKey;
  nameId: string;
  nameEn: string;
  categoryId: string;
  categoryEn: string;
  benefitId: string;
  benefitEn: string;
  accentHex: string;
  maxLevel: number;
}

export const TRAINING_COURSES: TrainingCourseDef[] = [
  {
    id: 'train_handgun',
    targetType: 'skill',
    skillKey: 'handgun',
    nameId: 'Latihan Menembak Pistol',
    nameEn: 'Handgun Marksmanship',
    categoryId: 'MENEMBAK',
    categoryEn: 'SHOOTING',
    benefitId: '+2% Akurasi, +1.4 Damage & +1.5% Crit untuk Pistol Laser',
    benefitEn: '+2% Accuracy, +1.4 Damage & +1.5% Crit with Laser Pistols',
    accentHex: '#f59e0b',
    maxLevel: 10,
  },
  {
    id: 'train_rifle',
    targetType: 'skill',
    skillKey: 'rifle',
    nameId: 'Latihan Menembak Senapan',
    nameEn: 'Pulse Rifle Drills',
    categoryId: 'MENEMBAK',
    categoryEn: 'SHOOTING',
    benefitId: '+2% Akurasi, +1.4 Damage & +1.5% Crit untuk Senapan Pulsa',
    benefitEn: '+2% Accuracy, +1.4 Damage & +1.5% Crit with Pulse Rifles',
    accentHex: '#38bdf8',
    maxLevel: 10,
  },
  {
    id: 'train_heavy',
    targetType: 'skill',
    skillKey: 'heavy',
    nameId: 'Latihan Melempar & Berat',
    nameEn: 'Throwing & Heavy Ordnance',
    categoryId: 'MELEMPAR',
    categoryEn: 'THROWING',
    benefitId: '+2% Akurasi & +1.3 Damage untuk Lempar Batu, Granat & Roket',
    benefitEn: '+2% Accuracy & +1.3 Damage for Thrown Rocks, Grenades & Rockets',
    accentHex: '#f97316',
    maxLevel: 10,
  },
  {
    id: 'train_stamina',
    targetType: 'attribute',
    attributeKey: 'stamina',
    nameId: 'Latihan Bertahan & Fisik',
    nameEn: 'Defense & Endurance',
    categoryId: 'BERTAHAN',
    categoryEn: 'DEFENSE',
    benefitId: '+1 Stamina, +8 Max HP permanen & peredaman damage Bertahan lebih kuat',
    benefitEn: '+1 Stamina, +8 permanent Max HP & stronger Defend damage reduction',
    accentHex: '#10b981',
    maxLevel: 20,
  },
  {
    id: 'train_agility',
    targetType: 'attribute',
    attributeKey: 'agility',
    nameId: 'Latihan Refleks & Menghindar',
    nameEn: 'Evasion & Reflexes',
    categoryId: 'BERTAHAN',
    categoryEn: 'DEFENSE',
    benefitId: '+1 Agility — menurunkan peluang tembakan & serangan musuh mengenai dirimu',
    benefitEn: '+1 Agility — reduces enemy hit chance against you in combat',
    accentHex: '#22d3ee',
    maxLevel: 20,
  },
  {
    id: 'train_blade',
    targetType: 'skill',
    skillKey: 'blade',
    nameId: 'Latihan Pedang & Duel Dekat',
    nameEn: 'Arc Blade & CQC',
    categoryId: 'JARAK DEKAT',
    categoryEn: 'MELEE',
    benefitId: '+1.6 Damage, +2% Akurasi & +1.5% Crit untuk Pedang Listrik & Melee',
    benefitEn: '+1.6 Damage, +2% Accuracy & +1.5% Crit with Electric Swords & Melee',
    accentHex: '#a855f7',
    maxLevel: 10,
  },
  {
    id: 'train_might',
    targetType: 'attribute',
    attributeKey: 'might',
    nameId: 'Latihan Tenaga Gravitasi',
    nameEn: 'Heavy Gravity Strength',
    categoryId: 'FISIK',
    categoryEn: 'STRENGTH',
    benefitId: '+1 Might — menambah daya hantam lemparan batu, granat & pedang',
    benefitEn: '+1 Might — boosts melee strikes and thrown weapon power',
    accentHex: '#ef4444',
    maxLevel: 20,
  },
  {
    id: 'train_medical',
    targetType: 'skill',
    skillKey: 'medical',
    nameId: 'Latihan Medis Tempur',
    nameEn: 'Field Trauma Training',
    categoryId: 'DUKUNGAN',
    categoryEn: 'SUPPORT',
    benefitId: '+5 HP penyembuhan tambahan setiap memakai Obat Medis Lapangan',
    benefitEn: '+5 bonus HP healed whenever using Field Medicine Kits',
    accentHex: '#34d399',
    maxLevel: 10,
  },
  {
    id: 'train_tech',
    targetType: 'skill',
    skillKey: 'tech',
    nameId: 'Latihan Teknik & Kalibrasi',
    nameEn: 'Systems & Tech Mastery',
    categoryId: 'TEKNIS',
    categoryEn: 'TECH',
    benefitId: '+1 Tech — meningkatkan penguasaan perangkat & sistem koloni',
    benefitEn: '+1 Tech — improves equipment calibration and technical mastery',
    accentHex: '#60a5fa',
    maxLevel: 10,
  },
];

export interface TrainingRequirementStatus {
  currentLevel: number;
  nextLevel: number;
  maxLevel: number;
  isMaxed: boolean;
  reqExp: number;
  costCredits: number;
  memberExp: number;
  canAffordExp: boolean;
  canAffordCredits: boolean;
  canTrain: boolean;
}

export function getTrainingRequirement(
  member: SquadMemberState,
  course: TrainingCourseDef,
  availableCredits: number
): TrainingRequirementStatus {
  const currentLevel =
    course.targetType === 'skill' && course.skillKey
      ? member.skills[course.skillKey] ?? 0
      : course.attributeKey
      ? member.attributes[course.attributeKey] ?? 10
      : 0;
  const isMaxed = currentLevel >= course.maxLevel;
  const nextLevel = Math.min(course.maxLevel, currentLevel + 1);

  let reqExp: number;
  let costCredits: number;
  if (course.targetType === 'skill') {
    reqExp = 55 + currentLevel * 45;
    costCredits = 60 + currentLevel * 40;
  } else {
    const tier = Math.max(0, currentLevel - 9);
    reqExp = 80 + tier * 40;
    costCredits = 85 + tier * 35;
  }

  const memberExp = member.exp ?? 0;
  const canAffordExp = memberExp >= reqExp;
  const canAffordCredits = availableCredits >= costCredits;

  return {
    currentLevel,
    nextLevel,
    maxLevel: course.maxLevel,
    isMaxed,
    reqExp,
    costCredits,
    memberExp,
    canAffordExp,
    canAffordCredits,
    canTrain: !isMaxed && canAffordExp && canAffordCredits,
  };
}

export function applyTrainingCourse(
  squad: SquadMemberState[],
  memberId: SquadMemberState['id'],
  courseId: string
): { nextSquad: SquadMemberState[]; costCredits: number; reqExp: number; newLevel: number } | null {
  const course = TRAINING_COURSES.find((c) => c.id === courseId);
  const member = squad.find((m) => m.id === memberId);
  if (!course || !member) return null;
  const credits = squad[0]?.credits ?? 0;
  const req = getTrainingRequirement(member, course, credits);
  if (!req.canTrain) return null;

  const nextSquad = squad.map((m, idx) => {
    let updated = m;
    if (idx === 0) {
      updated = { ...updated, credits: Math.max(0, updated.credits - req.costCredits) };
    }
    if (m.id === memberId) {
      const nextExp = Math.max(0, (updated.exp ?? 0) - req.reqExp);
      if (course.targetType === 'skill' && course.skillKey) {
        updated = {
          ...updated,
          exp: nextExp,
          skills: {
            ...updated.skills,
            [course.skillKey]: req.nextLevel,
          },
        };
      } else if (course.attributeKey) {
        const bonusHp = course.attributeKey === 'stamina' ? 8 : 0;
        updated = {
          ...updated,
          exp: nextExp,
          maxHp: updated.maxHp + bonusHp,
          hp: Math.min(updated.maxHp + bonusHp, updated.hp + bonusHp),
          attributes: {
            ...updated.attributes,
            [course.attributeKey]: req.nextLevel,
          },
        };
      }
    }
    return updated;
  });

  return {
    nextSquad,
    costCredits: req.costCredits,
    reqExp: req.reqExp,
    newLevel: req.nextLevel,
  };
}

// ============================================================================
// BAR — RECRUIT & DISMISS SQUAD MEMBERS (PAID IN CREDITS)
// ============================================================================
export interface RecruitCandidate {
  /** Stable candidate id (also used as the recruited member's squad id). */
  id: string;
  objectId: string;
  name: string;
  roleId: string;
  roleEn: string;
  sex: 'M' | 'F';
  age: number;
  /** Hire cost in credits, paid from the squad leader's wallet. */
  hireCost: number;
  hp: number;
  ap: number;
  attributes: Record<AttributeKey, number>;
  skills: Record<SkillKey, number>;
  equippedWeaponId: string;
  aiDoctrine: 'aggressive' | 'balanced' | 'support';
  blurbId: string;
  blurbEn: string;
}

export const RECRUIT_CANDIDATES: RecruitCandidate[] = [
  {
    id: 'recruit_scout',
    objectId: 'chr_desert_scout',
    name: 'KAI MERCER',
    roleId: 'Pemandu Gurun (AI)',
    roleEn: 'Desert Scout (AI)',
    sex: 'M',
    age: 31,
    hireCost: 320,
    hp: 100,
    ap: 6,
    attributes: {
      might: 11,
      agility: 16,
      stamina: 12,
      wisdom: 13,
      education: 12,
      charisma: 12,
    },
    skills: {
      handgun: 6,
      rifle: 4,
      blade: 3,
      heavy: 1,
      medical: 2,
      tech: 4,
      administ: 2,
      street: 7,
    },
    equippedWeaponId: 'wpn_laser_pistol',
    aiDoctrine: 'balanced',
    blurbId: 'Penjelajah gurun veteran. Lincah, mata tajam, dan tahu setiap jalur selat.',
    blurbEn: 'Veteran dune scout. Nimble, sharp-eyed, and knows every ridge path.',
  },
  {
    id: 'recruit_tech',
    objectId: 'chr_worker_vest',
    name: 'RIO OKAFOR',
    roleId: 'Teknisi Lapangan (AI)',
    roleEn: 'Field Technician (AI)',
    sex: 'M',
    age: 35,
    hireCost: 380,
    hp: 95,
    ap: 6,
    attributes: {
      might: 10,
      agility: 11,
      stamina: 14,
      wisdom: 15,
      education: 16,
      charisma: 11,
    },
    skills: {
      handgun: 3,
      rifle: 3,
      blade: 2,
      heavy: 2,
      medical: 3,
      tech: 8,
      administ: 6,
      street: 4,
    },
    equippedWeaponId: 'wpn_laser_pistol',
    aiDoctrine: 'support',
    blurbId: 'Teknisi koloni. Memperbaiki peralatan dan mendukung regu dari baris belakang.',
    blurbEn: 'Colony technician. Fixes gear and backs the squad from the rear.',
  },
  {
    id: 'recruit_heavy',
    objectId: 'chr_exo_heavy',
    name: 'BRUNA VOLK',
    roleId: 'Infanteri Berat (AI)',
    roleEn: 'Heavy Infantry (AI)',
    sex: 'F',
    age: 29,
    hireCost: 520,
    hp: 130,
    ap: 5,
    attributes: {
      might: 18,
      agility: 9,
      stamina: 18,
      wisdom: 10,
      education: 10,
      charisma: 9,
    },
    skills: {
      handgun: 3,
      rifle: 5,
      blade: 4,
      heavy: 8,
      medical: 1,
      tech: 2,
      administ: 2,
      street: 3,
    },
    equippedWeaponId: 'wpn_rocket_launcher',
    aiDoctrine: 'aggressive',
    blurbId: 'Tentara eksoskeleton. Lambat, tapi membawa senjata berat dan HP besar.',
    blurbEn: 'Exoskeleton trooper. Slow, but packs heavy weapons and big HP.',
  },
  {
    id: 'recruit_medic',
    objectId: 'chr_eva_white',
    name: 'DR. LENA VOSS',
    roleId: 'Medis Lapangan (AI)',
    roleEn: 'Field Medic (AI)',
    sex: 'F',
    age: 33,
    hireCost: 440,
    hp: 88,
    ap: 6,
    attributes: {
      might: 9,
      agility: 13,
      stamina: 12,
      wisdom: 16,
      education: 17,
      charisma: 15,
    },
    skills: {
      handgun: 4,
      rifle: 2,
      blade: 2,
      heavy: 1,
      medical: 9,
      tech: 5,
      administ: 5,
      street: 3,
    },
    equippedWeaponId: 'wpn_laser_pistol',
    aiDoctrine: 'support',
    blurbId: 'Dokter lapangan. Menyembuhkan regu dan stabilkan terluka di tengah pertempuran.',
    blurbEn: 'Field doctor. Heals the squad and stabilizes the wounded mid-fight.',
  },
];

/** Build a full SquadMemberState from a Bar recruit candidate. */
export function createRecruitFromCandidate(
  candidate: RecruitCandidate,
  weaponDef: WeaponDef | undefined
): SquadMemberState {
  const inventory: SquadMemberState['inventory'] = [];
  if (candidate.equippedWeaponId) {
    inventory.push({ itemId: candidate.equippedWeaponId, qty: 1 });
  }
  return {
    id: candidate.id as SquadMemberState['id'],
    objectId: candidate.objectId,
    name: candidate.name,
    roleId: candidate.roleId,
    roleEn: candidate.roleEn,
    sex: candidate.sex,
    age: candidate.age,
    credits: 0,
    isProtagonist: false,
    aiDoctrine: candidate.aiDoctrine,
    hp: candidate.hp,
    maxHp: candidate.hp,
    ap: candidate.ap,
    maxAp: candidate.ap,
    exp: 0,
    totalExp: 0,
    stunnedTurns: 0,
    attributes: { ...candidate.attributes },
    skills: { ...candidate.skills },
    equippedWeaponId: candidate.equippedWeaponId,
    inventory,
  };
}
