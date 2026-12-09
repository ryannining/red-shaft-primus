import * as THREE from 'three';
import {
  EmissiveAnimSpec,
  EmissiveAnimTrack,
  ObjectAnimId,
  RIG_KIND_SPECS,
  RigKind,
  animateBipedSkeleton,
  animateBirdFlyingSkeleton,
  animateBirdGroundSkeleton,
  animateInsectHexapodSkeleton,
  animateQuadrupedSkeleton,
  animateReptileSkeleton,
  animateSerpentSkeleton,
  animateVegetationRig,
  createAnimatedEmissiveMaterial,
  evaluateEmissiveIntensity,
  updateEmissiveTracks,
} from './animationEngineV3';
import {
  blueprintToMeta,
  buildCustomMicroVoxelRig,
  ensureCustomBlueprintsLoaded,
  getAllCustomBlueprints,
  getCustomBlueprint,
  subscribeCustomBlueprints,
} from './customVoxelRegistry';
import { registerCustomBlueprint } from './customVoxelRegistry';
import { listThemePacks, subscribeThemeStore } from './themePacks';
import { invalidateBakedThumbnail } from './objectThumbnailBaker';
import {
  PolyBuildResult,
  PolyMeshBuilder,
  createRigGouraudMaterials,
  shadeHex,
} from './gouraudPolyEngine';

export type { ObjectAnimId, RigKind } from './animationEngineV3';
export type ObjectCategory = 'character' | 'fauna' | 'building' | 'flora' | 'rock' | 'weapon' | 'item';

export interface GameObjectMeta {
  id: string;
  category: ObjectCategory;
  rigKind?: RigKind;
  hasAnimatedLights?: boolean;
  nameId: string;
  nameEn: string;
  biome: 'colony' | 'dunes' | 'cave' | 'all';
  animations: ObjectAnimId[];
  angles: number;
  voxelScale: number;
  approxVoxels: number; // Stores approximate triangle count for low-poly Gouraud models
  occluder?: boolean;
  descriptionId: string;
  descriptionEn: string;
}

/** Legacy interface retained for backward compatibility with external JSON helpers. */
export interface RawVoxel {
  x: number;
  y: number;
  z: number;
  color: number;
  emissive?: boolean;
  glass?: boolean;
}

export interface MicroVoxelRig {
  id: string;
  group: THREE.Group;
  /** Triangle / polygon count of the low-poly Gouraud rig */
  voxelCount: number;
  animate: (anim: ObjectAnimId, time: number) => void;
  setFadeOpacity?: (opacity: number) => void;
  /** Optional right-hand attachment socket on articulated humanoid rigs for live 3D weapons */
  weaponMount?: THREE.Object3D;
  /** Optional head/torso root for live tinting or look-at */
  bodyPivot?: THREE.Object3D;
  dispose: () => void;
}

export const OBJECT_DATABASE: GameObjectMeta[] = [
  // --- CHARACTERS (8 — V3 15-Bone Biped Full Moveset & Animated Emissives) ---
  {
    id: 'chr_miner_yellow',
    category: 'character',
    rigKind: 'biped',
    hasAnimatedLights: true,
    nameId: 'Penambang EVA Kuning',
    nameEn: 'Yellow Hazmat Miner',
    biome: 'all',
    animations: [...RIG_KIND_SPECS.biped.animations],
    angles: 360,
    voxelScale: 1.0,
    approxVoxels: 1620,
    descriptionId: 'Protagonis pekerja tambang Mars V3 (rig 15-tulang) dengan setelan EVA kuning-oranye, gerak lengkap (jalan, lari, jongkok, lompat, idle bervariasi), dan indikator helm berpendar.',
    descriptionEn: 'V3 15-bone Mars miner in sculpted yellow-orange EVA suit with full bipedal moveset (walk, sprint, crouch, jump, varied idles) and pulsing helmet telemetry.',
  },
  {
    id: 'chr_eva_white',
    category: 'character',
    rigKind: 'biped',
    hasAnimatedLights: true,
    nameId: 'Astronot EVA Putih',
    nameEn: 'White EVA Astronaut',
    biome: 'all',
    animations: [...RIG_KIND_SPECS.biped.animations],
    angles: 360,
    voxelScale: 1.0,
    approxVoxels: 1660,
    descriptionId: 'Setelan penjelajah permukaan bertekanan tinggi V3 (rig 15-tulang) dengan helm visor emas melengkung, panel dada kontrol berdenyut, dan tangki oksigen ganda.',
    descriptionEn: 'V3 15-bone pressurized EVA suit with curved gold visor dome, pulsing chest telemetry module, and dual life-support tanks.',
  },
  {
    id: 'chr_hooded_scav',
    category: 'character',
    rigKind: 'biped',
    hasAnimatedLights: true,
    nameId: 'Maren · Pengintai Berkerudung',
    nameEn: 'Maren · Hooded Scavenger',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.biped.animations],
    angles: 360,
    voxelScale: 1.0,
    approxVoxels: 1580,
    descriptionId: 'Kru pengebor & pemulung padang pasir V3 (rig 15-tulang) berkerudung coklat dengan syal leher lengkung, selang respirator debu, dan ransel lapangan.',
    descriptionEn: 'V3 15-bone desert driller and scavenger in sculpted brown hood, draped neck scarf, dual-canister dust respirator, and beveled field pack.',
  },
  {
    id: 'chr_trooper_blue',
    category: 'character',
    rigKind: 'biped',
    hasAnimatedLights: true,
    nameId: 'Hana · Keamanan Koloni',
    nameEn: 'Hana · Colony Security',
    biome: 'colony',
    animations: [...RIG_KIND_SPECS.biped.animations],
    angles: 360,
    voxelScale: 1.0,
    approxVoxels: 1680,
    descriptionId: 'Petugas keamanan Primus V3 (rig 15-tulang) dengan helm taktis visor cyan berdenyut, zirah dada ber-bevel, pelindung bahu taktis, dan gerakan tempur lengkap.',
    descriptionEn: 'V3 15-bone Primus security officer with pulsing cyan tactical visor, beveled chest armor, articulated shoulder pauldrons, and full combat moveset.',
  },
  {
    id: 'chr_worker_vest',
    category: 'character',
    rigKind: 'biped',
    hasAnimatedLights: false,
    nameId: 'Teknisi Rompi Koloni',
    nameEn: 'Colony Utility Worker',
    biome: 'colony',
    animations: [...RIG_KIND_SPECS.biped.animations],
    angles: 360,
    voxelScale: 1.0,
    approxVoxels: 1540,
    descriptionId: 'Pekerja sipil koloni V3 (rig 15-tulang) dengan rambut lancip bergaya retro, kacamata kerja di dahi, rompi jingga ber-harness, dan celana kargo khaki.',
    descriptionEn: 'V3 15-bone civilian colony technician with faceted spiky hair, forehead work goggles, beveled orange utility vest, and cargo trousers.',
  },
  {
    id: 'chr_desert_scout',
    category: 'character',
    rigKind: 'biped',
    hasAnimatedLights: true,
    nameId: 'Pengintai Gurun Pasir',
    nameEn: 'Desert Tactical Scout',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.biped.animations],
    angles: 360,
    voxelScale: 1.0,
    approxVoxels: 1640,
    descriptionId: 'Unit pemetaan bukit pasir V3 (rig 15-tulang) berzirah krem-gurun dengan tali dada taktis, kantong amunisi ber-bevel, dan helm visor amber berpendar.',
    descriptionEn: 'V3 15-bone dune recon specialist in desert-tan tactical armor with curved chest harness, beveled utility pouches, and glowing amber recon visor.',
  },
  {
    id: 'chr_exo_heavy',
    category: 'character',
    rigKind: 'biped',
    hasAnimatedLights: true,
    nameId: 'Penambang Exo Berat',
    nameEn: 'Heavy Exo-Miner',
    biome: 'cave',
    animations: [...RIG_KIND_SPECS.biped.animations],
    angles: 360,
    voxelScale: 1.0,
    approxVoxels: 1840,
    descriptionId: 'Rangka eksoskeleton baja abu-abu V3 (rig 15-tulang) beraksen jingga dengan pipa roll-cage hidraulik lengkung dan visor LED status berkedip.',
    descriptionEn: 'V3 15-bone reinforced heavy mining exoskeleton with curved hydraulic roll-cage arches, breather hoses, and pulsing status visor.',
  },
  {
    id: 'chr_cave_neon',
    category: 'character',
    rigKind: 'biped',
    hasAnimatedLights: true,
    nameId: 'Penyelidik Gua Neon',
    nameEn: 'Deep-Cave Neon Explorer',
    biome: 'cave',
    animations: [...RIG_KIND_SPECS.biped.animations],
    angles: 360,
    voxelScale: 1.0,
    approxVoxels: 1690,
    descriptionId: 'Setelan penjelajah gua gelap V3 (rig 15-tulang) bertabur jalur lampu neon cyan berkedip-flicker elektrik, lampu kepala berdaya tinggi, dan tali harness menyala.',
    descriptionEn: 'V3 15-bone dark cavern exploration suit lined with flickering electric-cyan neon telemetry strips and beveled headlamp.',
  },

  // --- FAUNA (7 — V3 Multi-Kind Articulated Wildlife: Reptile, Bird, Quadruped, Serpent, Hexapod!) ---
  {
    id: 'fau_blink_beetle',
    category: 'fauna',
    rigKind: 'insect_hexapod',
    hasAnimatedLights: true,
    nameId: 'Kumbang Punggung Berkedip Mars',
    nameEn: 'Mars Blink-Back Beetle',
    biome: 'all',
    animations: [...RIG_KIND_SPECS.insect_hexapod.animations],
    angles: 360,
    voxelScale: 0.036,
    approxVoxels: 380,
    descriptionId: 'Serangga eksotis Mars berkaki 6 dengan langkah tripod bergantian, antena bergetar, serta 5 kapsul bioluminesen di punggung yang berkedip, bergelombang, dan berkelap-kelip acak.',
    descriptionEn: 'Six-legged Mars scarab with alternating tripod gait, twitching antennae, and 5 staggered bioluminescent dorsal pods that blink, wave, and flicker independently.',
  },
  {
    id: 'fau_mars_wolf',
    category: 'fauna',
    rigKind: 'quadruped',
    hasAnimatedLights: true,
    nameId: 'Serigala Gurun Mars',
    nameEn: 'Mars Dune Wolf',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.quadruped.animations],
    angles: 360,
    voxelScale: 0.04,
    approxVoxels: 360,
    descriptionId: 'Predator berkaki 4 berbulu baja-terakota dengan 4 tungkai artikulasi penuh (jalan trot & lari gallop), ekor mengibas, serta mata amber berpendar tajam.',
    descriptionEn: 'Four-legged slate-and-rust Martian predator with full quadruped trot/gallop articulation, wagging brush tail, and pulsing amber eyes.',
  },
  {
    id: 'fau_sky_hawk',
    category: 'fauna',
    rigKind: 'bird_flying',
    hasAnimatedLights: true,
    nameId: 'Elang Debu Mars',
    nameEn: 'Mars Dust Hawk',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.bird_flying.animations],
    angles: 360,
    voxelScale: 0.038,
    approxVoxels: 310,
    descriptionId: 'Burung pemangsa berbulu oker-arang yang melayang mengitari langit koloni dengan kepakan sayap artikulasi penuh, manuver menukik, dan mata pemburu berpendar.',
    descriptionEn: 'Ochre-and-charcoal Martian raptor soaring above colony skies with articulated flapping wings, dive tuck pose, and luminous predator eyes.',
  },
  {
    id: 'fau_mars_lizard',
    category: 'fauna',
    rigKind: 'reptile',
    hasAnimatedLights: true,
    nameId: 'Kadal Terakota Mars',
    nameEn: 'Mars Terracotta Lizard',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.reptile.animations],
    angles: 360,
    voxelScale: 0.036,
    approxVoxels: 260,
    descriptionId: 'Reptil padang pasir merah-jingga V3 dengan 4 kaki melata artikulasi, liukan tubuh huruf-S, dan mata amber berpendar.',
    descriptionEn: 'V3 terracotta desert reptile with 4 articulated sprawling legs, S-curve spine crawl, and glowing amber eyes.',
  },
  {
    id: 'fau_desert_quail',
    category: 'fauna',
    rigKind: 'bird_ground',
    hasAnimatedLights: false,
    nameId: 'Puyuh Gurun Mars',
    nameEn: 'Desert Quail',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.bird_ground.animations],
    angles: 360,
    voxelScale: 0.035,
    approxVoxels: 240,
    descriptionId: 'Burung darat mungil V3 yang bisa berjalan mengangguk-angguk, mematuk tanah mencari biji kaktus, berlari, dan melompat mengepakkan sayap.',
    descriptionEn: 'V3 ground-dwelling desert quail with articulated legs & wings supporting bobbing walk, foraging peck, sprint, and flutter-hop.',
  },
  {
    id: 'fau_cave_mouse',
    category: 'fauna',
    rigKind: 'quadruped',
    hasAnimatedLights: true,
    nameId: 'Tikus Gua Bertelinga Lebar',
    nameEn: 'Big-Ear Cave Mouse',
    biome: 'cave',
    animations: [...RIG_KIND_SPECS.quadruped.animations],
    angles: 360,
    voxelScale: 0.034,
    approxVoxels: 230,
    descriptionId: 'Pengerat gua V3 berkaki 4 artikulasi dengan telinga radar lebar, ekor panjang mengayun, dan mata biru sian berkedip.',
    descriptionEn: 'V3 articulated quadruped cavern rodent with oversized radar ears, swaying pink tail, and blinking cyan eyes.',
  },
  {
    id: 'fau_mars_cobra',
    category: 'fauna',
    rigKind: 'serpent',
    hasAnimatedLights: true,
    nameId: 'Ular Belang Ngarai',
    nameEn: 'Banded Canyon Cobra',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.serpent.animations],
    angles: 360,
    voxelScale: 0.035,
    approxVoxels: 270,
    descriptionId: 'Ular kobra belang hitam-jingga V3 dengan ruas tulang belakang melata sinusoidal (seg1-seg3 + ekor), tudung melebar, dan mata predator berkedip.',
    descriptionEn: 'V3 banded canyon cobra with multi-segment sinusoidal slithering spine, flared hood, striking lunge, and flickering predator eyes.',
  },

  // --- BUILDINGS & VEHICLES (7 — Animated Strobe Beacons, Flickering Neon & Pulsing Windows) ---
  {
    id: 'bld_hab_dome',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Kubah Habitat Geodesik',
    nameEn: 'Geodesic Habitat Dome',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 4,
    voxelScale: 0.145,
    approxVoxels: 360,
    occluder: true,
    descriptionId: 'Kubah hunian putih geodesik V3 dengan 2 pintu airlock, jendela biru berdenyut, dan suar penerbangan strobo berkedip di puncak antena.',
    descriptionEn: 'V3 white geodesic living dome with dual airlocks, pulsing cyan viewports, and strobing amber roof aviation beacon.',
  },
  {
    id: 'bld_greenhouse',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Rumah Kaca Hidroponik',
    nameEn: 'Hydroponics Greenhouse',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 4,
    voxelScale: 0.145,
    approxVoxels: 320,
    occluder: true,
    descriptionId: 'Bangunan kaca poligonal transparan berkerangka baja berisi deretan tanaman hijau segar dengan lampu tumbuh UV berdenyut.',
    descriptionEn: 'Translucent faceted glass conservatory housing terraced green crops with gently pulsing UV grow-bay lighting.',
  },
  {
    id: 'bld_refinery',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Kilang Air & Oksigen',
    nameEn: 'Water & O2 Refinery',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 4,
    voxelScale: 0.145,
    approxVoxels: 360,
    occluder: true,
    descriptionId: 'Kompleks tangki silinder biru, reaktor industri, lampu cerobong strobo berkedip, dan ruang kontrol menyala.',
    descriptionEn: 'Industrial processing hub with twin blue storage silos, strobing chimney hazard beacon, and pulsing control bay.',
  },
  {
    id: 'bld_rover_hangar',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Hanggar Rover & Menara Radar',
    nameEn: 'Rover Hangar & Comms Tower',
    biome: 'colony',
    animations: ['work', 'pulse', 'static'],
    angles: 4,
    voxelScale: 0.145,
    approxVoxels: 390,
    occluder: true,
    descriptionId: 'Garasi kendaraan tambang berlengkung kuning-abu lengkap dengan menara parabola berputar dan lampu peringatan gerbang berkedip.',
    descriptionEn: 'Heavy grey-and-yellow vehicle bay with rotating radar dish and blinking overhead bay warning lights.',
  },
  {
    id: 'bld_colony_hub',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Kios Pusat & Kafe Primus',
    nameEn: 'Primus Plaza Hub & Cafe',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 4,
    voxelScale: 0.135,
    approxVoxels: 310,
    occluder: true,
    descriptionId: 'Bangunan pusat simpang empat koloni dengan papan neon sian berkelap-kelip retro (flicker), lampu kafe hangat, dan kanopi bergaris.',
    descriptionEn: 'Central crossroads outpost featuring a retro flickering cyan neon sign, warm glowing cafe counter, and louvered awning.',
  },
  {
    id: 'bld_solar_array',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Rangkaian Panel Surya Mars',
    nameEn: 'Mars Solar Panel Array',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 4,
    voxelScale: 0.13,
    approxVoxels: 195,
    occluder: false,
    descriptionId: 'Deretan panel surya biru tua berbingkai baja putih lengkap dengan LED status daya hijau berkedip.',
    descriptionEn: 'Angled photovoltaic blue solar array framed in white struts with blinking green charge-status telemetry LEDs.',
  },
  {
    id: 'veh_mars_rover',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Rover Tambang 6-Roda',
    nameEn: '6-Wheel Mars Utility Rover',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.088,
    approxVoxels: 290,
    occluder: false,
    descriptionId: 'Kendaraan jelajah beroda enam putih-oranye dengan kabin bertekanan, lampu sorot depan, dan suar atap strobo.',
    descriptionEn: 'Six-wheeled pressurized white-and-orange Mars buggy with headlamps, glowing cockpit, and strobing roof beacon.',
  },
  {
    id: 'bld_mission_board',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Papan Misi Primus',
    nameEn: 'Primus Mission Board',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 4,
    voxelScale: 0.13,
    approxVoxels: 170,
    occluder: false,
    descriptionId: 'Papan pengumuman misi oranye dengan judul berpendar dan lembaran lowongan yang terselip di permukaannya.',
    descriptionEn: 'Orange mission notice board with a glowing header strip and bounty sheets pinned to its face.',
  },
  {
    id: 'bld_bank',
    category: 'building',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Bank Deposit Primus',
    nameEn: 'Primus Deposit Bank',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 4,
    voxelScale: 0.12,
    approxVoxels: 240,
    occluder: true,
    descriptionId: 'Butu kecil baja gelap dengan pintu brangkas bulat, laci koin emas berpendar, dan lampu status sian.',
    descriptionEn: 'Small dark-steel vault building with a round safe door, glowing gold coin emblem, and cyan status light.',
  },

  // --- FLORA & VEGETATION (6 — V3 Wind-Swaying Trees, Palms, Ferns & Bioluminescent Shrooms) ---
  {
    id: 'flo_mars_tall_tree',
    category: 'flora',
    rigKind: 'vegetation',
    hasAnimatedLights: true,
    nameId: 'Pohon Silika Tinggi Mars',
    nameEn: 'Tall Mars Silica Tree',
    biome: 'colony',
    animations: [...RIG_KIND_SPECS.vegetation.animations],
    angles: 360,
    voxelScale: 0.12,
    approxVoxels: 420,
    occluder: true,
    descriptionId: 'Pohon tinggi bio-rekayasa Mars V3 (~2,6m) dengan batang berlekuk, 3 cabang + tajuk dedaunan yang bergoyang diterpa angin Mars, serta buah bioluminesen berkedip.',
    descriptionEn: 'Tall (~2.6m) bio-engineered Mars silica tree with articulated wind-swaying trunk, branches, multi-tier emerald canopy, and blinking bioluminescent fruit pods.',
  },
  {
    id: 'flo_mars_fern',
    category: 'flora',
    rigKind: 'vegetation',
    hasAnimatedLights: false,
    nameId: 'Pakis Palem Gurun Mars',
    nameEn: 'Mars Desert Palm Fern',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.vegetation.animations],
    angles: 4,
    voxelScale: 0.064,
    approxVoxels: 96,
    descriptionId: 'Rumpun pakis palem zaitun-hijau V3 dengan pelepah melengkung yang bergoyang lembut tertiup angin gurun.',
    descriptionEn: 'Lush olive-green low-poly desert palm fern with wind-swaying articulated fronds.',
  },
  {
    id: 'flo_red_agave',
    category: 'flora',
    rigKind: 'vegetation',
    hasAnimatedLights: false,
    nameId: 'Agave Merah Gurun',
    nameEn: 'Crimson Desert Agave',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.vegetation.animations],
    angles: 4,
    voxelScale: 0.052,
    approxVoxels: 84,
    descriptionId: 'Tanaman sukulen berduri melengkung berwarna merah-oranye khas dataran terakota Mars dengan goyangan angin halus.',
    descriptionEn: 'Sweeping crimson-orange desert succulent thriving in iron-rich Martian soil with subtle wind sway.',
  },
  {
    id: 'flo_barrel_cactus',
    category: 'flora',
    rigKind: 'vegetation',
    hasAnimatedLights: false,
    nameId: 'Kaktus Barel Berbunga',
    nameEn: 'Flowering Barrel Cactus',
    biome: 'dunes',
    animations: [...RIG_KIND_SPECS.vegetation.animations],
    angles: 4,
    voxelScale: 0.052,
    approxVoxels: 140,
    descriptionId: 'Rumpun kaktus bulat hijau tua bergradasi dengan mahkota bunga oranye menyala yang bergetar saat angin kencang.',
    descriptionEn: 'Cluster of ribbed dark-green barrel cacti crowned with bright orange blooms that tremble in desert gusts.',
  },
  {
    id: 'flo_glow_shroom',
    category: 'flora',
    rigKind: 'vegetation',
    hasAnimatedLights: true,
    nameId: 'Jamur Bioluminesen Gua',
    nameEn: 'Bioluminescent Cave Shrooms',
    biome: 'cave',
    animations: [...RIG_KIND_SPECS.vegetation.animations],
    angles: 4,
    voxelScale: 0.052,
    approxVoxels: 132,
    descriptionId: 'Trio jamur gua V3 berwarna ungu-biru kobalt yang bergoyang pelan dengan bintik tudung berpendar gelombang cyan.',
    descriptionEn: 'Cluster of violet-indigo cavern mushrooms with swaying stems and pulsing cyan bioluminescent cap gems.',
  },
  {
    id: 'flo_cave_fern',
    category: 'flora',
    rigKind: 'vegetation',
    hasAnimatedLights: true,
    nameId: 'Pakis Ujung Sian',
    nameEn: 'Cyan-Tipped Cave Fern',
    biome: 'cave',
    animations: [...RIG_KIND_SPECS.vegetation.animations],
    angles: 4,
    voxelScale: 0.052,
    approxVoxels: 108,
    descriptionId: 'Pakis gelap V3 berdaun melengkung yang bergoyang lembut dengan ujung berpendar hijau-toska berdenyut.',
    descriptionEn: 'Dark teal cavern fern with swaying fronds and softly pulsing luminous mint-cyan tips.',
  },

  // --- ROCKS & ORE (4) ---
  {
    id: 'env_mesa_rock',
    category: 'rock',
    rigKind: 'prop_static',
    hasAnimatedLights: false,
    nameId: 'Batu Mesa Terakota',
    nameEn: 'Terracotta Mesa Boulder',
    biome: 'dunes',
    animations: ['static'],
    angles: 4,
    voxelScale: 0.072,
    approxVoxels: 112,
    descriptionId: 'Formasi batu berlapis sedimen jingga-terakota dengan puncak datar khas ngarai Mars.',
    descriptionEn: 'Layered red-orange sandstone outcrop with a flat wind-eroded mesa cap.',
  },
  {
    id: 'env_crystal_node',
    category: 'rock',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Rumpun Kristal Silika',
    nameEn: 'Silica Crystal Cluster',
    biome: 'cave',
    animations: ['pulse', 'static'],
    angles: 4,
    voxelScale: 0.068,
    approxVoxels: 124,
    descriptionId: 'Batu gua abu gelap yang ditembus beberapa pilar kristal biru-sian berpendar berdenyut.',
    descriptionEn: 'Dark slate cavern boulder pierced by pulsing cyan silica crystal spires.',
  },
  {
    id: 'env_indigo_rock',
    category: 'rock',
    rigKind: 'prop_static',
    hasAnimatedLights: false,
    nameId: 'Batu Lumut Indigo',
    nameEn: 'Indigo Moss Boulder',
    biome: 'cave',
    animations: ['static'],
    angles: 4,
    voxelScale: 0.068,
    approxVoxels: 104,
    descriptionId: 'Bongkahan basal biru tua berlumut hijau-toska dari zona lembap gua bawah tanah.',
    descriptionEn: 'Deep indigo basalt boulder veined with teal subterranean moss.',
  },
  {
    id: 'env_gold_ore',
    category: 'rock',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Batu Bijih Pirit Emas',
    nameEn: 'Gold Pyrite Ore Node',
    biome: 'cave',
    animations: ['pulse', 'static'],
    angles: 4,
    voxelScale: 0.068,
    approxVoxels: 116,
    descriptionId: 'Bongkahan batu tambang abu-abu dengan urat mineral emas-amber berkilau halus.',
    descriptionEn: 'Grey mining rock laced with shimmering amber-gold metallic ore veins.',
  },

  // --- WEAPONS (6 — With Electric Flicker, Armed Fuse Blink & Plasma Pulse!) ---
  {
    id: 'wpn_laser_pistol',
    category: 'weapon',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Pistol Laser Mk-II',
    nameEn: 'Mk-II Laser Pistol',
    biome: 'all',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.042,
    approxVoxels: 92,
    descriptionId: 'Senjata jarak jauh ringan (Handgun) berinti baterai amber berpendar dengan bidikan cepat dan biaya AP rendah.',
    descriptionEn: 'Lightweight sidearm laser pistol (Handgun skill) with pulsing amber cell core and fast AP cycle.',
  },
  {
    id: 'wpn_plasma_rifle',
    category: 'weapon',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Senapan Pulsa Mars',
    nameEn: 'Mars Pulse Rifle',
    biome: 'all',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.04,
    approxVoxels: 136,
    descriptionId: 'Senapan serbu jarak jauh (Rifle) berlaras pendingin plasma cyan bergelombang energi untuk tembakan presisi.',
    descriptionEn: 'Long-range tactical assault rifle (Rifle skill) fitted with pulsing cyan plasma coils and optical sight.',
  },
  {
    id: 'wpn_rocket_launcher',
    category: 'weapon',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Peluncur Roket Mikro',
    nameEn: 'Micro-Rocket Launcher',
    biome: 'all',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.042,
    approxVoxels: 148,
    descriptionId: 'Senjata berat (Heavy) peledak area (AoE) dengan hulu ledak merah dan indikator kunci target strobo.',
    descriptionEn: 'Shoulder-fired heavy ordnance (Heavy skill) with strobing lock-on beacon and AoE splash damage.',
  },
  {
    id: 'wpn_electric_sword',
    category: 'weapon',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Pedang Listrik Arkus',
    nameEn: 'Arc Electric Sword',
    biome: 'all',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.04,
    approxVoxels: 108,
    descriptionId: 'Senjata jarak dekat (Blade) berbilah plasma tegangan tinggi dengan percikan flicker listrik acak.',
    descriptionEn: 'High-voltage melee energy blade (Blade skill) with crackling random electric flicker along the edge.',
  },
  {
    id: 'wpn_thrown_rock',
    category: 'weapon',
    rigKind: 'prop_static',
    hasAnimatedLights: false,
    nameId: 'Lempar Batu Mars',
    nameEn: 'Hurled Mars Rock',
    biome: 'all',
    animations: ['idle', 'static'],
    angles: 8,
    voxelScale: 0.042,
    approxVoxels: 72,
    descriptionId: 'Bongkahan batu basalt merah Mars yang dapat dilempar secara melengkung tanpa biaya energi.',
    descriptionEn: 'Jagged Martian basalt boulder hurled in a high parabolic arc with zero energy cost.',
  },
  {
    id: 'wpn_frag_grenade',
    category: 'weapon',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Granat Lempar Mars',
    nameEn: 'Mars Frag Grenade',
    biome: 'all',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.04,
    approxVoxels: 96,
    descriptionId: 'Granat taktis lempar berpeledak area (AoE) dengan cincin pemicu oranye berkedip cepat.',
    descriptionEn: 'Tactical thrown fragmentation grenade with rapidly blinking amber fuse ring and area splash.',
  },

  // --- CONSUMABLE ITEMS (4) ---
  {
    id: 'itm_mars_bread',
    category: 'item',
    rigKind: 'prop_static',
    hasAnimatedLights: false,
    nameId: 'Roti Ransum Mars',
    nameEn: 'Mars Ration Bread',
    biome: 'colony',
    animations: ['idle', 'static'],
    angles: 8,
    voxelScale: 0.042,
    approxVoxels: 76,
    descriptionId: 'Roti gandum hidroponik hangat berkemasan foil untuk memulihkan HP dan stamina kru di lapangan.',
    descriptionEn: 'Dense hydroponic wheat ration loaf in foil tray that restores crew HP and field stamina.',
  },
  {
    id: 'itm_medicine',
    category: 'item',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Obat Medis Lapangan',
    nameEn: 'Field Medicine Kit',
    biome: 'colony',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.042,
    approxVoxels: 94,
    descriptionId: 'Kotak obat standar koloni berisi perban bio-gel & serum pemulih HP besar dengan LED medis berkedip.',
    descriptionEn: 'Colony trauma medkit with bio-gel, vials, and blinking medical status indicator.',
  },
  {
    id: 'itm_stim_pack',
    category: 'item',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Injektor Stim Adrenalin',
    nameEn: 'Adrenaline Stim Injector',
    biome: 'all',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.042,
    approxVoxels: 88,
    descriptionId: 'Suntikan stimulan hijau berpendar gelombang yang menyembuhkan HP ringan sekaligus memberi +2 AP ekstra.',
    descriptionEn: 'Bioluminescent combat auto-injector with pulsing green serum restoring light HP and +2 bonus AP.',
  },
  {
    id: 'itm_power_cell',
    category: 'item',
    rigKind: 'prop_static',
    hasAnimatedLights: true,
    nameId: 'Sel Daya Silika',
    nameEn: 'Silica Power Cell',
    biome: 'cave',
    animations: ['idle', 'pulse', 'static'],
    angles: 8,
    voxelScale: 0.042,
    approxVoxels: 96,
    descriptionId: 'Baterai silika berdaya tinggi dengan inti energi sian berdenyut untuk mengisi ulang energi setelan EVA.',
    descriptionEn: 'High-density silica battery core with pulsing cyan energy bars recharging suit and laser energy.',
  },
];

// =========================================================================
// 1. CHARACTER PALETTES & PS1/FF7 LOW-POLY GOURAUD HUMANOID BUILDER
// =========================================================================
interface CharacterPalette {
  headStyle: 'helmet' | 'hood' | 'spiky_hair' | 'tactical_helmet' | 'exo_helm';
  suitTop: number;
  suitMid: number;
  suitBot: number;
  pantsTop: number;
  pantsBot: number;
  accent: number;
  trim: number;
  bootTop: number;
  bootBot: number;
  glove: number;
  headColor: number;
  hairColor?: number;
  skinColor?: number;
  visorColor: number;
  visorEmissive?: boolean;
  packColor: number;
  packAccent: number;
  pauldronScale: number;
  heavyBuild?: boolean;
  neonStrips?: number;
  headlamp?: number;
}

const CHARACTER_PALETTES: Record<string, CharacterPalette> = {
  chr_miner_yellow: {
    headStyle: 'helmet',
    suitTop: 0xfacc15,
    suitMid: 0xeab308,
    suitBot: 0xb45309,
    pantsTop: 0xd97706,
    pantsBot: 0x78350f,
    accent: 0x334155,
    trim: 0xfef08a,
    bootTop: 0x475569,
    bootBot: 0x1e293b,
    glove: 0x334155,
    headColor: 0xfacc15,
    visorColor: 0x1e3a5f,
    visorEmissive: true,
    packColor: 0x475569,
    packAccent: 0x38bdf8,
    pauldronScale: 1.05,
    headlamp: 0xfef08a,
  },
  chr_eva_white: {
    headStyle: 'helmet',
    suitTop: 0xf8fafc,
    suitMid: 0xe2e8f0,
    suitBot: 0x94a3b8,
    pantsTop: 0xe2e8f0,
    pantsBot: 0x64748b,
    accent: 0xea580c,
    trim: 0x38bdf8,
    bootTop: 0x64748b,
    bootBot: 0x334155,
    glove: 0x475569,
    headColor: 0xf8fafc,
    visorColor: 0xf59e0b,
    visorEmissive: true,
    packColor: 0xcbd5e1,
    packAccent: 0x38bdf8,
    pauldronScale: 1.02,
  },
  chr_hooded_scav: {
    headStyle: 'hood',
    suitTop: 0x9a5b3b,
    suitMid: 0x7c4328,
    suitBot: 0x4a2515,
    pantsTop: 0x4b5548,
    pantsBot: 0x262c24,
    accent: 0xc2410c,
    trim: 0xd6a674,
    bootTop: 0x5c3824,
    bootBot: 0x2b180e,
    glove: 0x44291b,
    headColor: 0x783f25,
    hairColor: 0x92400e,
    skinColor: 0xe5b293,
    visorColor: 0x334155,
    packColor: 0x855c3c,
    packAccent: 0xf59e0b,
    pauldronScale: 0.96,
  },
  chr_trooper_blue: {
    headStyle: 'tactical_helmet',
    suitTop: 0x3b82f6,
    suitMid: 0x1d4ed8,
    suitBot: 0x1e3a8a,
    pantsTop: 0x1e40af,
    pantsBot: 0x172554,
    accent: 0xfacc15,
    trim: 0x93c5fd,
    bootTop: 0x334155,
    bootBot: 0x0f172a,
    glove: 0x1e293b,
    headColor: 0x2563eb,
    visorColor: 0x22d3ee,
    visorEmissive: true,
    packColor: 0x1e293b,
    packAccent: 0x38bdf8,
    pauldronScale: 1.18,
  },
  chr_worker_vest: {
    headStyle: 'spiky_hair',
    suitTop: 0xf97316,
    suitMid: 0xea580c,
    suitBot: 0x9a3412,
    pantsTop: 0xa89b78,
    pantsBot: 0x5c533c,
    accent: 0x334155,
    trim: 0xfde047,
    bootTop: 0x6b4226,
    bootBot: 0x361e10,
    glove: 0x78350f,
    headColor: 0xf1c29b,
    hairColor: 0xfacc15,
    skinColor: 0xf1c29b,
    visorColor: 0x1e293b,
    packColor: 0x64748b,
    packAccent: 0xf59e0b,
    pauldronScale: 0.85,
  },
  chr_desert_scout: {
    headStyle: 'tactical_helmet',
    suitTop: 0xd6b88e,
    suitMid: 0xb59467,
    suitBot: 0x785e3c,
    pantsTop: 0x8c7352,
    pantsBot: 0x4d3d28,
    accent: 0x4d5d42,
    trim: 0xf59e0b,
    bootTop: 0x5c432c,
    bootBot: 0x2b1d12,
    glove: 0x4a3828,
    headColor: 0xc2a37a,
    visorColor: 0xf59e0b,
    visorEmissive: true,
    packColor: 0x6b583e,
    packAccent: 0xea580c,
    pauldronScale: 1.04,
  },
  chr_exo_heavy: {
    headStyle: 'exo_helm',
    suitTop: 0x94a3b8,
    suitMid: 0x64748b,
    suitBot: 0x334155,
    pantsTop: 0x475569,
    pantsBot: 0x1e293b,
    accent: 0xf97316,
    trim: 0xfbbf24,
    bootTop: 0x475569,
    bootBot: 0x0f172a,
    glove: 0xf97316,
    headColor: 0x64748b,
    visorColor: 0xfbbf24,
    visorEmissive: true,
    packColor: 0x475569,
    packAccent: 0xf97316,
    pauldronScale: 1.38,
    heavyBuild: true,
  },
  chr_cave_neon: {
    headStyle: 'tactical_helmet',
    suitTop: 0x334155,
    suitMid: 0x1e293b,
    suitBot: 0x0f172a,
    pantsTop: 0x1e293b,
    pantsBot: 0x090d16,
    accent: 0x06b6d4,
    trim: 0x22d3ee,
    bootTop: 0x1e293b,
    bootBot: 0x090d16,
    glove: 0x0f172a,
    headColor: 0x1e293b,
    visorColor: 0x22d3ee,
    visorEmissive: true,
    packColor: 0x0f172a,
    packAccent: 0x22d3ee,
    pauldronScale: 1.02,
    neonStrips: 0x22d3ee,
    headlamp: 0x67e8f9,
  },
};

/**
 * Build a V2 Blender-grade untextured medium-low-poly Gouraud articulated humanoid character
 * (~1.14 world units tall, scaled by actorScale to ~1.40m in world) with full 15-bone hierarchy:
 *   pelvis -> torso -> head
 *          -> leftUpperArm -> leftForearm -> leftHand
 *          -> rightUpperArm -> rightForearm -> rightHand (+ weaponMount)
 *          -> leftThigh -> leftShin -> leftFoot
 *          -> rightThigh -> rightShin -> rightFoot
 * Uses organic curved spline `addTubePath` harness straps/collars/hoses, 2D `addExtrudedPath`
 * beveled ear-pods & shields, `addBeveledBox` backpacks/chest control modules/hands, and
 * 10-14 segment smooth Gouraud ellipsoids & lathes.
 */
function buildHumanoidRig(id: string, pal: CharacterPalette): MicroVoxelRig {
  const mats = createRigGouraudMaterials();
  const disposables: { dispose: () => void }[] = [mats.solid, mats.emissive, mats.glass];
  let triCount = 0;

  const trackPart = (builder: PolyMeshBuilder, castShadow = true): THREE.Group => {
    const built = builder.buildGroup({ materials: mats, castShadow, receiveShadow: true });
    triCount += built.triangleCount;
    built.meshes.forEach((m) => disposables.push(m.geometry));
    return built.group;
  };

  const root = new THREE.Group();
  const s = pal.heavyBuild ? 1.1 : 1.0;

  // --- 15-BONE HIERARCHICAL SKELETON PIVOTS (Local meters, ground = Y 0.0) ---
  const hipY = 0.47 * s;
  const pelvis = new THREE.Group();
  pelvis.position.set(0, hipY, 0);
  root.add(pelvis);

  const torso = new THREE.Group();
  torso.position.set(0, 0, 0);
  pelvis.add(torso);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.345 * s, 0);
  torso.add(headPivot);

  const chestW = (pal.heavyBuild ? 0.215 : 0.175) * s;
  const chestD = (pal.heavyBuild ? 0.145 : 0.12) * s;
  const waistW = (pal.heavyBuild ? 0.155 : 0.132) * s;

  // =========================================================================
  // 1. PELVIS & WAIST BELT
  // =========================================================================
  const pelvisBuilder = new PolyMeshBuilder();
  pelvisBuilder.addLathe(
    [
      { y: -0.055 * s, rx: waistW * 0.94, rz: chestD * 0.84, color: shadeHex(pal.pantsBot, 0.95) },
      { y: -0.015 * s, rx: waistW * 1.04, rz: chestD * 0.92, color: pal.pantsTop, frontColor: shadeHex(pal.pantsTop, 1.12) },
      { y: 0.025 * s, rx: waistW * 1.02, rz: chestD * 0.9, color: pal.suitBot },
    ],
    10,
  );
  // Closed tubular waist belt wrapping cleanly around pelvis
  const beltPts: Array<{ x: number; y: number; z: number; rx: number; rz: number }> = [];
  const beltSegs = 12;
  for (let i = 0; i < beltSegs; i++) {
    const a = (i / beltSegs) * Math.PI * 2;
    beltPts.push({
      x: Math.cos(a) * (waistW * 1.08),
      y: 0.02 * s,
      z: Math.sin(a) * (chestD * 0.96),
      rx: 0.016 * s,
      rz: 0.014 * s,
    });
  }
  pelvisBuilder.addTubePath(beltPts, {
    radialSegs: 6,
    smooth: true,
    subdivisions: 16,
    closed: true,
    topColor: shadeHex(pal.accent, 1.2),
    midColor: pal.accent,
    botColor: shadeHex(pal.accent, 0.65),
  });
  // Beveled front belt buckle + side hip utility pouches
  pelvisBuilder.addBeveledBox(
    0,
    0.02 * s,
    chestD * 0.98,
    0.068 * s,
    0.044 * s,
    0.032 * s,
    0.008 * s,
    shadeHex(pal.trim, 1.18),
    pal.trim,
    shadeHex(pal.trim, 0.68),
  );
  pelvisBuilder.addBeveledBox(
    -waistW * 1.06,
    0.005 * s,
    0.01 * s,
    0.036 * s,
    0.056 * s,
    0.068 * s,
    0.008 * s,
    shadeHex(pal.packColor, 1.15),
    pal.packColor,
    shadeHex(pal.packColor, 0.65),
  );
  pelvisBuilder.addBeveledBox(
    waistW * 1.06,
    0.005 * s,
    0.01 * s,
    0.036 * s,
    0.056 * s,
    0.068 * s,
    0.008 * s,
    shadeHex(pal.packColor, 1.15),
    pal.packColor,
    shadeHex(pal.packColor, 0.65),
  );
  pelvis.add(trackPart(pelvisBuilder));

  // =========================================================================
  // 2. TORSO, CHEST CONTROL MODULE, CURVED HARNESS STRAPS & BEVELED BACKPACK
  // =========================================================================
  const torsoBuilder = new PolyMeshBuilder();

  // 10-sided anatomically contoured torso (waist -> ribcage -> broad chest -> shoulder shelf -> neck collar)
  torsoBuilder.addLathe(
    [
      { y: 0.015 * s, rx: waistW * 0.98, rz: chestD * 0.88, color: pal.suitBot, backColor: shadeHex(pal.suitBot, 0.78) },
      { y: 0.11 * s, rx: chestW * 0.92, rz: chestD * 0.96, color: pal.suitMid, frontColor: pal.suitTop, backColor: pal.suitBot },
      { y: 0.23 * s, rx: chestW * 1.04, rz: chestD * 1.02, color: pal.suitTop, frontColor: shadeHex(pal.suitTop, 1.14, 0.22), backColor: pal.suitMid },
      { y: 0.305 * s, rx: chestW * 0.96, rz: chestD * 0.92, color: pal.suitTop, frontColor: shadeHex(pal.suitTop, 1.18, 0.25) },
      { y: 0.34 * s, rx: chestW * 0.56, rz: chestD * 0.72, color: pal.trim, frontColor: shadeHex(pal.trim, 1.15) },
    ],
    10,
  );

  // Curved tubular neck collar seal ring
  const collarPts: Array<{ x: number; y: number; z: number; r: number }> = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    collarPts.push({
      x: Math.cos(a) * (chestW * 0.56),
      y: 0.338 * s,
      z: Math.sin(a) * (chestD * 0.74),
      r: 0.018 * s,
    });
  }
  torsoBuilder.addTubePath(collarPts, {
    radialSegs: 6,
    smooth: true,
    subdivisions: 14,
    closed: true,
    topColor: shadeHex(pal.trim, 1.2),
    midColor: pal.trim,
    botColor: shadeHex(pal.trim, 0.7),
  });

  // Front beveled chest control unit / tactical armor rig
  const chestBoxColor =
    pal.headStyle === 'helmet'
      ? 0xe2e8f0
      : pal.headStyle === 'spiky_hair'
      ? pal.suitTop
      : pal.accent;
  torsoBuilder.addBeveledBox(
    0,
    0.185 * s,
    chestD * 0.98,
    0.135 * s,
    0.132 * s,
    0.056 * s,
    0.012 * s,
    shadeHex(chestBoxColor, 1.16, 0.2),
    chestBoxColor,
    shadeHex(chestBoxColor, 0.72),
  );
  // Recessed control gauges, buttons & status LED on chest panel
  torsoBuilder.addBox(
    -0.028 * s,
    0.205 * s,
    chestD * 1.21,
    0.044 * s,
    0.036 * s,
    0.012 * s,
    0x64748b,
    0x334155,
  );
  torsoBuilder.addBox(
    0.032 * s,
    0.21 * s,
    chestD * 1.21,
    0.022 * s,
    0.022 * s,
    0.012 * s,
    pal.packAccent,
    pal.packAccent,
    { bucket: 'emissive' },
  );
  torsoBuilder.addCylinderBetween(
    [0.028 * s, 0.155 * s, chestD * 1.15],
    [0.028 * s, 0.155 * s, chestD * 1.28],
    0.016 * s,
    0.014 * s,
    8,
    0x475569,
    0x94a3b8,
  );
  torsoBuilder.addBox(
    -0.022 * s,
    0.155 * s,
    chestD * 1.21,
    0.042 * s,
    0.016 * s,
    0.01 * s,
    0x94a3b8,
    0x475569,
  );

  // Organic curved 3D spline shoulder & waist harness straps (left & right mirror)
  const strapColor = pal.headStyle === 'helmet' ? 0xe2e8f0 : pal.trim;
  const strapTop = shadeHex(strapColor, 1.16);
  const strapBot = shadeHex(strapColor, 0.72);
  for (const side of [-1, 1]) {
    torsoBuilder.addTubePath(
      [
        { x: side * 0.08 * s, y: 0.305 * s, z: -chestD * 0.85, rx: 0.015 * s, rz: 0.008 * s },
        { x: side * 0.095 * s, y: 0.322 * s, z: 0.01 * s, rx: 0.016 * s, rz: 0.008 * s },
        { x: side * 0.072 * s, y: 0.215 * s, z: chestD * 1.03, rx: 0.015 * s, rz: 0.008 * s },
        { x: side * 0.095 * s, y: 0.105 * s, z: chestD * 0.94, rx: 0.015 * s, rz: 0.008 * s },
        { x: side * 0.132 * s, y: 0.095 * s, z: -chestD * 0.82, rx: 0.015 * s, rz: 0.008 * s },
      ],
      {
        radialSegs: 6,
        smooth: true,
        subdivisions: 16,
        topColor: strapTop,
        midColor: strapColor,
        botColor: strapBot,
      },
    );
  }

  if (pal.neonStrips) {
    // Glowing vertical telemetry strips along chest & sides
    for (const side of [-1, 1]) {
      torsoBuilder.addTubePath(
        [
          { x: side * 0.11 * s, y: 0.28 * s, z: chestD * 0.85, r: 0.009 * s },
          { x: side * 0.115 * s, y: 0.18 * s, z: chestD * 0.92, r: 0.009 * s },
          { x: side * 0.095 * s, y: 0.07 * s, z: chestD * 0.82, r: 0.009 * s },
        ],
        {
          radialSegs: 6,
          smooth: true,
          subdivisions: 10,
          topColor: pal.neonStrips,
          midColor: pal.neonStrips,
          botColor: pal.neonStrips,
          bucket: 'emissive',
        },
      );
    }
  }

  // --- BEVELED LIFE-SUPPORT BACKPACK ON -Z ---
  torsoBuilder.addBeveledBox(
    0,
    0.19 * s,
    -chestD * 1.48,
    0.22 * s,
    0.26 * s,
    0.125 * s,
    0.022 * s,
    shadeHex(pal.packColor, 1.2, 0.2),
    pal.packColor,
    shadeHex(pal.packColor, 0.65),
  );
  // Rear raised backplate + lower vent grille
  torsoBuilder.addBeveledBox(
    0,
    0.205 * s,
    -chestD * 1.98,
    0.155 * s,
    0.175 * s,
    0.026 * s,
    0.008 * s,
    shadeHex(pal.packColor, 1.28),
    shadeHex(pal.packColor, 1.08),
    shadeHex(pal.packColor, 0.72),
  );
  // Twin vertical pressurized oxygen cylinders tucked on backpack flanks
  for (const side of [-1, 1]) {
    torsoBuilder.addCylinderBetween(
      [side * 0.078 * s, 0.08 * s, -chestD * 1.62],
      [side * 0.078 * s, 0.305 * s, -chestD * 1.62],
      0.032 * s,
      0.028 * s,
      8,
      shadeHex(pal.packColor, 0.78),
      shadeHex(pal.packColor, 1.2),
    );
    // Side pack vent port
    torsoBuilder.addBox(
      side * 0.112 * s,
      0.115 * s,
      -chestD * 1.5,
      0.018 * s,
      0.042 * s,
      0.044 * s,
      0x475569,
      0x1e293b,
    );
  }
  // Glowing telemetry status bar on back
  torsoBuilder.addBox(
    0,
    0.265 * s,
    -chestD * 2.1,
    0.082 * s,
    0.026 * s,
    0.016 * s,
    pal.packAccent,
    pal.packAccent,
    { bucket: 'emissive' },
  );

  if (pal.heavyBuild) {
    // Curved hydraulic exo roll-cage arch over shoulders & head
    torsoBuilder.addTubePath(
      [
        { x: -0.135 * s, y: 0.24 * s, z: -0.14 * s, r: 0.022 * s },
        { x: -0.14 * s, y: 0.44 * s, z: -0.10 * s, r: 0.02 * s },
        { x: 0, y: 0.48 * s, z: -0.07 * s, r: 0.02 * s },
        { x: 0.14 * s, y: 0.44 * s, z: -0.10 * s, r: 0.02 * s },
        { x: 0.135 * s, y: 0.24 * s, z: -0.14 * s, r: 0.022 * s },
      ],
      {
        radialSegs: 8,
        smooth: true,
        subdivisions: 16,
        topColor: shadeHex(pal.accent, 1.25),
        midColor: pal.accent,
        botColor: shadeHex(pal.accent, 0.7),
      },
    );
  }

  torso.add(trackPart(torsoBuilder));

  // =========================================================================
  // 3. HEAD / HELMET / HOOD / SPIKY HAIR (12-seg domes, extruded ear pods, curved rims)
  // =========================================================================
  const headBuilder = new PolyMeshBuilder();
  headBuilder.addLathe(
    [
      { y: -0.015 * s, rx: 0.068 * s, color: shadeHex(pal.accent, 0.72) },
      { y: 0.038 * s, rx: 0.06 * s, color: pal.accent },
    ],
    8,
  );

  // Reusable octagonal beveled ear-pod 2D contour for helmets
  const earPodContour: Array<[number, number]> = [
    [-0.038 * s, -0.042 * s],
    [0.038 * s, -0.042 * s],
    [0.048 * s, -0.018 * s],
    [0.048 * s, 0.028 * s],
    [0.028 * s, 0.048 * s],
    [-0.028 * s, 0.048 * s],
    [-0.048 * s, 0.028 * s],
    [-0.048 * s, -0.018 * s],
  ];

  if (pal.headStyle === 'spiky_hair') {
    const skin = pal.skinColor ?? 0xf1c29b;
    const hair = pal.hairColor ?? 0xfacc15;
    headBuilder.addEllipsoid(
      0,
      0.155 * s,
      0.008 * s,
      0.128 * s,
      0.142 * s,
      0.13 * s,
      shadeHex(skin, 1.14, 0.22),
      skin,
      shadeHex(skin, 0.72, -0.2),
      { radialSegs: 12, heightRings: 6, frontColor: shadeHex(skin, 1.16, 0.2) },
    );
    // Crisp sculpted eyes, brows & nose
    headBuilder.addQuad(
      [-0.07 * s, 0.142 * s, 0.13 * s], 0x0f172a,
      [-0.022 * s, 0.142 * s, 0.138 * s], 0x1d4ed8,
      [-0.022 * s, 0.18 * s, 0.134 * s], 0x38bdf8,
      [-0.07 * s, 0.176 * s, 0.128 * s], 0x0f172a,
    );
    headBuilder.addQuad(
      [0.022 * s, 0.142 * s, 0.138 * s], 0x1d4ed8,
      [0.07 * s, 0.142 * s, 0.13 * s], 0x0f172a,
      [0.07 * s, 0.176 * s, 0.128 * s], 0x0f172a,
      [0.022 * s, 0.18 * s, 0.134 * s], 0x38bdf8,
    );
    headBuilder.addConeSpike([0, 0.135 * s, 0.126 * s], [0, 0.125 * s, 0.156 * s], 0.02 * s, 5, skin, shadeHex(skin, 1.12));

    // Sculpted work goggles resting on forehead (beveled frame + strap)
    headBuilder.addTubePath(
      [
        { x: -0.125 * s, y: 0.21 * s, z: 0.0, r: 0.012 * s },
        { x: -0.115 * s, y: 0.215 * s, z: 0.08 * s, r: 0.012 * s },
        { x: 0.0, y: 0.22 * s, z: 0.125 * s, r: 0.012 * s },
        { x: 0.115 * s, y: 0.215 * s, z: 0.08 * s, r: 0.012 * s },
        { x: 0.125 * s, y: 0.21 * s, z: 0.0, r: 0.012 * s },
        { x: 0.0, y: 0.205 * s, z: -0.128 * s, r: 0.012 * s },
      ],
      { radialSegs: 6, smooth: true, subdivisions: 16, closed: true, topColor: 0x475569, midColor: 0x334155, botColor: 0x1e293b },
    );
    for (const side of [-1, 1]) {
      headBuilder.addBeveledBox(
        side * 0.048 * s,
        0.222 * s,
        0.122 * s,
        0.052 * s,
        0.036 * s,
        0.026 * s,
        0.008 * s,
        0x38bdf8,
        0x0284c7,
        0x0f172a,
        { bucket: 'glass' },
      );
    }

    // Iconic FF7 multi-tuft spiky Gouraud hair (6-sided sculpted tufts)
    const hairTop = shadeHex(hair, 1.2, 0.28);
    const hairMid = hair;
    const hairBot = shadeHex(hair, 0.66, -0.2);
    headBuilder.addEllipsoid(0, 0.21 * s, -0.02 * s, 0.142 * s, 0.105 * s, 0.14 * s, hairTop, hairMid, hairBot, { radialSegs: 10, heightRings: 5, startRatio: 0.35 });
    headBuilder.addConeSpike([0.0, 0.26 * s, 0.01 * s], [0.04 * s, 0.43 * s, 0.08 * s], 0.07 * s, 6, hairBot, hairTop, { midColor: hairMid });
    headBuilder.addConeSpike([-0.06 * s, 0.25 * s, 0.03 * s], [-0.18 * s, 0.38 * s, 0.10 * s], 0.06 * s, 6, hairBot, hairTop, { midColor: hairMid });
    headBuilder.addConeSpike([0.07 * s, 0.24 * s, 0.02 * s], [0.20 * s, 0.35 * s, 0.06 * s], 0.056 * s, 6, hairBot, hairTop, { midColor: hairMid });
    headBuilder.addConeSpike([-0.085 * s, 0.20 * s, -0.03 * s], [-0.21 * s, 0.24 * s, -0.09 * s], 0.054 * s, 6, hairBot, hairMid);
    headBuilder.addConeSpike([0.085 * s, 0.20 * s, -0.03 * s], [0.21 * s, 0.25 * s, -0.08 * s], 0.054 * s, 6, hairBot, hairMid);
    headBuilder.addConeSpike([0.0, 0.22 * s, -0.08 * s], [0.0, 0.31 * s, -0.23 * s], 0.062 * s, 6, hairBot, hairMid);
    headBuilder.addConeSpike([-0.01 * s, 0.255 * s, 0.085 * s], [-0.07 * s, 0.185 * s, 0.18 * s], 0.038 * s, 5, hairMid, hairTop);
    headBuilder.addConeSpike([0.04 * s, 0.255 * s, 0.085 * s], [0.095 * s, 0.195 * s, 0.17 * s], 0.034 * s, 5, hairMid, hairTop);
  } else if (pal.headStyle === 'hood') {
    const skin = pal.skinColor ?? 0xe5b293;
    headBuilder.addEllipsoid(
      0,
      0.16 * s,
      0.012 * s,
      0.118 * s,
      0.132 * s,
      0.12 * s,
      shadeHex(skin, 1.1),
      skin,
      shadeHex(skin, 0.72),
      { radialSegs: 12, heightRings: 6 },
    );
    // Sculpted layered desert hood cowl
    headBuilder.addEllipsoid(
      0,
      0.18 * s,
      -0.024 * s,
      0.162 * s,
      0.168 * s,
      0.165 * s,
      shadeHex(pal.headColor, 1.25, 0.2),
      pal.headColor,
      shadeHex(pal.headColor, 0.6),
      { radialSegs: 12, heightRings: 6, startRatio: 0.18 },
    );
    // Curved tubular hood rim framing face
    headBuilder.addTubePath(
      [
        { x: -0.11 * s, y: 0.065 * s, z: 0.085 * s, r: 0.022 * s },
        { x: -0.135 * s, y: 0.18 * s, z: 0.07 * s, r: 0.024 * s },
        { x: 0.0, y: 0.295 * s, z: 0.095 * s, r: 0.025 * s },
        { x: 0.135 * s, y: 0.18 * s, z: 0.07 * s, r: 0.024 * s },
        { x: 0.11 * s, y: 0.065 * s, z: 0.085 * s, r: 0.022 * s },
      ],
      {
        radialSegs: 7,
        smooth: true,
        subdivisions: 14,
        topColor: shadeHex(pal.trim, 1.15),
        midColor: pal.headColor,
        botColor: shadeHex(pal.headColor, 0.62),
      },
    );
    // Pointed draped hood peak at back
    headBuilder.addConeSpike([0, 0.23 * s, -0.10 * s], [0, 0.26 * s, -0.25 * s], 0.092 * s, 6, shadeHex(pal.headColor, 0.72), shadeHex(pal.headColor, 1.18));
    // Glowing tactical desert goggles
    for (const side of [-1, 1]) {
      headBuilder.addBeveledBox(
        side * 0.048 * s,
        0.175 * s,
        0.126 * s,
        0.044 * s,
        0.032 * s,
        0.024 * s,
        0.007 * s,
        0x7dd3fc,
        0x38bdf8,
        0x0369a1,
        { bucket: 'emissive' },
      );
    }
    // Beveled dust respirator mask + twin angled filter canisters + curved breather hose
    headBuilder.addBeveledBox(0, 0.105 * s, 0.118 * s, 0.105 * s, 0.068 * s, 0.072 * s, 0.012 * s, 0x64748b, 0x475569, 0x1e293b);
    for (const side of [-1, 1]) {
      headBuilder.addCylinderBetween(
        [side * 0.055 * s, 0.105 * s, 0.132 * s],
        [side * 0.098 * s, 0.092 * s, 0.155 * s],
        0.026 * s,
        0.028 * s,
        8,
        0x475569,
        0x94a3b8,
      );
    }
    headBuilder.addTubePath(
      [
        { x: 0.0, y: 0.075 * s, z: 0.145 * s, r: 0.014 * s },
        { x: 0.045 * s, y: 0.015 * s, z: 0.135 * s, r: 0.014 * s },
        { x: 0.075 * s, y: -0.03 * s, z: 0.09 * s, r: 0.014 * s },
      ],
      { radialSegs: 6, smooth: true, subdivisions: 10, topColor: 0x64748b, midColor: 0x334155, botColor: 0x1e293b },
    );
  } else {
    // V2 Smooth Low-Poly Astronaut / Tactical / Heavy Exo Helmet (matching reference turnaround!)
    const hr = pal.headStyle === 'exo_helm' ? 0.158 * s : 0.152 * s;
    const hCenterY = 0.168 * s;

    // 12-seg / 7-ring faceted smooth outer helmet dome
    headBuilder.addEllipsoid(
      0,
      hCenterY,
      -0.008 * s,
      hr,
      hr * 1.04,
      hr * 1.05,
      shadeHex(pal.headColor, 1.2, 0.22),
      pal.headColor,
      shadeHex(pal.headColor, 0.65, -0.2),
      { radialSegs: 12, heightRings: 7, frontColor: shadeHex(pal.headColor, 1.14) },
    );

    // Large curved panoramic visor dome protruding cleanly on +Z
    headBuilder.addEllipsoid(
      0,
      hCenterY - 0.004 * s,
      hr * 0.34,
      hr * 0.78,
      hr * 0.72,
      hr * 0.76,
      shadeHex(pal.visorColor, 1.32, 0.2),
      pal.visorColor,
      shadeHex(pal.visorColor, 0.52),
      {
        radialSegs: 12,
        heightRings: 6,
        bucket: pal.visorEmissive ? 'emissive' : 'glass',
      },
    );

    // Closed curved white/trim visor bezel ring framing the glass visor
    const rimPts: Array<{ x: number; y: number; z: number; r: number }> = [];
    const rimColor = pal.headStyle === 'helmet' ? 0xe2e8f0 : pal.trim;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const cx = Math.cos(a) * (hr * 0.82);
      const cy = hCenterY - 0.004 * s + Math.sin(a) * (hr * 0.74);
      // Curve back along helmet sphere horizontally
      const cz = hr * 0.78 - (Math.abs(Math.cos(a)) * 0.048 * s + Math.abs(Math.sin(a)) * 0.025 * s);
      rimPts.push({ x: cx, y: cy, z: cz, r: 0.011 * s });
    }
    headBuilder.addTubePath(rimPts, {
      radialSegs: 6,
      smooth: true,
      subdivisions: 18,
      closed: true,
      topColor: shadeHex(rimColor, 1.18),
      midColor: rimColor,
      botColor: shadeHex(rimColor, 0.7),
    });

    // Extruded beveled compound-path side ear pods on ±X
    const earCol = pal.headStyle === 'helmet' ? 0xe2e8f0 : pal.accent;
    for (const side of [-1, 1]) {
      headBuilder.addExtrudedPath(
        earPodContour,
        0.042 * s,
        shadeHex(earCol, 1.18),
        earCol,
        shadeHex(earCol, 0.7),
        {
          axis: 'x',
          cx: side * (hr * 0.98),
          cy: hCenterY - 0.005 * s,
          cz: -0.008 * s,
          bevel: 0.008 * s,
        },
      );
    }

    // Tactical brow ridge / crest & comms antenna
    if (pal.headStyle === 'tactical_helmet' || pal.headStyle === 'exo_helm') {
      headBuilder.addBeveledBox(
        0,
        hCenterY + hr * 0.88,
        0.02 * s,
        0.12 * s,
        0.036 * s,
        0.2 * s,
        0.008 * s,
        shadeHex(pal.accent, 1.22),
        pal.accent,
        shadeHex(pal.accent, 0.7),
      );
    }
    headBuilder.addConeSpike(
      [hr * 1.04, hCenterY + 0.02 * s, -0.02 * s],
      [hr * 1.12, hCenterY + 0.19 * s, -0.05 * s],
      0.012 * s,
      6,
      pal.accent,
      pal.trim,
    );

    if (pal.headStyle === 'exo_helm') {
      // Twin curved cheek breather hoses into collar
      for (const side of [-1, 1]) {
        headBuilder.addTubePath(
          [
            { x: side * 0.085 * s, y: 0.095 * s, z: 0.115 * s, r: 0.015 * s },
            { x: side * 0.11 * s, y: 0.04 * s, z: 0.08 * s, r: 0.015 * s },
            { x: side * 0.085 * s, y: -0.01 * s, z: 0.04 * s, r: 0.015 * s },
          ],
          { radialSegs: 6, smooth: true, subdivisions: 10, topColor: pal.accent, midColor: pal.accent, botColor: shadeHex(pal.accent, 0.65) },
        );
      }
    }

    if (pal.headlamp) {
      headBuilder.addBeveledBox(
        0,
        hCenterY + hr * 0.86,
        hr * 0.76,
        0.068 * s,
        0.036 * s,
        0.042 * s,
        0.007 * s,
        pal.headlamp,
        pal.headlamp,
        shadeHex(pal.headlamp, 0.8),
        { bucket: 'emissive' },
      );
    }
  }

  headPivot.add(trackPart(headBuilder));

  // =========================================================================
  // 4. 3-JOINT ARTICULATED ARMS (UpperArm -> Forearm -> Hand with Thumb & Fingers)
  // =========================================================================
  interface ArmRig {
    upper: THREE.Group;
    forearm: THREE.Group;
    hand: THREE.Group;
    handSocket: THREE.Object3D;
  }

  const buildArm = (sideSign: number): ArmRig => {
    const upper = new THREE.Group();
    upper.position.set(sideSign * (chestW + 0.022 * s), 0.285 * s, 0);
    torso.add(upper);

    const elbowOffset: [number, number, number] = [sideSign * 0.052 * s, -0.165 * s, -0.008 * s];
    const forearm = new THREE.Group();
    forearm.position.set(elbowOffset[0], elbowOffset[1], elbowOffset[2]);
    upper.add(forearm);

    const wristOffset: [number, number, number] = [sideSign * 0.032 * s, -0.155 * s, 0.022 * s];
    const hand = new THREE.Group();
    hand.position.set(wristOffset[0], wristOffset[1], wristOffset[2]);
    forearm.add(hand);

    // --- UPPER ARM ---
    const ub = new PolyMeshBuilder();
    const pScale = pal.pauldronScale;
    // Smooth shoulder ball joint
    ub.addEllipsoid(
      sideSign * 0.006 * s,
      0.005 * s,
      0,
      0.066 * s * Math.min(1.15, pScale),
      0.062 * s * Math.min(1.15, pScale),
      0.066 * s * Math.min(1.15, pScale),
      shadeHex(pal.suitTop, 1.18, 0.2),
      pal.suitMid,
      shadeHex(pal.suitBot, 0.78),
      { radialSegs: 10, heightRings: 5 },
    );
    // Optional armored shoulder pauldron for tactical / heavy classes
    if (pScale >= 1.1) {
      ub.addBeveledBox(
        sideSign * 0.03 * s,
        0.025 * s,
        0,
        0.088 * s * pScale * 0.85,
        0.064 * s * pScale * 0.85,
        0.105 * s * pScale * 0.85,
        0.014 * s,
        shadeHex(pal.accent, 1.24, 0.2),
        pal.accent,
        shadeHex(pal.accent, 0.65),
        { rotZ: -sideSign * 0.28 },
      );
    }
    // Tapered 8-sided upper arm cylinder (clean outward winding!)
    ub.addCylinderBetween(
      [sideSign * 0.005 * s, 0, 0],
      elbowOffset,
      0.056 * s,
      0.048 * s,
      8,
      pal.suitBot,
      pal.suitTop,
    );
    // Mission patch / badge on outer bicep
    ub.addBox(
      sideSign * 0.068 * s,
      -0.065 * s,
      0,
      0.012 * s,
      0.038 * s,
      0.042 * s,
      pal.trim,
      shadeHex(pal.trim, 0.72),
      { rotZ: sideSign * 0.28 },
    );
    // Elbow joint cap sphere (keeps joint seamless when bending!)
    ub.addEllipsoid(
      elbowOffset[0],
      elbowOffset[1],
      elbowOffset[2],
      0.046 * s,
      0.046 * s,
      0.046 * s,
      pal.suitMid,
      pal.suitBot,
      shadeHex(pal.suitBot, 0.78),
      { radialSegs: 8, heightRings: 4 },
    );
    upper.add(trackPart(ub));

    // --- FOREARM & WRIST CUFF ---
    const fb = new PolyMeshBuilder();
    fb.addCylinderBetween(
      [0, 0, 0],
      wristOffset,
      0.048 * s,
      0.044 * s,
      8,
      pal.suitBot,
      pal.suitMid,
    );
    // Sculpted wrist seal cuff ring
    fb.addCylinderBetween(
      [wristOffset[0] * 0.82, wristOffset[1] * 0.82, wristOffset[2] * 0.82],
      [wristOffset[0] * 1.02, wristOffset[1] * 1.02, wristOffset[2] * 1.02],
      0.049 * s,
      0.047 * s,
      8,
      shadeHex(pal.accent, 0.8),
      shadeHex(pal.accent, 1.18),
    );
    if (pal.neonStrips) {
      fb.addBox(
        sideSign * 0.046 * s,
        wristOffset[1] * 0.55,
        0.015 * s,
        0.014 * s,
        0.075 * s,
        0.016 * s,
        pal.neonStrips,
        pal.neonStrips,
        { bucket: 'emissive', rotZ: sideSign * 0.18 },
      );
    }
    forearm.add(trackPart(fb));

    // --- ARTICULATED HAND (Beveled Palm + Curled Fingers + Angled Thumb) ---
    const hb = new PolyMeshBuilder();
    const gloveTop = shadeHex(pal.glove, 1.18);
    const gloveBot = shadeHex(pal.glove, 0.65);
    hb.addBeveledBox(
      sideSign * 0.006 * s,
      -0.036 * s,
      0.008 * s,
      0.048 * s,
      0.068 * s,
      0.056 * s,
      0.01 * s,
      gloveTop,
      pal.glove,
      gloveBot,
      { rotZ: sideSign * 0.08 },
    );
    // Curled fingers tip block
    hb.addBeveledBox(
      sideSign * 0.002 * s,
      -0.074 * s,
      0.015 * s,
      0.038 * s,
      0.042 * s,
      0.044 * s,
      0.008 * s,
      pal.glove,
      gloveBot,
      shadeHex(pal.glove, 0.52),
      { rotX: 0.22 },
    );
    // Angled opposable thumb on inner +Z edge
    hb.addCylinderBetween(
      [-sideSign * 0.014 * s, -0.025 * s, 0.022 * s],
      [-sideSign * 0.036 * s, -0.064 * s, 0.036 * s],
      0.014 * s,
      0.011 * s,
      6,
      gloveBot,
      gloveTop,
    );
    hand.add(trackPart(hb));

    const handSocket = new THREE.Group();
    handSocket.position.set(0, -0.055 * s, 0.045 * s);
    hand.add(handSocket);

    return { upper, forearm, hand, handSocket };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // =========================================================================
  // 5. 3-JOINT ARTICULATED LEGS (Thigh -> Shin -> Sculpted Boot grounded at Y=0.0)
  // =========================================================================
  interface LegRig {
    thigh: THREE.Group;
    shin: THREE.Group;
    foot: THREE.Group;
  }

  const buildLeg = (sideSign: number): LegRig => {
    const thigh = new THREE.Group();
    thigh.position.set(sideSign * 0.086 * s, -0.01 * s, 0);
    pelvis.add(thigh);

    // Knee at world Y ≈ 0.245*s (relative -0.215*s from hip)
    const kneeOffset: [number, number, number] = [sideSign * 0.006 * s, -0.215 * s, 0.012 * s];
    const shin = new THREE.Group();
    shin.position.set(kneeOffset[0], kneeOffset[1], kneeOffset[2]);
    thigh.add(shin);

    // Ankle at world Y ≈ 0.088*s (relative -0.157*s from knee)
    const ankleOffset: [number, number, number] = [0, -0.157 * s, -0.012 * s];
    const foot = new THREE.Group();
    foot.position.set(ankleOffset[0], ankleOffset[1], ankleOffset[2]);
    shin.add(foot);

    // --- THIGH & KNEE PAD ---
    const tb = new PolyMeshBuilder();
    tb.addEllipsoid(
      0,
      0,
      0,
      0.07 * s,
      0.064 * s,
      0.072 * s,
      shadeHex(pal.pantsTop, 1.12),
      pal.pantsTop,
      pal.pantsBot,
      { radialSegs: 8, heightRings: 4 },
    );
    tb.addCylinderBetween(
      [0, -0.01 * s, 0],
      kneeOffset,
      0.072 * s,
      0.06 * s,
      8,
      pal.pantsBot,
      pal.pantsTop,
    );
    // Knee joint ball + sculpted beveled knee armor pad
    tb.addEllipsoid(
      kneeOffset[0],
      kneeOffset[1],
      kneeOffset[2],
      0.056 * s,
      0.054 * s,
      0.058 * s,
      pal.pantsTop,
      pal.pantsBot,
      shadeHex(pal.pantsBot, 0.78),
      { radialSegs: 8, heightRings: 4 },
    );
    tb.addBeveledBox(
      kneeOffset[0],
      kneeOffset[1] + 0.005 * s,
      kneeOffset[2] + 0.052 * s,
      0.074 * s,
      0.078 * s,
      0.026 * s,
      0.01 * s,
      shadeHex(pal.suitTop, 1.12),
      pal.pantsTop,
      pal.pantsBot,
    );
    thigh.add(trackPart(tb));

    // --- SHIN / LOWER LEG ---
    const sb = new PolyMeshBuilder();
    sb.addCylinderBetween(
      [0, 0, 0],
      ankleOffset,
      0.058 * s,
      0.05 * s,
      8,
      pal.pantsBot,
      pal.pantsTop,
    );
    if (pal.neonStrips) {
      sb.addBox(
        sideSign * 0.054 * s,
        ankleOffset[1] * 0.5,
        0.01 * s,
        0.014 * s,
        0.095 * s,
        0.016 * s,
        pal.neonStrips,
        pal.neonStrips,
        { bucket: 'emissive' },
      );
    }
    shin.add(trackPart(sb));

    // --- FOOT / SCULPTED SPACE BOOT (Bottom sole sits flush at world Y = 0.0!) ---
    // Foot local origin is at world Y = 0.47 - 0.01 - 0.215 - 0.157 = 0.088*s
    const footFloorY = -0.088 * s;
    const ftb = new PolyMeshBuilder();
    // Ankle boot collar
    ftb.addLathe(
      [
        { y: footFloorY + 0.048 * s, rx: 0.058 * s, rz: 0.064 * s, color: pal.bootTop },
        { y: footFloorY + 0.098 * s, rx: 0.056 * s, rz: 0.06 * s, color: shadeHex(pal.bootTop, 1.16) },
      ],
      8,
    );
    // White/trim front boot shin tongue
    ftb.addBeveledBox(
      0,
      footFloorY + 0.076 * s,
      0.052 * s,
      0.044 * s,
      0.052 * s,
      0.018 * s,
      0.005 * s,
      shadeHex(pal.trim, 1.15),
      pal.trim,
      shadeHex(pal.trim, 0.72),
    );
    // Main sculpted boot body (heel + vamp + tapered toe box)
    ftb.addTaperedBox(
      0,
      footFloorY + 0.022 * s,
      0.028 * s,
      0.106 * s,
      0.175 * s,
      0.088 * s,
      0.128 * s,
      0.056 * s,
      shadeHex(pal.bootTop, 1.18),
      pal.bootTop,
      pal.bootBot,
    );
    // Thick chamfered dark rubber tread sole resting flush at Y = 0.0
    ftb.addBeveledBox(
      0,
      footFloorY + 0.013 * s,
      0.03 * s,
      0.114 * s,
      0.026 * s,
      0.188 * s,
      0.008 * s,
      shadeHex(pal.bootBot, 1.15),
      pal.bootBot,
      shadeHex(pal.bootBot, 0.65),
    );
    foot.add(trackPart(ftb));

    return { thigh, shin, foot };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const bipedBones = {
    pelvis,
    torso,
    head: headPivot,
    leftUpperArm: leftArm.upper,
    leftForearm: leftArm.forearm,
    leftHand: leftArm.hand,
    rightUpperArm: rightArm.upper,
    rightForearm: rightArm.forearm,
    rightHand: rightArm.hand,
    leftThigh: leftLeg.thigh,
    leftShin: leftLeg.shin,
    leftFoot: leftLeg.foot,
    rightThigh: rightLeg.thigh,
    rightShin: rightLeg.shin,
    rightFoot: rightLeg.foot,
  };

  // V3 Animated Emissive signature per character (electric flicker on neon explorer, pulse on visors/LEDs)
  const charEmissiveSpec: EmissiveAnimSpec =
    id === 'chr_cave_neon'
      ? { mode: 'flicker', freq: 2.2, min: 0.55, max: 1.55, seed: 41.7 }
      : id === 'chr_trooper_blue' || id === 'chr_exo_heavy'
      ? { mode: 'pulse', freq: 1.4, min: 0.62, max: 1.32 }
      : { mode: 'pulse', freq: 0.85, min: 0.7, max: 1.15 };

  return {
    id,
    group: root,
    voxelCount: triCount,
    weaponMount: rightArm.handSocket,
    bodyPivot: pelvis,
    animate(anim, t) {
      animateBipedSkeleton(bipedBones, hipY, s, anim, t);
      mats.emissive.emissiveIntensity = evaluateEmissiveIntensity(charEmissiveSpec, t);
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// =========================================================================
// 2. LOW-POLY GOURAUD FAUNA RIGS V3 (7 Multi-Kind Articulated Mars Creatures)
//    - fau_blink_beetle : insect_hexapod (6 articulated legs + 5 blinking/waving/flickering dorsal lights!)
//    - fau_mars_wolf    : quadruped (4 articulated legs + tail + glowing predator eyes)
//    - fau_sky_hawk     : bird_flying (wide articulated flapping wings + tail + soaring dive)
//    - fau_mars_lizard  : reptile (4 sprawling articulated legs + S-curve crawl + tail)
//    - fau_desert_quail : bird_ground (articulated legs/wings + bobbing walk + foraging peck)
//    - fau_cave_mouse   : quadruped (4 articulated paws + radar ears + blinking cyan eyes)
//    - fau_mars_cobra   : serpent (articulated sinusoidal spine seg1-seg3 + flared cobra hood)
// =========================================================================
function buildFaunaRig(id: string): MicroVoxelRig {
  const mats = createRigGouraudMaterials();
  const disposables: { dispose: () => void }[] = [mats.solid, mats.emissive, mats.glass];
  const emissiveTracks: EmissiveAnimTrack[] = [];
  let triCount = 0;

  const trackPart = (b: PolyMeshBuilder): THREE.Group => {
    const built = b.buildGroup({ materials: mats, castShadow: true, receiveShadow: true });
    triCount += built.triangleCount;
    built.meshes.forEach((m) => disposables.push(m.geometry));
    return built.group;
  };

  const trackAnimatedBulb = (b: PolyMeshBuilder, spec: EmissiveAnimSpec): THREE.Group => {
    const mat = createAnimatedEmissiveMaterial(spec);
    disposables.push(mat);
    emissiveTracks.push({ material: mat, spec });
    const built = b.buildGroup({
      materials: { solid: mat, emissive: mat, glass: mat },
      castShadow: false,
      receiveShadow: false,
    });
    triCount += built.triangleCount;
    built.meshes.forEach((m) => disposables.push(m.geometry));
    return built.group;
  };

  const root = new THREE.Group();

  // --- A. MARS BLINK-BACK BEETLE (insect_hexapod, 6 articulated legs + 5 blinking dorsal pods!) ---
  if (id === 'fau_blink_beetle') {
    const baseY = 0.16;
    const thorax = new THREE.Group();
    thorax.position.y = baseY;
    root.add(thorax);

    const head = new THREE.Group();
    head.position.set(0, 0.02, 0.2);
    thorax.add(head);

    const abdomen = new THREE.Group();
    abdomen.position.set(0, 0.03, -0.06);
    thorax.add(abdomen);

    const antennaL = new THREE.Group();
    antennaL.position.set(-0.065, 0.05, 0.11);
    head.add(antennaL);
    const antennaR = new THREE.Group();
    antennaR.position.set(0.065, 0.05, 0.11);
    head.add(antennaR);

    // Armored metallic indigo-copper thorax
    const tb = new PolyMeshBuilder();
    tb.addEllipsoid(0, 0.03, 0.04, 0.17, 0.11, 0.18, 0x3b82f6, 0x1e293b, 0x0f172a, {
      radialSegs: 8,
      heightRings: 4,
    });
    // Copper-bronze pronotum collar shield
    tb.addTaperedBox(0, 0.05, 0.08, 0.24, 0.16, 0.18, 0.12, 0.075, 0xd97706, 0x92400e, 0x451a03);
    thorax.add(trackPart(tb));

    // Sculpted beetle head with pincer mandibles & glowing amber eyes
    const hb = new PolyMeshBuilder();
    hb.addEllipsoid(0, 0.01, 0.05, 0.12, 0.085, 0.12, 0x334155, 0x1e293b, 0x090d16, {
      radialSegs: 7,
      heightRings: 4,
    });
    hb.addConeSpike([-0.06, -0.01, 0.12], [-0.03, 0.0, 0.26], 0.028, 4, 0xb45309, 0xfef08a);
    hb.addConeSpike([0.06, -0.01, 0.12], [0.03, 0.0, 0.26], 0.028, 4, 0xb45309, 0xfef08a);
    head.add(trackPart(hb));

    // Glowing emerald compound eyes (subtle pulse)
    const eyeB = new PolyMeshBuilder();
    eyeB.addEllipsoid(-0.09, 0.03, 0.09, 0.03, 0.028, 0.03, 0x6ee7b7, 0x10b981, 0x047857, {
      radialSegs: 5,
      heightRings: 3,
      bucket: 'emissive',
    });
    eyeB.addEllipsoid(0.09, 0.03, 0.09, 0.03, 0.028, 0.03, 0x6ee7b7, 0x10b981, 0x047857, {
      radialSegs: 5,
      heightRings: 3,
      bucket: 'emissive',
    });
    head.add(
      trackAnimatedBulb(eyeB, { mode: 'pulse', freq: 1.8, min: 0.45, max: 1.5, color: 0x34d399 }),
    );

    // Twitching segmented antennae with glowing tips
    for (const [side, ant] of [
      [-1, antennaL],
      [1, antennaR],
    ] as const) {
      const ab = new PolyMeshBuilder();
      ab.addCylinderBetween([0, 0, 0], [side * 0.09, 0.08, 0.13], 0.014, 0.01, 4, 0x92400e, 0xf59e0b);
      ab.addCylinderBetween(
        [side * 0.09, 0.08, 0.13],
        [side * 0.14, 0.04, 0.23],
        0.01,
        0.008,
        4,
        0xf59e0b,
        0xfef08a,
      );
      ant.add(trackPart(ab));
    }

    // Domed wing-case (elytra) abdomen
    const abdB = new PolyMeshBuilder();
    abdB.addEllipsoid(0, 0.06, -0.18, 0.22, 0.15, 0.28, 0x312e81, 0x1e1b4b, 0x090d16, {
      radialSegs: 9,
      heightRings: 5,
    });
    // Metallic copper center seam rib
    abdB.addBox(0, 0.17, -0.18, 0.032, 0.06, 0.46, 0xf59e0b, 0x78350f);
    abdomen.add(trackPart(abdB));

    // 5 INDEPENDENTLY ANIMATED BIOLUMINESCENT DORSAL PODS ON ITS BACK!
    const dorsalPods: {
      pos: [number, number, number];
      rx: number;
      ry: number;
      rz: number;
      cTop: number;
      cMid: number;
      spec: EmissiveAnimSpec;
    }[] = [
      {
        pos: [-0.11, 0.16, -0.07],
        rx: 0.055,
        ry: 0.045,
        rz: 0.065,
        cTop: 0xa5f3fc,
        cMid: 0x22d3ee,
        spec: { mode: 'blink', freq: 2.3, phase: 0.0, min: 0.04, max: 2.1, duty: 0.44, color: 0x22d3ee },
      },
      {
        pos: [0.11, 0.16, -0.07],
        rx: 0.055,
        ry: 0.045,
        rz: 0.065,
        cTop: 0xfef08a,
        cMid: 0xf59e0b,
        spec: { mode: 'blink', freq: 2.3, phase: 1.55, min: 0.04, max: 2.1, duty: 0.44, color: 0xf59e0b },
      },
      {
        pos: [-0.115, 0.155, -0.24],
        rx: 0.055,
        ry: 0.045,
        rz: 0.065,
        cTop: 0xa7f3d0,
        cMid: 0x10b981,
        spec: { mode: 'wave', freq: 1.9, phase: 3.1, min: 0.05, max: 2.0, color: 0x34d399 },
      },
      {
        pos: [0.115, 0.155, -0.24],
        rx: 0.055,
        ry: 0.045,
        rz: 0.065,
        cTop: 0xa5f3fc,
        cMid: 0x38bdf8,
        spec: { mode: 'blink', freq: 2.3, phase: 4.65, min: 0.04, max: 2.1, duty: 0.44, color: 0x38bdf8 },
      },
      {
        // Rear tail firefly-lantern with organic random flicker!
        pos: [0, 0.08, -0.44],
        rx: 0.072,
        ry: 0.055,
        rz: 0.065,
        cTop: 0xfef08a,
        cMid: 0xf97316,
        spec: { mode: 'flicker', freq: 2.6, phase: 0.5, min: 0.08, max: 2.3, seed: 73.1, color: 0xfbbf24 },
      },
    ];

    for (const pod of dorsalPods) {
      const pb = new PolyMeshBuilder();
      pb.addEllipsoid(pod.pos[0], pod.pos[1], pod.pos[2], pod.rx, pod.ry, pod.rz, pod.cTop, pod.cMid, pod.cMid, {
        radialSegs: 6,
        heightRings: 3,
        bucket: 'emissive',
      });
      abdomen.add(trackAnimatedBulb(pb, pod.spec));
    }

    // 6 FULLY ARTICULATED JOINTED HEXAPOD LEGS (legL1..3, legR1..3)
    const buildInsectLeg = (side: -1 | 1, zAttach: number, forwardSweep: number) => {
      const leg = new THREE.Group();
      leg.position.set(side * 0.15, -0.01, zAttach);
      thorax.add(leg);
      const lb = new PolyMeshBuilder();
      const knee: [number, number, number] = [side * 0.14, 0.05, forwardSweep * 0.09];
      const foot: [number, number, number] = [side * 0.24, -baseY + 0.01, forwardSweep * 0.16];
      lb.addCylinderBetween([0, 0, 0], knee, 0.025, 0.02, 5, 0x78350f, 0xd97706);
      lb.addCylinderBetween(knee, foot, 0.02, 0.012, 5, 0xb45309, 0x1e293b);
      leg.add(trackPart(lb));
      return leg;
    };

    const hexBones = {
      thorax,
      head,
      abdomen,
      antennaL,
      antennaR,
      legL1: buildInsectLeg(-1, 0.14, 1.0),
      legL2: buildInsectLeg(-1, 0.01, 0.0),
      legL3: buildInsectLeg(-1, -0.14, -1.0),
      legR1: buildInsectLeg(1, 0.14, 1.0),
      legR2: buildInsectLeg(1, 0.01, 0.0),
      legR3: buildInsectLeg(1, -0.14, -1.0),
    };

    return {
      id,
      group: root,
      voxelCount: triCount,
      bodyPivot: thorax,
      animate(anim, t) {
        animateInsectHexapodSkeleton(hexBones, baseY, anim, t);
        updateEmissiveTracks(emissiveTracks, t);
      },
      dispose() {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // --- B. MARS DUNE WOLF (quadruped — 4 articulated legs, head, wagging tail, glowing eyes) ---
  if (id === 'fau_mars_wolf') {
    const baseY = 0.38;
    const body = new THREE.Group();
    body.position.y = baseY;
    root.add(body);

    const head = new THREE.Group();
    head.position.set(0, 0.14, 0.34);
    body.add(head);

    const tail = new THREE.Group();
    tail.position.set(0, 0.06, -0.34);
    body.add(tail);

    // Muscular slate-rust wolf torso + ruff mane
    const bb = new PolyMeshBuilder();
    bb.addEllipsoid(0, 0.02, -0.02, 0.16, 0.16, 0.36, 0x9a3412, 0x64748b, 0x1e293b, {
      radialSegs: 8,
      heightRings: 4,
    });
    bb.addEllipsoid(0, 0.06, 0.18, 0.18, 0.17, 0.18, 0xc2410c, 0x7c2d12, 0x334155, {
      radialSegs: 7,
      heightRings: 4,
    });
    body.add(trackPart(bb));

    // Angular canine skull, snout, pointed ears & glowing amber predator eyes
    const hb = new PolyMeshBuilder();
    hb.addEllipsoid(0, 0.04, 0.02, 0.115, 0.105, 0.13, 0xb45309, 0x64748b, 0x334155, {
      radialSegs: 7,
      heightRings: 4,
    });
    hb.addConeSpike([0, 0.01, 0.08], [0, -0.01, 0.31], 0.068, 5, 0x475569, 0x0f172a, {
      midColor: 0x94a3b8,
      midRadiusRatio: 0.62,
    });
    hb.addConeSpike([-0.07, 0.11, -0.01], [-0.1, 0.25, 0.01], 0.042, 4, 0x7c2d12, 0xfb923c);
    hb.addConeSpike([0.07, 0.11, -0.01], [0.1, 0.25, 0.01], 0.042, 4, 0x7c2d12, 0xfb923c);
    head.add(trackPart(hb));

    const eyeB = new PolyMeshBuilder();
    eyeB.addBox(-0.068, 0.065, 0.11, 0.032, 0.026, 0.028, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    eyeB.addBox(0.068, 0.065, 0.11, 0.032, 0.026, 0.028, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    head.add(
      trackAnimatedBulb(eyeB, { mode: 'pulse', freq: 1.5, min: 0.55, max: 1.8, color: 0xfbbf24 }),
    );

    // Bushy wolf tail
    const tb = new PolyMeshBuilder();
    tb.addConeSpike([0, 0, 0], [0, -0.09, -0.38], 0.078, 5, 0x7c2d12, 0xe2e8f0, {
      midColor: 0x9a3412,
      midRadiusRatio: 0.72,
    });
    tail.add(trackPart(tb));

    // 4 articulated quadruped legs
    const buildWolfLeg = (sx: number, sz: number) => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.125, -0.04, sz);
      body.add(leg);
      const lb = new PolyMeshBuilder();
      lb.addCylinderBetween([0, 0, 0], [0, -0.18, -0.02], 0.048, 0.034, 6, 0x7c2d12, 0x475569);
      lb.addCylinderBetween([0, -0.18, -0.02], [0, -0.33, 0.02], 0.034, 0.026, 5, 0x475569, 0x1e293b);
      lb.addEllipsoid(0, -0.33, 0.04, 0.038, 0.024, 0.055, 0x334155, 0x1e293b, 0x090d16, {
        radialSegs: 5,
        heightRings: 3,
      });
      leg.add(trackPart(lb));
      return leg;
    };

    const quadBones = {
      body,
      head,
      tail,
      frontLeftLeg: buildWolfLeg(-1, 0.22),
      frontRightLeg: buildWolfLeg(1, 0.22),
      backLeftLeg: buildWolfLeg(-1, -0.22),
      backRightLeg: buildWolfLeg(1, -0.22),
    };

    return {
      id,
      group: root,
      voxelCount: triCount,
      bodyPivot: body,
      animate(anim, t) {
        animateQuadrupedSkeleton(quadBones, baseY, anim, t);
        updateEmissiveTracks(emissiveTracks, t);
      },
      dispose() {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // --- C. MARS DUST HAWK (bird_flying — articulated wide flapping wings, tail & dive tuck) ---
  if (id === 'fau_sky_hawk') {
    const baseY = 0.42;
    const body = new THREE.Group();
    body.position.y = baseY;
    root.add(body);

    const head = new THREE.Group();
    head.position.set(0, 0.06, 0.24);
    body.add(head);

    const tail = new THREE.Group();
    tail.position.set(0, 0.01, -0.25);
    body.add(tail);

    const leftWing = new THREE.Group();
    leftWing.position.set(-0.12, 0.04, 0.04);
    body.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(0.12, 0.04, 0.04);
    body.add(rightWing);

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.06, -0.09, -0.04);
    body.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.06, -0.09, -0.04);
    body.add(rightLeg);

    // Aerodynamic raptor torso
    const bb = new PolyMeshBuilder();
    bb.addEllipsoid(0, 0, 0, 0.13, 0.11, 0.28, 0xd97706, 0x92400e, 0x1c1917, {
      radialSegs: 7,
      heightRings: 4,
    });
    body.add(trackPart(bb));

    // Fierce hawk head & hooked golden beak
    const hb = new PolyMeshBuilder();
    hb.addEllipsoid(0, 0.02, 0.02, 0.082, 0.075, 0.1, 0xfef3c7, 0xd97706, 0x78350f, {
      radialSegs: 7,
      heightRings: 4,
    });
    hb.addConeSpike([0, 0.0, 0.09], [0, -0.055, 0.22], 0.038, 4, 0xf59e0b, 0x1c1917);
    head.add(trackPart(hb));

    const eyeB = new PolyMeshBuilder();
    eyeB.addBox(-0.062, 0.035, 0.06, 0.024, 0.022, 0.024, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    eyeB.addBox(0.062, 0.035, 0.06, 0.024, 0.022, 0.024, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    head.add(
      trackAnimatedBulb(eyeB, { mode: 'pulse', freq: 2.0, min: 0.5, max: 1.6, color: 0xfef08a }),
    );

    // Fanned wedge tail feathers
    const tb = new PolyMeshBuilder();
    tb.addTaperedBox(0, 0, -0.14, 0.14, 0.28, 0.28, 0.28, 0.035, 0xb45309, 0x451a03, 0x1c1917);
    tail.add(trackPart(tb));

    // Wide sculpted sweeping wings (primary + outer tips)
    for (const [side, wing] of [
      [-1, leftWing],
      [1, rightWing],
    ] as const) {
      const wb = new PolyMeshBuilder();
      wb.addTaperedBox(
        side * 0.24,
        0,
        -0.02,
        0.48,
        0.26,
        0.44,
        0.2,
        0.045,
        0xc2410c,
        0x78350f,
        0x1c1917,
      );
      wb.addConeSpike(
        [side * 0.44, 0.01, 0.02],
        [side * 0.82, 0.04, -0.12],
        0.09,
        4,
        0x451a03,
        0x1c1917,
      );
      wing.add(trackPart(wb));
    }

    // Tucked raptor talons
    for (const leg of [leftLeg, rightLeg]) {
      const lb = new PolyMeshBuilder();
      lb.addCylinderBetween([0, 0, 0], [0, -0.14, 0.03], 0.024, 0.016, 4, 0xf59e0b, 0x92400e);
      leg.add(trackPart(lb));
    }

    const birdBones = { body, head, tail, leftWing, rightWing, leftLeg, rightLeg };

    return {
      id,
      group: root,
      voxelCount: triCount,
      bodyPivot: body,
      animate(anim, t) {
        animateBirdFlyingSkeleton(birdBones, baseY, anim, t);
        updateEmissiveTracks(emissiveTracks, t);
      },
      dispose() {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // --- D. MARS TERRACOTTA LIZARD (reptile — 4 articulated sprawling legs + S-curve crawl!) ---
  if (id === 'fau_mars_lizard') {
    const baseY = 0.14;
    const body = new THREE.Group();
    body.position.y = baseY;
    root.add(body);

    const head = new THREE.Group();
    head.position.set(0, 0.07, 0.24);
    body.add(head);

    const tail = new THREE.Group();
    tail.position.set(0, 0.03, -0.22);
    body.add(tail);

    const bb = new PolyMeshBuilder();
    bb.addEllipsoid(0, 0.04, 0, 0.16, 0.11, 0.26, 0xfb923c, 0xd9532f, 0x7c2d12, {
      radialSegs: 7,
      heightRings: 4,
    });
    bb.addConeSpike([0, 0.13, 0.08], [0, 0.21, 0.05], 0.035, 4, 0xc2410c, 0xfef08a);
    bb.addConeSpike([0, 0.13, -0.02], [0, 0.22, -0.06], 0.038, 4, 0xc2410c, 0xfef08a);
    bb.addConeSpike([0, 0.11, -0.12], [0, 0.19, -0.16], 0.032, 4, 0xc2410c, 0xfef08a);
    body.add(trackPart(bb));

    const buildSprawlLeg = (sx: number, sz: number) => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.12, 0.02, sz);
      body.add(leg);
      const lb = new PolyMeshBuilder();
      lb.addCylinderBetween([0, 0, 0], [sx * 0.13, -0.14, 0.04], 0.038, 0.026, 5, 0xd9532f, 0x7c2d12);
      leg.add(trackPart(lb));
      return leg;
    };

    const hb = new PolyMeshBuilder();
    hb.addConeSpike([0, 0, -0.02], [0, 0.01, 0.26], 0.11, 5, 0xd9532f, 0xfb923c, {
      midColor: 0xea580c,
      midRadiusRatio: 0.72,
    });
    head.add(trackPart(hb));

    const eyeB = new PolyMeshBuilder();
    eyeB.addEllipsoid(-0.065, 0.065, 0.06, 0.03, 0.03, 0.03, 0xfef08a, 0xf59e0b, 0x78350f, {
      radialSegs: 5,
      heightRings: 3,
      bucket: 'emissive',
    });
    eyeB.addEllipsoid(0.065, 0.065, 0.06, 0.03, 0.03, 0.03, 0xfef08a, 0xf59e0b, 0x78350f, {
      radialSegs: 5,
      heightRings: 3,
      bucket: 'emissive',
    });
    head.add(
      trackAnimatedBulb(eyeB, { mode: 'pulse', freq: 1.6, min: 0.45, max: 1.55, color: 0xf59e0b }),
    );

    const tb = new PolyMeshBuilder();
    tb.addConeSpike([0, 0, 0.02], [0.04, 0.02, -0.38], 0.085, 5, 0xb45309, 0x7c2d12, {
      midColor: 0xd9532f,
      midRadiusRatio: 0.55,
    });
    tail.add(trackPart(tb));

    const repBones = {
      body,
      head,
      tail,
      frontLeftLeg: buildSprawlLeg(-1, 0.14),
      frontRightLeg: buildSprawlLeg(1, 0.14),
      backLeftLeg: buildSprawlLeg(-1, -0.14),
      backRightLeg: buildSprawlLeg(1, -0.14),
    };

    return {
      id,
      group: root,
      voxelCount: triCount,
      bodyPivot: body,
      animate(anim, t) {
        animateReptileSkeleton(repBones, baseY, anim, t);
        updateEmissiveTracks(emissiveTracks, t);
      },
      dispose() {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // --- E. DESERT QUAIL (bird_ground — articulated legs & wings, bobbing walk, foraging peck) ---
  if (id === 'fau_desert_quail') {
    const baseY = 0.22;
    const body = new THREE.Group();
    body.position.y = baseY;
    root.add(body);

    const head = new THREE.Group();
    head.position.set(0, 0.18, 0.14);
    body.add(head);

    const tail = new THREE.Group();
    tail.position.set(0, 0.08, -0.17);
    body.add(tail);

    const leftWing = new THREE.Group();
    leftWing.position.set(-0.14, 0.07, -0.01);
    body.add(leftWing);

    const rightWing = new THREE.Group();
    rightWing.position.set(0.14, 0.07, -0.01);
    body.add(rightWing);

    const leftLeg = new THREE.Group();
    leftLeg.position.set(-0.06, -0.06, 0);
    body.add(leftLeg);

    const rightLeg = new THREE.Group();
    rightLeg.position.set(0.06, -0.06, 0);
    body.add(rightLeg);

    const bb = new PolyMeshBuilder();
    bb.addEllipsoid(0, 0.06, 0, 0.16, 0.15, 0.2, 0xc29568, 0x8a5e3c, 0x4a2f1d, {
      radialSegs: 7,
      heightRings: 4,
    });
    body.add(trackPart(bb));

    for (const [side, wing] of [
      [-1, leftWing],
      [1, rightWing],
    ] as const) {
      const wb = new PolyMeshBuilder();
      wb.addTaperedBox(side * 0.03, -0.09, -0.01, 0.06, 0.22, 0.04, 0.16, 0.14, 0xa87951, 0x754b2c, 0x3f2414);
      wing.add(trackPart(wb));
    }

    for (const leg of [leftLeg, rightLeg]) {
      const lb = new PolyMeshBuilder();
      lb.addCylinderBetween([0, 0, 0], [0, -0.16, 0.02], 0.022, 0.018, 4, 0xd97706, 0x92400e);
      leg.add(trackPart(lb));
    }

    const hb = new PolyMeshBuilder();
    hb.addEllipsoid(0, 0.03, 0, 0.095, 0.095, 0.1, 0xd6b08c, 0x8a5e3c, 0x523420, {
      radialSegs: 7,
      heightRings: 4,
    });
    hb.addConeSpike([0, 0.01, 0.08], [0, -0.01, 0.21], 0.036, 4, 0xf59e0b, 0xfef08a);
    hb.addConeSpike([0, 0.11, 0.02], [0, 0.23, 0.09], 0.026, 4, 0x3b2314, 0x1c1917);
    hb.addBox(-0.08, 0.04, 0.04, 0.026, 0.026, 0.026, 0x0f172a, 0x0f172a);
    hb.addBox(0.08, 0.04, 0.04, 0.026, 0.026, 0.026, 0x0f172a, 0x0f172a);
    head.add(trackPart(hb));

    const tb = new PolyMeshBuilder();
    tb.addConeSpike([0, 0, 0], [0, 0.12, -0.19], 0.075, 4, 0x5c3c24, 0xc29568);
    tail.add(trackPart(tb));

    const birdBones = { body, head, tail, leftWing, rightWing, leftLeg, rightLeg };

    return {
      id,
      group: root,
      voxelCount: triCount,
      bodyPivot: body,
      animate(anim, t) {
        animateBirdGroundSkeleton(birdBones, baseY, anim, t);
      },
      dispose() {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // --- F. BIG-EAR CAVE MOUSE (quadruped — 4 articulated paws + blinking cyan eyes) ---
  if (id === 'fau_cave_mouse') {
    const baseY = 0.14;
    const body = new THREE.Group();
    body.position.y = baseY;
    root.add(body);

    const head = new THREE.Group();
    head.position.set(0, 0.08, 0.17);
    body.add(head);

    const tail = new THREE.Group();
    tail.position.set(0, 0.02, -0.18);
    body.add(tail);

    const bb = new PolyMeshBuilder();
    bb.addEllipsoid(0, 0.04, 0, 0.15, 0.13, 0.2, 0x94a3b8, 0x64748b, 0x334155, {
      radialSegs: 7,
      heightRings: 4,
    });
    body.add(trackPart(bb));

    const buildPaw = (sx: number, sz: number) => {
      const leg = new THREE.Group();
      leg.position.set(sx * 0.085, -0.02, sz);
      body.add(leg);
      const lb = new PolyMeshBuilder();
      lb.addEllipsoid(0, -0.07, 0.01, 0.042, 0.045, 0.058, 0xfda4af, 0xf472b6, 0x9d174d, {
        radialSegs: 5,
        heightRings: 3,
      });
      leg.add(trackPart(lb));
      return leg;
    };

    const hb = new PolyMeshBuilder();
    hb.addConeSpike([0, 0, -0.04], [0, -0.01, 0.22], 0.11, 6, 0x64748b, 0xfda4af, {
      midColor: 0x94a3b8,
      midRadiusRatio: 0.72,
    });
    hb.addEllipsoid(-0.12, 0.11, -0.02, 0.095, 0.105, 0.032, 0xfda4af, 0x94a3b8, 0x475569, {
      radialSegs: 6,
      heightRings: 3,
      frontColor: 0xf472b6,
    });
    hb.addEllipsoid(0.12, 0.11, -0.02, 0.095, 0.105, 0.032, 0xfda4af, 0x94a3b8, 0x475569, {
      radialSegs: 6,
      heightRings: 3,
      frontColor: 0xf472b6,
    });
    head.add(trackPart(hb));

    const eyeB = new PolyMeshBuilder();
    eyeB.addBox(-0.06, 0.035, 0.09, 0.028, 0.028, 0.028, 0x38bdf8, 0x0f172a, { bucket: 'emissive' });
    eyeB.addBox(0.06, 0.035, 0.09, 0.028, 0.028, 0.028, 0x38bdf8, 0x0f172a, { bucket: 'emissive' });
    head.add(
      trackAnimatedBulb(eyeB, { mode: 'blink', freq: 0.45, duty: 0.88, min: 0.08, max: 1.65, color: 0x38bdf8 }),
    );

    const tb = new PolyMeshBuilder();
    tb.addCylinderBetween([0, 0, 0], [0.06, 0.05, -0.22], 0.026, 0.018, 5, 0xf472b6, 0xfda4af);
    tb.addCylinderBetween([0.06, 0.05, -0.22], [-0.04, 0.11, -0.4], 0.018, 0.01, 5, 0xfda4af, 0xfbcfe8);
    tail.add(trackPart(tb));

    const quadBones = {
      body,
      head,
      tail,
      frontLeftLeg: buildPaw(-1, 0.1),
      frontRightLeg: buildPaw(1, 0.1),
      backLeftLeg: buildPaw(-1, -0.1),
      backRightLeg: buildPaw(1, -0.1),
    };

    return {
      id,
      group: root,
      voxelCount: triCount,
      bodyPivot: body,
      animate(anim, t) {
        animateQuadrupedSkeleton(quadBones, baseY, anim, t);
        updateEmissiveTracks(emissiveTracks, t);
      },
      dispose() {
        disposables.forEach((d) => d.dispose());
      },
    };
  }

  // --- G. BANDED CANYON COBRA (serpent — multi-segment sinusoidal spine + flared hood!) ---
  const baseY = 0.06;
  const body = new THREE.Group();
  body.position.y = baseY;
  root.add(body);

  const head = new THREE.Group();
  head.position.set(0, 0.04, 0.16);
  body.add(head);

  const seg1 = new THREE.Group();
  seg1.position.set(0, 0.04, 0.04);
  body.add(seg1);

  const seg2 = new THREE.Group();
  seg2.position.set(0, 0, -0.2);
  seg1.add(seg2);

  const seg3 = new THREE.Group();
  seg3.position.set(0, 0, -0.2);
  seg2.add(seg3);

  const tail = new THREE.Group();
  tail.position.set(0, 0, -0.18);
  seg3.add(tail);

  // Rising banded cobra hood & head
  const hb = new PolyMeshBuilder();
  hb.addLathe(
    [
      { y: 0, rx: 0.068, rz: 0.068, color: 0x1e293b },
      { y: 0.14, rx: 0.064, rz: 0.064, color: 0xf97316 },
      { y: 0.28, rx: 0.18, rz: 0.068, color: 0x1e293b, frontColor: 0xfbbf24 },
      { y: 0.4, rx: 0.135, rz: 0.072, color: 0xf97316, frontColor: 0xfef08a },
      { y: 0.48, rx: 0.076, rz: 0.108, cz: 0.04, color: 0x1e293b },
    ],
    6,
  );
  hb.addConeSpike([0, 0.41, 0.11], [0, 0.37, 0.25], 0.016, 3, 0xef4444, 0xfca5a5);
  head.add(trackPart(hb));

  const eyeB = new PolyMeshBuilder();
  eyeB.addBox(-0.052, 0.45, 0.11, 0.028, 0.028, 0.028, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
  eyeB.addBox(0.052, 0.45, 0.11, 0.028, 0.028, 0.028, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
  head.add(
    trackAnimatedBulb(eyeB, { mode: 'flicker', freq: 1.6, min: 0.45, max: 1.9, seed: 29.4, color: 0xfbbf24 }),
  );

  // Articulated banded serpent spine segments (seg1 -> seg2 -> seg3 -> tail)
  const addSpineSeg = (parent: THREE.Group, r0: number, r1: number, len: number, c0: number, c1: number) => {
    const sb = new PolyMeshBuilder();
    sb.addCylinderBetween([0, 0, 0.04], [0, 0, -len], r0, r1, 6, c0, c1);
    parent.add(trackPart(sb));
  };
  addSpineSeg(seg1, 0.074, 0.07, 0.22, 0xf97316, 0x1e293b);
  addSpineSeg(seg2, 0.07, 0.062, 0.22, 0x1e293b, 0xf97316);
  addSpineSeg(seg3, 0.062, 0.048, 0.2, 0xf97316, 0x1e293b);

  const tb = new PolyMeshBuilder();
  tb.addConeSpike([0, 0, 0.03], [0, 0.01, -0.26], 0.048, 5, 0x1e293b, 0xfbbf24, {
    midColor: 0xf97316,
    midRadiusRatio: 0.55,
  });
  tail.add(trackPart(tb));

  const serpentBones = { body, head, seg1, seg2, seg3, tail };

  return {
    id,
    group: root,
    voxelCount: triCount,
    bodyPivot: body,
    animate(anim, t) {
      animateSerpentSkeleton(serpentBones, baseY, anim, t);
      updateEmissiveTracks(emissiveTracks, t);
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// =========================================================================
// 3. STATIC OBJECT LOW-POLY GOURAUD BUILDERS (Flora, Rocks, Weapons, Items)
//    Cached for instant chunk merging in openWorld.ts & zero voxel cubes!
// =========================================================================
const staticPolyCache = new Map<string, PolyBuildResult>();

export function buildStaticObjectPolyData(id: string): PolyBuildResult {
  const cached = staticPolyCache.get(id);
  if (cached) return cached;

  const b = new PolyMeshBuilder();

  if (id === 'flo_mars_fern') {
    // Lush sweeping Mars desert palm fern (9 sculpted arched Gouraud fronds)
    b.addEllipsoid(0, 0.08, 0, 0.16, 0.11, 0.16, 0x6b4e2e, 0x4a331d, 0x2b1c10, { radialSegs: 6, heightRings: 3 });
    for (let i = 0; i < 9; i++) {
      const yaw = (i / 9) * Math.PI * 2 + (i % 2) * 0.18;
      const inner = i % 2 === 0;
      b.addLeafFrond(
        [0, 0.12, 0],
        yaw,
        inner ? 0.56 : 0.72,
        inner ? 0.22 : 0.26,
        inner ? 0.46 : 0.34,
        inner ? 0.12 : 0.18,
        0x2d4a1e,
        0x5a8232,
        0x9cc044,
      );
    }
  } else if (id === 'flo_red_agave') {
    // Crimson desert agave rosette
    b.addEllipsoid(0, 0.07, 0, 0.14, 0.10, 0.14, 0x7f1d1d, 0x5c1414, 0x3b0b0b, { radialSegs: 6, heightRings: 3 });
    for (let i = 0; i < 10; i++) {
      const yaw = (i / 10) * Math.PI * 2;
      const tall = i % 2 === 0;
      const dist = tall ? 0.42 : 0.54;
      const tipY = tall ? 0.52 : 0.28;
      b.addConeSpike(
        [Math.cos(yaw) * 0.05, 0.08, Math.sin(yaw) * 0.05],
        [Math.cos(yaw) * dist, tipY, Math.sin(yaw) * dist],
        0.078,
        4,
        0x7f1d1d,
        0xfb923c,
        { midColor: 0xdc2626, midRadiusRatio: 0.58 },
      );
    }
  } else if (id === 'flo_barrel_cactus') {
    // Cluster of 3 ribbed flowering barrel cacti
    const pods: [number, number, number, number][] = [
      [0, 0, 0.24, 0.38],
      [0.24, 0.10, 0.16, 0.26],
      [-0.21, -0.11, 0.17, 0.28],
    ];
    for (const [px, pz, r, h] of pods) {
      b.addLathe(
        [
          { y: 0.0, rx: r * 0.75, cx: px, cz: pz, color: 0x14331b },
          { y: h * 0.35, rx: r * 1.04, cx: px, cz: pz, color: 0x1e5c2c },
          { y: h * 0.78, rx: r * 0.96, cx: px, cz: pz, color: 0x3d8a3f },
          { y: h, rx: r * 0.52, cx: px, cz: pz, color: 0x65a34e },
        ],
        8,
      );
      // Vibrant orange crown flower
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        b.addConeSpike(
          [px, h - 0.01, pz],
          [px + Math.cos(a) * r * 0.58, h + 0.12, pz + Math.sin(a) * r * 0.58],
          0.042,
          3,
          0xea580c,
          0xfef08a,
        );
      }
    }
  } else if (id === 'flo_glow_shroom') {
    // Trio of bioluminescent cave mushrooms (violet caps + glowing cyan studs)
    const shrooms: [number, number, number, number, number][] = [
      [0, 0, 0.52, 0.24, 0.06],
      [0.22, 0.12, 0.36, 0.18, -0.05],
      [-0.20, -0.10, 0.32, 0.16, 0.04],
    ];
    for (const [sx, sz, h, capR, lean] of shrooms) {
      b.addCylinderBetween([sx, 0, sz], [sx + lean, h * 0.85, sz], capR * 0.26, capR * 0.18, 6, 0x312e81, 0xa5b4fc);
      b.addEllipsoid(sx + lean, h * 0.86, sz, capR, capR * 0.58, capR, 0x8b5cf6, 0x4f46e5, 0x1e1b4b, {
        radialSegs: 7,
        heightRings: 3,
        startRatio: 0.42,
      });
      // Glowing cyan bioluminescent cap gem + gill ring
      b.addConeSpike(
        [sx + lean, h * 0.86 + capR * 0.42, sz],
        [sx + lean, h * 0.86 + capR * 0.76, sz],
        capR * 0.28,
        5,
        0x06b6d4,
        0xa5f3fc,
        { bucket: 'emissive' },
      );
      for (let g = 0; g < 3; g++) {
        const ga = (g / 3) * Math.PI * 2 + sx * 4;
        b.addBox(
          sx + lean + Math.cos(ga) * capR * 0.55,
          h * 0.86 + capR * 0.26,
          sz + Math.sin(ga) * capR * 0.55,
          0.045,
          0.035,
          0.045,
          0x67e8f9,
          0x0891b2,
          { bucket: 'emissive' },
        );
      }
    }
  } else if (id === 'flo_mars_tall_tree') {
    // Static chunk fallback for Tall Mars Silica Tree (live world uses articulated buildFloraRig!)
    b.addLathe(
      [
        { y: 0.0, rx: 0.28, color: 0x3b2314 },
        { y: 0.45, rx: 0.2, color: 0x5c341d },
        { y: 1.15, rx: 0.15, cx: 0.06, color: 0x7c4527 },
        { y: 1.82, rx: 0.11, cx: 0.02, color: 0x9a5833 },
      ],
      7,
    );
    b.addEllipsoid(0.02, 2.08, 0, 0.88, 0.42, 0.88, 0x34d399, 0x0f766e, 0x064e3b, { radialSegs: 8, heightRings: 4 });
    b.addEllipsoid(-0.28, 2.38, 0.22, 0.56, 0.34, 0.56, 0x6ee7b7, 0x10b981, 0x065f46, { radialSegs: 7, heightRings: 3 });
    b.addEllipsoid(0.3, 2.44, -0.18, 0.52, 0.32, 0.52, 0x6ee7b7, 0x14b8a6, 0x0f766e, { radialSegs: 7, heightRings: 3 });
    b.addEllipsoid(0, 2.62, 0, 0.46, 0.28, 0.46, 0xa7f3d0, 0x34d399, 0x047857, { radialSegs: 7, heightRings: 3 });
  } else if (id === 'flo_cave_fern') {
    // Dark teal cavern fern with luminous cyan tips
    b.addEllipsoid(0, 0.07, 0, 0.18, 0.10, 0.18, 0x334155, 0x1e293b, 0x0f172a, { radialSegs: 6, heightRings: 3 });
    for (let i = 0; i < 8; i++) {
      const yaw = (i / 8) * Math.PI * 2;
      b.addLeafFrond([0, 0.11, 0], yaw, 0.58, 0.20, 0.38, 0.14, 0x0f2933, 0x0e7490, 0x22d3ee);
      // Glowing cyan tip crystal bud
      b.addConeSpike(
        [Math.cos(yaw) * 0.48, 0.34, Math.sin(yaw) * 0.48],
        [Math.cos(yaw) * 0.62, 0.24, Math.sin(yaw) * 0.62],
        0.035,
        4,
        0x06b6d4,
        0xa5f3fc,
        { bucket: 'emissive' },
      );
    }
  } else if (id === 'env_mesa_rock') {
    // Layered wind-eroded Martian terracotta mesa boulder
    b.addLathe(
      [
        { y: 0.0, rx: 0.58, rz: 0.50, color: 0x6b2714 },
        { y: 0.24, rx: 0.52, rz: 0.46, cx: 0.03, color: 0xa63f21, frontColor: 0xc24d27 },
        { y: 0.52, rx: 0.40, rz: 0.36, cx: -0.02, color: 0xd96632, frontColor: 0xeb7f47 },
        { y: 0.72, rx: 0.31, rz: 0.27, color: 0xf09359 },
      ],
      7,
    );
    b.addEllipsoid(0.32, 0.16, 0.22, 0.24, 0.19, 0.20, 0xe07843, 0x9c3b1e, 0x5c1f0e, {
      radialSegs: 6,
      heightRings: 3,
      jitter: 0.16,
      jitterSeed: 11,
    });
  } else if (id === 'env_crystal_node') {
    // Dark cavern basalt rock pierced by glowing cyan crystal spires
    b.addEllipsoid(0, 0.18, 0, 0.46, 0.24, 0.42, 0x475569, 0x1e293b, 0x0b1120, {
      radialSegs: 7,
      heightRings: 3,
      jitter: 0.18,
      jitterSeed: 29,
    });
    const spires: [[number, number, number], [number, number, number], number][] = [
      [[0, 0.16, 0], [0.05, 0.96, 0.02], 0.14],
      [[-0.18, 0.14, 0.12], [-0.36, 0.72, 0.24], 0.10],
      [[0.20, 0.14, -0.08], [0.38, 0.66, -0.22], 0.10],
      [[0.08, 0.12, 0.20], [0.18, 0.54, 0.36], 0.085],
      [[-0.16, 0.12, -0.16], [-0.28, 0.58, -0.30], 0.08],
    ];
    for (const [base, tip, r] of spires) {
      b.addConeSpike(base, tip, r, 5, 0x0284c7, 0xe0f2fe, {
        midColor: 0x22d3ee,
        midRadiusRatio: 0.68,
        bucket: 'emissive',
      });
    }
  } else if (id === 'env_indigo_rock') {
    // Subterranean indigo basalt boulder with teal moss patches
    b.addEllipsoid(0, 0.28, 0, 0.50, 0.36, 0.44, 0x4338ca, 0x2a275c, 0x13112e, {
      radialSegs: 7,
      heightRings: 4,
      jitter: 0.18,
      jitterSeed: 41,
    });
    b.addEllipsoid(0.18, 0.42, 0.16, 0.22, 0.16, 0.20, 0x2dd4bf, 0x0d9488, 0x115e59, {
      radialSegs: 6,
      heightRings: 3,
      jitter: 0.12,
      jitterSeed: 7,
    });
    b.addEllipsoid(-0.24, 0.20, -0.16, 0.22, 0.17, 0.18, 0x3b367d, 0x1e1b4b, 0x0f0d2b, {
      radialSegs: 6,
      heightRings: 3,
      jitter: 0.15,
      jitterSeed: 19,
    });
  } else if (id === 'env_gold_ore') {
    // Dark mining rock studded with gleaming pyrite gold veins
    b.addEllipsoid(0, 0.26, 0, 0.48, 0.34, 0.44, 0x64748b, 0x334155, 0x1e293b, {
      radialSegs: 7,
      heightRings: 4,
      jitter: 0.2,
      jitterSeed: 53,
    });
    const veins: [[number, number, number], [number, number, number], number][] = [
      [[0.12, 0.34, 0.18], [0.28, 0.58, 0.30], 0.11],
      [[-0.18, 0.28, 0.14], [-0.34, 0.52, 0.24], 0.095],
      [[0.02, 0.42, -0.12], [0.06, 0.68, -0.22], 0.10],
      [[0.26, 0.18, -0.14], [0.42, 0.34, -0.20], 0.085],
    ];
    for (const [base, tip, r] of veins) {
      b.addConeSpike(base, tip, r, 4, 0xb45309, 0xfef08a, {
        midColor: 0xf59e0b,
        midRadiusRatio: 0.7,
        bucket: 'emissive',
      });
    }
  } else if (id === 'wpn_laser_pistol') {
    // Sleek sci-fi Mk-II Laser Pistol (aligned pointing +Z)
    b.addBox(0, 0.18, -0.06, 0.09, 0.20, 0.11, 0x475569, 0x1e293b, { rotX: 0.28 }); // grip
    b.addTaperedBox(0, 0.24, 0.06, 0.11, 0.34, 0.09, 0.30, 0.12, 0xe2e8f0, 0x94a3b8, 0x475569); // receiver
    b.addCylinderBetween([0, 0.30, 0.16], [0, 0.30, 0.36], 0.036, 0.028, 6, 0x64748b, 0x334155); // barrel
    b.addBox(0, 0.31, 0.06, 0.12, 0.045, 0.14, 0xfbbf24, 0xd97706, { bucket: 'emissive' }); // amber core
    b.addBox(0, 0.30, 0.37, 0.04, 0.04, 0.04, 0xfef08a, 0xf59e0b, { bucket: 'emissive' }); // emitter tip
  } else if (id === 'wpn_plasma_rifle') {
    // Mars Pulse Rifle (aligned pointing +Z)
    b.addBox(0, 0.24, -0.28, 0.09, 0.14, 0.24, 0x475569, 0x1e293b); // stock
    b.addBox(0, 0.14, -0.08, 0.07, 0.16, 0.09, 0x334155, 0x0f172a, { rotX: 0.25 }); // grip
    b.addTaperedBox(0, 0.21, 0.08, 0.11, 0.44, 0.09, 0.42, 0.13, 0xcbd5e1, 0x64748b, 0x334155); // body
    b.addCylinderBetween([0, 0.29, 0.24], [0, 0.29, 0.56], 0.035, 0.028, 6, 0x475569, 0x1e293b); // long barrel
    // Cyan plasma cooling coils
    b.addBox(0, 0.29, 0.18, 0.12, 0.055, 0.22, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
    // Optical scope
    b.addCylinderBetween([0, 0.39, -0.06], [0, 0.39, 0.16], 0.034, 0.04, 6, 0x334155, 0x0f172a);
    b.addBox(0, 0.39, 0.17, 0.045, 0.045, 0.02, 0x22d3ee, 0x22d3ee, { bucket: 'emissive' });
  } else if (id === 'wpn_rocket_launcher') {
    // Shoulder-fired Heavy Micro-Rocket Launcher
    b.addCylinderBetween([0, 0.28, -0.44], [0, 0.28, 0.46], 0.11, 0.11, 8, 0x4d5d42, 0x657857);
    b.addCylinderBetween([0, 0.28, -0.48], [0, 0.28, -0.40], 0.135, 0.11, 8, 0x334155, 0x475569); // exhaust bell
    b.addBox(0, 0.28, 0.34, 0.23, 0.23, 0.08, 0xf97316, 0xc2410c); // orange hazard band
    b.addConeSpike([0, 0.28, 0.42], [0, 0.28, 0.62], 0.085, 6, 0xdc2626, 0xfef08a, { midColor: 0xef4444, bucket: 'emissive' }); // protruding warhead
    b.addBox(0, 0.14, 0.08, 0.07, 0.16, 0.08, 0x1e293b, 0x0f172a); // grip
  } else if (id === 'wpn_electric_sword') {
    // Iconic oversized FF7-inspired Arc Electric Buster Blade!
    b.addCylinderBetween([0, 0.02, 0], [0, 0.22, 0], 0.032, 0.035, 6, 0x334155, 0x64748b); // hilt
    b.addBox(0, 0.24, 0, 0.24, 0.055, 0.09, 0xf59e0b, 0x92400e); // crossguard
    // Broad sculpted metallic blade core
    b.addTaperedBox(0, 0.27, 0, 0.13, 0.04, 0.10, 0.03, 0.62, 0xe2e8f0, 0x94a3b8, 0x475569);
    // Pointed blade tip
    b.addConeSpike([0, 0.89, 0], [0, 1.08, 0], 0.062, 4, 0x94a3b8, 0xf8fafc);
    // Glowing cyan high-voltage plasma edges
    b.addBox(0.068, 0.58, 0, 0.03, 0.58, 0.028, 0xa5f3fc, 0x06b6d4, { bucket: 'emissive' });
    b.addBox(-0.068, 0.58, 0, 0.03, 0.58, 0.028, 0xa5f3fc, 0x06b6d4, { bucket: 'emissive' });
  } else if (id === 'wpn_thrown_rock') {
    b.addEllipsoid(0, 0.20, 0, 0.22, 0.19, 0.20, 0xd96632, 0x9a3412, 0x451a03, {
      radialSegs: 6,
      heightRings: 3,
      jitter: 0.24,
      jitterSeed: 88,
    });
  } else if (id === 'wpn_frag_grenade') {
    b.addEllipsoid(0, 0.22, 0, 0.15, 0.18, 0.15, 0x657857, 0x3f4f36, 0x1f291a, { radialSegs: 8, heightRings: 4 });
    b.addLathe(
      [
        { y: 0.20, rx: 0.158, color: 0xf97316 },
        { y: 0.25, rx: 0.158, color: 0xfef08a },
      ],
      8,
      { bucket: 'emissive', capTop: false, capBottom: false },
    );
    b.addBox(0, 0.42, 0, 0.08, 0.07, 0.08, 0x94a3b8, 0x475569);
    b.addBox(0.07, 0.40, 0, 0.06, 0.12, 0.03, 0xfbbf24, 0xb45309); // spoon lever
  } else if (id === 'itm_mars_bread') {
    b.addTaperedBox(0, 0.04, 0, 0.42, 0.28, 0.46, 0.30, 0.10, 0xe2e8f0, 0x94a3b8, 0x64748b); // foil tray
    b.addEllipsoid(0, 0.16, 0, 0.21, 0.12, 0.13, 0xf59e0b, 0xd97706, 0x92400e, { radialSegs: 7, heightRings: 3, startRatio: 0.25 });
  } else if (id === 'itm_medicine') {
    b.addTaperedBox(0, 0.04, 0, 0.42, 0.28, 0.40, 0.26, 0.26, 0xf8fafc, 0xe2e8f0, 0x94a3b8);
    b.addBox(0, 0.33, 0, 0.16, 0.05, 0.05, 0x64748b, 0x334155); // handle
    // Red cross emblem on front & top
    b.addBox(0, 0.18, 0.145, 0.16, 0.05, 0.025, 0xef4444, 0xb91c1c, { bucket: 'emissive' });
    b.addBox(0, 0.18, 0.145, 0.05, 0.16, 0.025, 0xef4444, 0xb91c1c, { bucket: 'emissive' });
  } else if (id === 'itm_stim_pack') {
    b.addCylinderBetween([0, 0.05, 0], [0, 0.36, 0], 0.075, 0.075, 6, 0x475569, 0x94a3b8);
    b.addCylinderBetween([0, 0.12, 0], [0, 0.30, 0], 0.082, 0.082, 6, 0x10b981, 0x6ee7b7, { bucket: 'emissive' });
    b.addConeSpike([0, 0.36, 0], [0, 0.54, 0], 0.025, 4, 0xcbd5e1, 0xf8fafc); // needle
    b.addBox(0, 0.03, 0, 0.16, 0.04, 0.16, 0x334155, 0x1e293b); // plunger cap
  } else if (id === 'itm_power_cell') {
    b.addCylinderBetween([0, 0.03, 0], [0, 0.44, 0], 0.15, 0.15, 8, 0x334155, 0x64748b);
    b.addCylinderBetween([0, 0.12, 0], [0, 0.34, 0], 0.16, 0.16, 8, 0x0284c7, 0x67e8f9, { bucket: 'emissive' });
    b.addCylinderBetween([0, 0.44, 0], [0, 0.50, 0], 0.07, 0.07, 6, 0xf59e0b, 0xfef08a); // terminal
  } else {
    // Fallback faceted terracotta rock
    b.addEllipsoid(0, 0.22, 0, 0.36, 0.28, 0.32, 0xd96632, 0x9a3412, 0x5c1f0e, { radialSegs: 6, heightRings: 3, jitter: 0.15 });
  }

  const result = b.buildBuffers();
  staticPolyCache.set(id, result);
  return result;
}

/** Legacy stub kept so any external import compiles cleanly; terrain now uses buildStaticObjectPolyData. */
export function generateStaticObjectVoxels(_id: string): RawVoxel[] {
  return [];
}

// =========================================================================
// 4. COLONY BUILDINGS & VEHICLES (7 Low-Poly Gouraud Architectural Models)
//    Scaled cleanly to match Primus Colony pads & collision footprints!
// =========================================================================
function buildBuildingRig(id: string): MicroVoxelRig {
  const mats = createRigGouraudMaterials();
  const disposables: { dispose: () => void }[] = [mats.solid, mats.emissive, mats.glass];
  const fadeMats: THREE.MeshLambertMaterial[] = [mats.solid, mats.emissive, mats.glass];
  const emissiveTracks: EmissiveAnimTrack[] = [];

  const root = new THREE.Group();
  const b = new PolyMeshBuilder();
  let extraAnimatedPart: THREE.Object3D | null = null;
  let extraTris = 0;

  const addAnimatedLightMesh = (
    lb: PolyMeshBuilder,
    spec: EmissiveAnimSpec,
    parent: THREE.Object3D = root,
  ) => {
    const mat = createAnimatedEmissiveMaterial(spec);
    disposables.push(mat);
    fadeMats.push(mat);
    emissiveTracks.push({ material: mat, spec });
    const builtLight = lb.buildGroup({
      materials: { solid: mat, emissive: mat, glass: mat },
      castShadow: false,
      receiveShadow: false,
    });
    builtLight.meshes.forEach((m) => disposables.push(m.geometry));
    extraTris += builtLight.triangleCount;
    parent.add(builtLight.group);
  };

  // Default gentle pulse on standard building windows/viewports
  emissiveTracks.push({
    material: mats.emissive,
    spec: { mode: 'pulse', freq: 0.7, min: 0.72, max: 1.18 },
  });

  if (id === 'bld_hab_dome') {
    // Geodesic Mars Habitat Dome (radius ~1.55, height ~2.3)
    b.addLathe(
      [
        { y: 0.0, rx: 1.72, color: 0x475569 },
        { y: 0.26, rx: 1.66, color: 0x94a3b8 },
        { y: 0.32, rx: 1.56, color: 0x64748b },
      ],
      10,
    );
    b.addEllipsoid(0, 0.30, 0, 1.54, 1.52, 1.54, 0xf8fafc, 0xe2e8f0, 0x94a3b8, {
      radialSegs: 10,
      heightRings: 5,
      startRatio: 0.48,
      frontColor: 0xfff7ed,
      backColor: 0x94a3b8,
    });
    b.addLathe(
      [
        { y: 0.34, rx: 1.57, color: 0xc2410c },
        { y: 0.50, rx: 1.56, color: 0xf97316 },
      ],
      10,
      { capTop: false, capBottom: false },
    );
    b.addTaperedBox(0, 0.0, 1.56, 0.96, 0.78, 0.84, 0.72, 1.12, 0xe2e8f0, 0x94a3b8, 0x475569);
    b.addBox(0, 0.54, 1.97, 0.56, 0.84, 0.08, 0x334155, 0x0f172a);
    b.addBox(0, 0.78, 2.02, 0.42, 0.18, 0.04, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
    b.addTaperedBox(1.52, 0.0, 0, 0.74, 0.86, 0.66, 0.76, 0.98, 0xcbd5e1, 0x94a3b8, 0x475569);
    for (const a of [-0.75, 0.75, 2.4, -2.4]) {
      b.addBox(Math.sin(a) * 1.38, 1.02, Math.cos(a) * 1.38, 0.42, 0.24, 0.14, 0x7dd3fc, 0x0284c7, {
        bucket: 'emissive',
        rotY: a,
      });
    }
    // Roof comms spire + strobing aviation beacon!
    b.addCylinderBetween([0, 1.78, 0], [0, 2.48, 0], 0.08, 0.03, 6, 0x64748b, 0xe2e8f0);
    const beaconB = new PolyMeshBuilder();
    beaconB.addEllipsoid(0, 2.53, 0, 0.1, 0.1, 0.1, 0xfef08a, 0xf59e0b, 0xd97706, {
      radialSegs: 6,
      heightRings: 3,
      bucket: 'emissive',
    });
    addAnimatedLightMesh(beaconB, { mode: 'strobe', freq: 0.95, min: 0.08, max: 2.3, color: 0xf59e0b });
  } else if (id === 'bld_greenhouse') {
    b.addTaperedBox(0, 0.0, 0, 2.85, 2.15, 2.75, 2.05, 0.46, 0x94a3b8, 0x64748b, 0x334155);
    for (const rowZ of [-0.48, 0.48]) {
      b.addBox(0, 0.56, rowZ, 2.25, 0.24, 0.54, 0x5c3a21, 0x382112);
      for (let cx = -0.82; cx <= 0.82; cx += 0.41) {
        b.addEllipsoid(cx, 0.84, rowZ, 0.22, 0.24, 0.22, 0x84cc16, 0x22c55e, 0x15803d, { radialSegs: 6, heightRings: 3 });
      }
    }
    for (const rx of [-1.25, -0.42, 0.42, 1.25]) {
      b.addBox(rx, 1.25, 0, 0.10, 1.48, 1.98, 0xe2e8f0, 0x64748b);
    }
    b.addEllipsoid(0, 0.46, 0, 1.38, 1.44, 1.04, 0xbae6fd, 0x38bdf8, 0x0284c7, {
      radialSegs: 10,
      heightRings: 4,
      startRatio: 0.48,
      bucket: 'glass',
    });
    b.addTaperedBox(0, 0.0, 1.12, 0.84, 0.58, 0.78, 0.52, 1.05, 0xe2e8f0, 0x94a3b8, 0x475569);
    b.addBox(0, 0.56, 1.42, 0.48, 0.72, 0.06, 0x67e8f9, 0x0e7490, { bucket: 'emissive' });
    b.addTaperedBox(-1.62, 0.0, 0, 0.56, 0.88, 0.52, 0.82, 0.96, 0x94a3b8, 0x64748b, 0x334155);
    // Pulsing hydroponic grow-lamp bar inside canopy
    const growB = new PolyMeshBuilder();
    growB.addBox(0, 1.42, 0, 2.0, 0.08, 0.18, 0xd8b4fe, 0xa855f7, { bucket: 'emissive' });
    addAnimatedLightMesh(growB, { mode: 'pulse', freq: 0.55, min: 0.35, max: 1.5, color: 0xc084fc });
  } else if (id === 'bld_refinery') {
    b.addTaperedBox(0, 0.0, 0, 3.25, 2.55, 3.15, 2.45, 0.28, 0x64748b, 0x475569, 0x1e293b);
    for (const sx of [-0.95, 0.08]) {
      b.addLathe(
        [
          { y: 0.26, rx: 0.54, cx: sx, cz: -0.42, color: 0x1e3a8a },
          { y: 1.72, rx: 0.54, cx: sx, cz: -0.42, color: 0x2563eb, frontColor: 0x60a5fa },
          { y: 2.02, rx: 0.42, cx: sx, cz: -0.42, color: 0x93c5fd },
          { y: 2.18, rx: 0.14, cx: sx, cz: -0.42, color: 0xe2e8f0 },
        ],
        8,
      );
    }
    b.addCylinderBetween([-0.95, 1.88, -0.42], [0.95, 1.88, -0.42], 0.11, 0.11, 6, 0xf97316, 0xfbbf24);
    b.addTaperedBox(0.92, 0.26, 0.26, 1.18, 1.56, 1.10, 1.48, 1.38, 0xcbd5e1, 0x64748b, 0x334155);
    b.addBox(0.92, 1.05, 1.04, 0.86, 0.34, 0.06, 0x67e8f9, 0x0284c7, { bucket: 'emissive' });
    b.addBox(-0.44, 0.86, 0.66, 1.32, 0.22, 0.22, 0xf97316, 0xc2410c);
    b.addCylinderBetween([1.15, 1.62, -0.35], [1.15, 2.72, -0.35], 0.18, 0.13, 6, 0x475569, 0x94a3b8);
    // Strobing hazard beacon on refinery chimney
    const stackB = new PolyMeshBuilder();
    stackB.addBox(1.15, 2.66, -0.35, 0.32, 0.14, 0.32, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    addAnimatedLightMesh(stackB, { mode: 'strobe', freq: 1.15, phase: 0.8, min: 0.06, max: 2.35, color: 0xf97316 });
  } else if (id === 'bld_rover_hangar') {
    b.addTaperedBox(0, 0.0, 0, 3.45, 2.65, 3.35, 2.55, 0.22, 0x64748b, 0x475569, 0x1e293b);
    b.addTaperedBox(-0.22, 0.20, 0, 2.55, 2.22, 2.10, 2.08, 1.62, 0x94a3b8, 0x64748b, 0x334155);
    b.addBox(-0.22, 1.58, 1.08, 2.28, 0.26, 0.18, 0xfacc15, 0xca8a04);
    b.addBox(-0.22, 0.82, 1.09, 1.68, 1.24, 0.10, 0x1e293b, 0x090d16);
    b.addTaperedBox(1.36, 0.20, -0.45, 0.62, 0.62, 0.36, 0.36, 2.25, 0xcbd5e1, 0x64748b, 0x334155);

    // Alternating blinking hangar bay gate warning lights!
    const warnL = new PolyMeshBuilder();
    warnL.addBox(-0.85, 1.58, 1.18, 0.28, 0.12, 0.06, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    addAnimatedLightMesh(warnL, { mode: 'blink', freq: 1.4, phase: 0, min: 0.06, max: 2.1, duty: 0.45, color: 0xfbbf24 });

    const warnR = new PolyMeshBuilder();
    warnR.addBox(0.42, 1.58, 1.18, 0.28, 0.12, 0.06, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    addAnimatedLightMesh(warnR, { mode: 'blink', freq: 1.4, phase: Math.PI, min: 0.06, max: 2.1, duty: 0.45, color: 0xfbbf24 });

    // Animated rotating parabolic radar dish on top of comms tower
    const dishBuilder = new PolyMeshBuilder();
    dishBuilder.addLathe(
      [
        { y: 0.0, rx: 0.14, color: 0x475569 },
        { y: 0.14, rx: 0.56, color: 0xe2e8f0, frontColor: 0xffffff },
        { y: 0.26, rx: 0.64, color: 0xf8fafc },
      ],
      8,
    );
    dishBuilder.addCylinderBetween([0, 0.08, 0], [0, 0.44, 0], 0.04, 0.02, 5, 0xf97316, 0xfef08a);
    const dishBuilt = dishBuilder.buildGroup({ materials: mats, castShadow: true, receiveShadow: true });
    dishBuilt.meshes.forEach((m) => disposables.push(m.geometry));
    extraTris += dishBuilt.triangleCount;
    const dishPivot = new THREE.Group();
    dishPivot.position.set(1.36, 2.48, -0.45);
    dishBuilt.group.rotation.x = 0.55;
    dishPivot.add(dishBuilt.group);

    // Blinking radar tip transponder
    const tipB = new PolyMeshBuilder();
    tipB.addEllipsoid(0, 0.46, 0, 0.075, 0.075, 0.075, 0x67e8f9, 0x06b6d4, 0x0284c7, {
      radialSegs: 5,
      heightRings: 3,
      bucket: 'emissive',
    });
    addAnimatedLightMesh(tipB, { mode: 'strobe', freq: 1.3, min: 0.08, max: 2.2, color: 0x22d3ee }, dishBuilt.group);

    root.add(dishPivot);
    extraAnimatedPart = dishPivot;
  } else if (id === 'bld_colony_hub') {
    b.addTaperedBox(0, 0.0, 0, 2.55, 2.15, 2.45, 2.05, 0.24, 0x94a3b8, 0x64748b, 0x334155);
    b.addTaperedBox(0, 0.22, -0.08, 2.18, 1.72, 2.08, 1.62, 1.48, 0xf1f5f9, 0xcbd5e1, 0x64748b);
    b.addTaperedBox(0, 1.12, 0.96, 2.26, 0.72, 2.18, 0.44, 0.26, 0xf97316, 0xea580c, 0x9a3412);
    b.addBox(0, 0.72, 0.80, 1.56, 0.52, 0.08, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    b.addBox(0, 1.98, 0.42, 1.64, 0.46, 0.14, 0x1e293b, 0x0f172a);
    // Retro flickering cyan neon rooftop sign + pulsing amber trim bar!
    const neonB = new PolyMeshBuilder();
    neonB.addBox(0, 1.98, 0.50, 1.44, 0.28, 0.05, 0xa5f3fc, 0x22d3ee, { bucket: 'emissive' });
    addAnimatedLightMesh(neonB, { mode: 'flicker', freq: 2.1, min: 0.18, max: 2.05, seed: 19.8, color: 0x22d3ee });

    const trimB = new PolyMeshBuilder();
    trimB.addBox(0, 1.72, 0.50, 1.56, 0.08, 0.06, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    addAnimatedLightMesh(trimB, { mode: 'pulse', freq: 1.2, min: 0.5, max: 1.6, color: 0xfbbf24 });
  } else if (id === 'bld_solar_array') {
    for (const ox of [-1.05, 0, 1.05]) {
      b.addCylinderBetween([ox, 0.0, 0], [ox, 0.62, 0], 0.14, 0.10, 6, 0x475569, 0x94a3b8);
      b.addBox(ox, 0.86, 0, 0.94, 0.08, 1.12, 0xe2e8f0, 0x64748b, { rotX: 0.46 });
      b.addBox(ox, 0.91, 0.02, 0.84, 0.04, 1.02, 0x3b82f6, 0x1e3a8a, { rotX: 0.46 });
      const ledB = new PolyMeshBuilder();
      ledB.addBox(ox, 0.58, 0.14, 0.1, 0.07, 0.06, 0x6ee7b7, 0x10b981, { bucket: 'emissive' });
      addAnimatedLightMesh(ledB, {
        mode: 'blink',
        freq: 1.1,
        phase: (ox + 1.05) * 1.4,
        min: 0.05,
        max: 1.9,
        duty: 0.35,
        color: 0x34d399,
      });
    }
  } else if (id === 'veh_mars_rover') {
    for (const wz of [-0.55, 0, 0.55]) {
      for (const sx of [-0.48, 0.48]) {
        b.addCylinderBetween([sx - 0.09, 0.20, wz], [sx + 0.09, 0.20, wz], 0.20, 0.20, 8, 0x1e293b, 0x334155);
        b.addCylinderBetween([sx - 0.10, 0.20, wz], [sx + 0.10, 0.20, wz], 0.08, 0.08, 6, 0x94a3b8, 0xcbd5e1);
      }
    }
    b.addTaperedBox(0, 0.20, 0, 0.82, 1.48, 0.78, 1.42, 0.22, 0x64748b, 0x475569, 0x1e293b);
    b.addTaperedBox(0, 0.40, -0.10, 0.80, 1.18, 0.68, 0.96, 0.48, 0xf8fafc, 0xe2e8f0, 0x94a3b8);
    b.addBox(0, 0.64, 0.46, 0.62, 0.28, 0.16, 0x67e8f9, 0x0284c7, { bucket: 'emissive', rotX: -0.28 });
    b.addTaperedBox(0, 0.36, 0.58, 0.80, 0.38, 0.72, 0.28, 0.22, 0xf97316, 0xea580c, 0x9a3412);
    b.addBox(-0.26, 0.46, 0.78, 0.14, 0.09, 0.05, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    b.addBox(0.26, 0.46, 0.78, 0.14, 0.09, 0.05, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    b.addBox(0, 0.92, -0.22, 0.56, 0.08, 0.64, 0x94a3b8, 0x475569);
    b.addCylinderBetween([0, 0.94, -0.44], [0, 1.38, -0.48], 0.025, 0.012, 5, 0x64748b, 0xe2e8f0);
    // Strobing amber roof beacon on rover
    const rovBeacon = new PolyMeshBuilder();
    rovBeacon.addEllipsoid(0, 1.01, -0.22, 0.075, 0.07, 0.075, 0xfef08a, 0xf59e0b, 0xd97706, {
      radialSegs: 6,
      heightRings: 3,
      bucket: 'emissive',
    });
    addAnimatedLightMesh(rovBeacon, { mode: 'strobe', freq: 1.25, min: 0.08, max: 2.2, color: 0xf59e0b });
  } else if (id === 'bld_mission_board') {
    // Two steel legs + amber notice board with glowing MISSION header & pinned sheets
    b.addCylinderBetween([-0.6, 0, 0], [-0.6, 1.12, 0], 0.09, 0.07, 6, 0x475569, 0x64748b);
    b.addCylinderBetween([0.6, 0, 0], [0.6, 1.12, 0], 0.09, 0.07, 6, 0x475569, 0x64748b);
    b.addBox(0, 1.08, 0, 1.7, 0.1, 0.9, 0xf97316, 0xea580c);
    b.addBox(0, 0.6, 0, 1.5, 0.85, 0.76, 0xd97706, 0xb45309);
    b.addBox(0, 0.58, 0.39, 1.3, 0.62, 0.04, 0xf1f5f9, 0xcbd5e1);
    b.addBox(-0.28, 0.6, 0.42, 0.36, 0.42, 0.03, 0xe2e8f0, 0x94a3b8);
    b.addBox(0.24, 0.52, 0.42, 0.3, 0.34, 0.03, 0xe2e8f0, 0x94a3b8, { rotZ: 0.07 });
    const hdr = new PolyMeshBuilder();
    hdr.addBox(0, 0.9, 0.42, 1.3, 0.12, 0.03, 0xfef08a, 0xf59e0b, { bucket: 'emissive' });
    addAnimatedLightMesh(hdr, { mode: 'pulse', freq: 1.4, min: 0.5, max: 1.7, color: 0xfbbf24 });
  } else if (id === 'bld_bank') {
    // Compact dark-steel vault with round safe door, gold coin emblem & cyan status strip
    b.addTaperedBox(0, 0, 0, 1.9, 1.3, 1.6, 1.15, 0.16, 0x475569, 0x334155, 0x1e293b);
    b.addTaperedBox(0, 1.16, -0.02, 1.62, 0.3, 1.36, 1.12, 0.3, 0xf1f5f9, 0xcbd5e1, 0x64748b);
    b.addCylinderBetween([0, 0.16, 0.74], [0, 0.94, 0.74], 0.36, 0.36, 10, 0x94a3b8, 0xcbd5e1);
    b.addCylinderBetween([0, 0.52, 0.8], [0, 0.52, 0.92], 0.055, 0.055, 6, 0x64748b, 0xe2e8f0);
    b.addEllipsoid(0.66, 0.86, 0.62, 0.15, 0.15, 0.05, 0xfef08a, 0xf59e0b, 0xd97706, { bucket: 'emissive' });
    const glow = new PolyMeshBuilder();
    glow.addBox(0, 1.0, 0.76, 0.52, 0.07, 0.04, 0xa5f3fc, 0x22d3ee, { bucket: 'emissive' });
    addAnimatedLightMesh(glow, { mode: 'blink', freq: 1.0, min: 0.15, max: 1.6, color: 0x22d3ee });
  }

  const built = b.buildGroup({ materials: mats, castShadow: true, receiveShadow: true });
  built.meshes.forEach((m) => disposables.push(m.geometry));
  root.add(built.group);

  return {
    id,
    group: root,
    voxelCount: built.triangleCount + extraTris,
    animate(anim, t) {
      if (extraAnimatedPart && anim !== 'static') {
        extraAnimatedPart.rotation.y = Math.sin(t * 1.1) * 1.15;
      }
      if (anim !== 'static') {
        updateEmissiveTracks(emissiveTracks, t);
      }
    },
    setFadeOpacity(opacity: number) {
      const clamped = Math.max(0.05, Math.min(1, opacity));
      fadeMats.forEach((m) => {
        const isGlass = m === mats.glass;
        const base = isGlass ? 0.52 : 1.0;
        const nextTransparent = isGlass ? true : clamped < 0.985;
        if (m.transparent !== nextTransparent) {
          m.transparent = nextTransparent;
          m.needsUpdate = true;
        }
        m.opacity = base * clamped;
      });
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// =========================================================================
// 5. ARTICULATED VEGETATION RIGS V3 (Wind-Swaying Tall Trees, Ferns, Shrooms)
// =========================================================================
function buildFloraRig(id: string): MicroVoxelRig {
  const mats = createRigGouraudMaterials();
  const disposables: { dispose: () => void }[] = [mats.solid, mats.emissive, mats.glass];
  const emissiveTracks: EmissiveAnimTrack[] = [];
  let triCount = 0;

  const trackPart = (b: PolyMeshBuilder, castShadow = true): THREE.Group => {
    const built = b.buildGroup({ materials: mats, castShadow, receiveShadow: true });
    triCount += built.triangleCount;
    built.meshes.forEach((m) => disposables.push(m.geometry));
    return built.group;
  };

  const trackBulb = (b: PolyMeshBuilder, spec: EmissiveAnimSpec): THREE.Group => {
    const mat = createAnimatedEmissiveMaterial(spec);
    disposables.push(mat);
    emissiveTracks.push({ material: mat, spec });
    const built = b.buildGroup({
      materials: { solid: mat, emissive: mat, glass: mat },
      castShadow: false,
      receiveShadow: false,
    });
    triCount += built.triangleCount;
    built.meshes.forEach((m) => disposables.push(m.geometry));
    return built.group;
  };

  const root = new THREE.Group();
  const trunk = new THREE.Group();
  const canopy = new THREE.Group();
  const branches: THREE.Group[] = [];
  root.add(trunk);

  if (id === 'flo_mars_tall_tree') {
    // Tall (~2.65m) articulated bio-engineered Mars Silica Tree with 3 swaying branches + blinking fruit pods!
    const trB = new PolyMeshBuilder();
    // Flared anchor roots & curved terracotta-bark trunk
    trB.addLathe(
      [
        { y: 0.0, rx: 0.34, color: 0x2e1a10 },
        { y: 0.28, rx: 0.24, color: 0x4a2917 },
        { y: 0.85, rx: 0.17, cx: 0.06, cz: 0.02, color: 0x6b3b20 },
        { y: 1.48, rx: 0.13, cx: 0.03, cz: -0.02, color: 0x8a4e2c },
        { y: 1.92, rx: 0.095, cx: 0.0, cz: 0.0, color: 0x9a5c38 },
      ],
      8,
    );
    // Buttress root flares around base
    for (let r = 0; r < 4; r++) {
      const a = (r / 4) * Math.PI * 2 + 0.4;
      trB.addConeSpike(
        [Math.cos(a) * 0.16, 0.28, Math.sin(a) * 0.16],
        [Math.cos(a) * 0.42, 0.02, Math.sin(a) * 0.42],
        0.09,
        4,
        0x4a2917,
        0x2e1a10,
      );
    }
    trunk.add(trackPart(trB));

    // Upper crown canopy mounted at top of trunk (sways smoothly in Martian wind!)
    canopy.position.set(0, 1.88, 0);
    trunk.add(canopy);
    const crownB = new PolyMeshBuilder();
    crownB.addEllipsoid(0, 0.26, 0, 0.84, 0.36, 0.84, 0x34d399, 0x0f766e, 0x064e3b, {
      radialSegs: 9,
      heightRings: 4,
    });
    crownB.addEllipsoid(0.04, 0.62, -0.02, 0.56, 0.3, 0.56, 0x6ee7b7, 0x10b981, 0x065f46, {
      radialSegs: 8,
      heightRings: 3,
    });
    crownB.addEllipsoid(0, 0.88, 0, 0.34, 0.22, 0.34, 0xa7f3d0, 0x34d399, 0x047857, {
      radialSegs: 7,
      heightRings: 3,
    });
    canopy.add(trackPart(crownB));

    // 3 Articulated Swaying Branches with foliage tufts & blinking/pulsing bioluminescent fruit lanterns!
    const branchSpecs: {
      angle: number;
      y: number;
      len: number;
      fruitSpec: EmissiveAnimSpec;
      fruitColor: [number, number];
    }[] = [
      {
        angle: 0.4,
        y: 1.38,
        len: 0.72,
        fruitSpec: { mode: 'pulse', freq: 1.25, phase: 0, min: 0.25, max: 1.95, color: 0x22d3ee },
        fruitColor: [0xa5f3fc, 0x06b6d4],
      },
      {
        angle: 2.55,
        y: 1.56,
        len: 0.68,
        fruitSpec: { mode: 'blink', freq: 1.05, phase: 2.1, min: 0.12, max: 2.05, duty: 0.55, color: 0xfbbf24 },
        fruitColor: [0xfef08a, 0xf59e0b],
      },
      {
        angle: 4.55,
        y: 1.46,
        len: 0.74,
        fruitSpec: { mode: 'wave', freq: 1.4, phase: 4.2, min: 0.2, max: 1.9, color: 0x34d399 },
        fruitColor: [0xa7f3d0, 0x10b981],
      },
    ];

    for (const bs of branchSpecs) {
      const br = new THREE.Group();
      br.position.set(0, bs.y, 0);
      trunk.add(br);
      branches.push(br);

      const dx = Math.cos(bs.angle) * bs.len;
      const dz = Math.sin(bs.angle) * bs.len;
      const brB = new PolyMeshBuilder();
      brB.addCylinderBetween([0, 0, 0], [dx, 0.34, dz], 0.068, 0.036, 5, 0x6b3b20, 0x9a5c38);
      brB.addEllipsoid(dx, 0.44, dz, 0.48, 0.26, 0.48, 0x6ee7b7, 0x0d9488, 0x064e3b, {
        radialSegs: 7,
        heightRings: 3,
      });
      br.add(trackPart(brB));

      // Hanging glowing Mars lantern-fruit under each branch!
      const frB = new PolyMeshBuilder();
      frB.addEllipsoid(dx * 0.88, 0.15, dz * 0.88, 0.078, 0.105, 0.078, bs.fruitColor[0], bs.fruitColor[1], bs.fruitColor[1], {
        radialSegs: 6,
        heightRings: 3,
        bucket: 'emissive',
      });
      br.add(trackBulb(frB, bs.fruitSpec));
    }
  } else {
    // Wrap existing sculpted static flora geometry into an articulated wind-swaying vegetation rig!
    canopy.position.set(0, 0.05, 0);
    trunk.add(canopy);
    const poly = buildStaticObjectPolyData(id);

    const addBucketMesh = (
      data: PolyBuildResult['solid'],
      mat: THREE.MeshLambertMaterial,
      castShadow: boolean,
    ) => {
      if (!data) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
      geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = castShadow;
      canopy.add(mesh);
      disposables.push(geo);
    };

    addBucketMesh(poly.solid, mats.solid, true);
    addBucketMesh(poly.emissive, mats.emissive, false);
    addBucketMesh(poly.glass, mats.glass, false);
    triCount = poly.triangleCount;

    if (id === 'flo_glow_shroom') {
      emissiveTracks.push({
        material: mats.emissive,
        spec: { mode: 'wave', freq: 1.2, min: 0.35, max: 1.95 },
      });
    } else if (id === 'flo_cave_fern') {
      emissiveTracks.push({
        material: mats.emissive,
        spec: { mode: 'pulse', freq: 1.1, min: 0.4, max: 1.7 },
      });
    }
  }

  const vegBones = { trunk, canopy, branches };

  return {
    id,
    group: root,
    voxelCount: triCount,
    bodyPivot: trunk,
    animate(anim, t) {
      animateVegetationRig(vegBones, anim, t);
      if (anim !== 'static') {
        updateEmissiveTracks(emissiveTracks, t);
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}

// Keep OBJECT_DATABASE live-synced with any user-generated or JSON-imported custom assets
const BUILTIN_OBJECT_COUNT = OBJECT_DATABASE.length;

export function syncCustomObjectsIntoDatabase(): void {
  ensureCustomBlueprintsLoaded();
  OBJECT_DATABASE.length = BUILTIN_OBJECT_COUNT;
  const seen = new Set<string>();
  for (const bp of getAllCustomBlueprints()) {
    OBJECT_DATABASE.push(blueprintToMeta(bp));
    seen.add(bp.id);
  }
  // Theme packs adalah sumber blueprint KEDUA (persist terpisah dari registry —
  // registry bisa kehilangan entri saat localStorage penuh, pack tetap aman).
  try {
    for (const pack of listThemePacks()) {
      for (const bp of pack.objects) {
        if (!seen.has(bp.id)) {
          OBJECT_DATABASE.push(blueprintToMeta(bp));
          seen.add(bp.id);
        }
      }
    }
  } catch {
    /* ignore — themePacks belum siap */
  }
}

syncCustomObjectsIntoDatabase();
subscribeCustomBlueprints(syncCustomObjectsIntoDatabase);
// Sinkron ulang saat theme pack berubah (generate/recover/impor).
try {
  subscribeThemeStore(syncCustomObjectsIntoDatabase);
} catch {
  /* ignore */
}

// =========================================================================
// UNIFIED FACTORY FOR ANY OBJECT IN OBJECT_DATABASE (BUILT-IN OR CUSTOM)
// =========================================================================
export function createMicroVoxelRig(id: string): MicroVoxelRig {
  let customBp = getCustomBlueprint(id);
  if (!customBp) {
    // Fallback: blueprint bisa hidup di THEME PACK (registry localStorage bisa
    // kehilangan entri saat kuota penuh — pack store tetap aman).
    try {
      for (const pack of listThemePacks()) {
        const bp = pack.objects.find((o) => o.id === id);
        if (bp) {
          customBp = registerCustomBlueprint(bp); // pulihkan ke registry + sinkron
          // Thumbnail lama (hasil fallback astronaut) harus dibuang.
          invalidateBakedThumbnail(id);
          break;
        }
      }
    } catch {
      /* ignore — themePacks belum siap */
    }
  }
  if (customBp) {
    return buildCustomMicroVoxelRig(customBp);
  }
  const meta = OBJECT_DATABASE.find((m) => m.id === id) ?? OBJECT_DATABASE[0];

  if (meta.category === 'character') {
    const pal = CHARACTER_PALETTES[meta.id] ?? CHARACTER_PALETTES.chr_miner_yellow;
    return buildHumanoidRig(meta.id, pal);
  }
  if (meta.category === 'fauna') {
    return buildFaunaRig(meta.id);
  }
  if (meta.category === 'building') {
    return buildBuildingRig(meta.id);
  }
  if (meta.category === 'flora') {
    return buildFloraRig(meta.id);
  }

  // Rock, Weapon, or Item rig (wrapped from PolyBuildResult with V3 animated emissives!)
  const mats = createRigGouraudMaterials();
  const disposables: { dispose: () => void }[] = [mats.solid, mats.emissive, mats.glass];
  const poly = buildStaticObjectPolyData(meta.id);

  const inner = new THREE.Group();
  const group = new THREE.Group();
  group.add(inner);

  const addBucketMesh = (
    data: PolyBuildResult['solid'],
    mat: THREE.MeshLambertMaterial,
    castShadow: boolean,
  ) => {
    if (!data) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
    geo.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    inner.add(mesh);
    disposables.push(geo);
  };

  addBucketMesh(poly.solid, mats.solid, true);
  addBucketMesh(poly.emissive, mats.emissive, false);
  addBucketMesh(poly.glass, mats.glass, false);

  const isEquipOrItem = meta.category === 'weapon' || meta.category === 'item';

  // Signature V3 emissive animation per weapon/item/ore!
  const propEmissiveSpec: EmissiveAnimSpec =
    meta.id === 'wpn_electric_sword'
      ? { mode: 'flicker', freq: 3.4, min: 0.35, max: 2.25, seed: 88.2 }
      : meta.id === 'wpn_frag_grenade'
      ? { mode: 'blink', freq: 3.2, min: 0.08, max: 2.2, duty: 0.42 }
      : meta.id === 'wpn_rocket_launcher'
      ? { mode: 'strobe', freq: 1.5, min: 0.12, max: 2.1 }
      : meta.id === 'itm_medicine'
      ? { mode: 'blink', freq: 1.35, min: 0.15, max: 1.85, duty: 0.5 }
      : meta.id === 'wpn_plasma_rifle' || meta.id === 'itm_stim_pack' || meta.id === 'env_crystal_node'
      ? { mode: 'wave', freq: 1.6, min: 0.38, max: 1.95 }
      : { mode: 'pulse', freq: 1.5, min: 0.45, max: 1.65 };

  return {
    id: meta.id,
    group,
    voxelCount: poly.triangleCount,
    animate(anim, t) {
      if (anim === 'idle') {
        if (isEquipOrItem) {
          inner.position.y = 0.08 + Math.sin(t * 2.4) * 0.045;
          group.rotation.z = Math.sin(t * 1.4) * 0.06;
        } else {
          group.rotation.z = Math.sin(t * 2.2) * 0.04;
        }
        mats.emissive.emissiveIntensity = evaluateEmissiveIntensity(propEmissiveSpec, t);
      } else if (anim === 'pulse') {
        if (isEquipOrItem) {
          inner.position.y = 0.08 + Math.sin(t * 2.4) * 0.04;
        }
        mats.emissive.emissiveIntensity = evaluateEmissiveIntensity(propEmissiveSpec, t * 1.25);
      } else {
        inner.position.y = 0;
        group.rotation.z = 0;
        mats.emissive.emissiveIntensity = 0.9;
      }
    },
    dispose() {
      disposables.forEach((d) => d.dispose());
    },
  };
}
