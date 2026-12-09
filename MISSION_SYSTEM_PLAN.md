# RENCANA SISTEM MISSION — "Red Shaft: Primus"

> Status: Proposal v1 · Menunggu review
> Prinsip: mission board di kota, pool maksimal 5 misi, misi fixed + AI-generated,
> aset sementara (boss/item) dibuat di background, ada garbage collector.

---

## 1. Ringkasan

| Hal | Keputusan |
|---|---|
| Lokasi board | Bangunan **Papan Misi** di Plaza Koloni Primus (dekat hub), interaksi seperti masuk bangunan |
| Kapasitas board | **5 misi tersedia**. Penuh + belum ada yang selesai → **tidak nambah** sampai ada yang resolved |
| Sumber misi | **Fixed** (daftar statis, kamu isi nanti) + **AI-generated** (jika bridge + API key + model terisi) |
| Aset AI | Boss sementara, item hadiah sementara, dsb. — blueprint low-poly via generator yang sudah ada |
| Penanda aset temporer | Prefix id `tmp_` (contoh `tmp_boss_mis_ai_17`) |
| Garbage Collector | Buang `tmp_*` tertua yang **tidak direferensikan** misi aktif/save saat DB custom melewati batas |
| Generator aset | **Queue background**, satu job dalam satu waktu, tidak pernah memblokir game loop (~1 menit/objek di sisi AI) |
| Debugging | `console.info` ber-prefix `[MissionGen]` / `[MissionGC]` setiap mulai–selesai–gagal generate |

---

## 2. Data Model (`src/engine/missionSystem.ts` — baru)

```ts
export type MissionKind = 'hunt_boss' | 'clear_camp' | 'collect' | 'deliver' | 'explore';
export type MissionStatus = 'available' | 'active' | 'completed' | 'failed' | 'expired';
export type MissionSource = 'fixed' | 'ai';

export interface MissionObjective {
  kind: 'defeat_boss' | 'defeat_pack' | 'collect_item' | 'reach_zone';
  labelId: string;
  labelEn: string;
  /** id objek musuh/item (bisa tmp_ atau bawaan) */
  targetObjectId?: string;
  targetCount?: number;
  zoneCenter?: { x: number; z: number };
  zoneRadius?: number;
}

export interface MissionRewards {
  credits: number;
  /** item hadiah — id bawaan (wpn_/itm_) atau tmp_ dari AI */
  items: { itemId: string; qty: number }[];
  exp?: number;
}

export interface Mission {
  id: string;                       // 'fx_...' (fixed) | 'mis_ai_...' (AI)
  source: MissionSource;
  kind: MissionKind;
  titleId: string;  titleEn: string;
  briefId: string;  briefEn: string;
  difficulty: 1 | 2 | 3 | 4 | 5;
  objectives: MissionObjective[];
  rewards: MissionRewards;
  status: MissionStatus;
  createdAt: number;                // Date.now()
  deadlineSol?: number;             // opsional: kedaluwarsa per sol
  /** aset tmp_ milik misi ini — dilindungi dari GC selama direferensikan */
  tempAssetIds: string[];
  /** status siap-tampil di board (misi AI menunggu brief; aset menyusul) */
  readiness: 'generating' | 'ready' | 'fallback';
}
```

State papan disimpan di engine (bukan React state) agar bisa diakses spawn/turn-in/GC:

```ts
interface MissionBoardState {
  missions: Mission[];              // semua kecuali purged
  completedCount: number;
  failedCount: number;
  solAnchor: number;                // untuk refill & expiry
}
```

Persist: tambah field opsional `missions?: MissionBoardState` + `tempAssetIds?: string[]`
pada `EngineSaveData` (pola `data.missions ?? ...` yang sudah dipakai `materials`/`unlockedBlueprints`).

---

## 3. Lokasi & UX Mission Board

1. **Model board**: entri baru di `OBJECT_DATABASE` (`bld_mission_board` — statik low-poly, kamu
   masukkan lewat daftar aset nanti; sementara bisa meminjam `bld_colony_hub` sebagai placeholder).
2. **Penempatan**: tambah 1 baris di `COLONY_BUILDINGS` (openWorld.ts), mis. `{ objectId: 'bld_mission_board', x: 13.6, z: 13.6, rotY: 0 }` — plaza koloni.
3. **Interaksi**: memakai pola `isBarBuilding()` — helper `isMissionBoardBuilding(objectId)`
   (cek nama mengandung "papan misi"/"mission board"). Saat `findNearestEnterableBuilding`
   mendeteksi board → prompt **[E] Buka Papan Misi** → buka `MissionBoardModal`
   (bukan interior bangunan).
4. **MissionBoardModal** (komponen baru, pola visual `ColonyFacilityModal`):
   - Tab: `Tersedia (n/5)` · `Aktif` · `Riwayat`
   - Kartu misi: judul, brief, difficulty (bintang), sumber badge (`PAPAN` / `AI`), rewards,
     status aset (`Menyiapkan boss…` bila `generating`)
   - Tombol: **Terima** (maks 3 misi aktif), **Serahkan** (turn-in di board saat objective collect terpenuhi),
     **Lacak** (toggle tampil di HUD tracker), **Batalkan** (mis. penalti kecil)
   - Dev (menu bawah, seperti pola "Engine Dev"): `+1 Misi AI Sekarang`, `Lihat Queue`, `Purge GC Sekarang`

5. **HUD tracker**: strip ringkas kiri-atas di viewport (di bawah panel biome) untuk misi aktif —
   judul + progress objective (`Boss 0/1`, `Scrap 2/5`) + jarak ke zona. Progress update tiap 0.22s
   (sama dengan `lastUiSync`, jadi tidak menambah render).

---

## 4. Aturan Muncul Periodik (pool 5)

```
MISSION_BOARD_CAPACITY = 5          // misi 'available' di board
MAX_ACTIVE_MISSIONS   = 3           // yang sedang dijalankan pemain
```

- **Trigger refill** (dicek tiap 0.22s bersama `lastUiSync`, murah):
  1. `available.length < CAPACITY` **dan** ada misi yang `completed/failed/expired` sejak refill terakhir → jadwalkan spawn.
  2. Spawn dibatasi jeda (`MISSION_REFILL_COOLDOWN_MS = 90s` real-time) biar tidak meledak saat pemain menyelesaikan 3 misi beruntun.
  3. Saat load save / mulai game baru: jika di bawah kapasitas, isi pelan-pelan (1 misi tiap cooldown) — **bukan** langsung 5.
- **Jadi bila 5 tersedia dan tidak ada yang resolved → tidak ada misi baru.** (aturan yang kamu minta, eksplisit)
- **Sumber saat refill**:
  - Fixed: rotasi "least-recently-offered" dari `FIXED_MISSIONS` (tidak duplikat judul yang sama di board).
  - AI: hanya bila `isAiConfigured()` (bridge + model terisi; API key wajib kecuali provider gemini tanpa key custom). Jika AI tidak siap → slot diisi fixed / `readiness: 'fallback'` (mis. tetap muncul dengan boss bawaan).
- **Expiry**: misi punya `deadlineSol` opsional (AI: 1–3 sol; fixed: ikut data). Cek saat nilai `sol` bertambah → `expired`, memicu refill.

---

## 5. Misi Fixed (kamu isi nanti)

File baru `src/data/missions.ts`:

```ts
export const FIXED_MISSIONS: MissionTemplate[] = [ /* ...diisi kamu... */ ];

// ============================================================
// DAFTAR ASET (DIISI MANUAL — lihat MISSION_SYSTEM_PLAN.md §9)
//  - model musuh fixed: id OBJECT_DATABASE (chr_/fau_/tmp_)
//  - model item fixed:  wpn_/itm_
//  - zona: koordinat dunia (dunes 67m, gua timur 147m, kawah 151m)
// ============================================================
```

5 jenis objective siap dipakai engine:

| Kind | Eksekusi di engine | Selesai ketika |
|---|---|---|
| `defeat_boss` | spawn 1 musuh (bisa `tmp_`) di `zoneCenter` saat misi diterima | musuh mati |
| `defeat_pack` | spawn 3–5 musuh pack di zona | semua mati |
| `collect_item` | target hitung di inventaris regu (drop dari pack/prop) | qty terpenuhi → serah di board |
| `deliver` | ambil paket di zona A, serah di board | turn-in |
| `reach_zone` | penanda GPS; cek proximity per frame | pemain masuk radius |

Spawn musuh misi memakai jalur `BattleEnemyState` + `enemyActorMap` yang sudah ada
(auto-encounter 6.8 tile tetap berlaku; musuh misi diberi flag `missionUid` agar
matinya menghitung objective, bukan hanya menghilang).

---

## 6. Misi AI-Generated

**Dua lapis** (biar murah-mahal terpisah):

### 6a. Brief generator — teks saja (cepat, ±2–5 detik)
- Endpoint server baru di `server.ts`: `POST /api/mission/generate-brief`
  (pola sama dengan `generate-actor-role`: `callBridgeChat` + system prompt ketat + parse JSON + **clamp/validasi manual**).
- Output: `{ titleId/En, briefId/En, kind, difficulty, objectives[], rewards }` —
  server **tidak percaya** hasil mentah: kind di-whitelist, targetCount 1–8, credits 40–900,
  objective maks 2, difficulty 1–5. Contoh concept boss/item disertakan sebagai prompt aset.
- Gagal/timeout → mission di-skip atau dipakai template fallback (§6c).

### 6b. Asset generator — model low-poly (lambat, ±1 menit/objek)
Memakai endpoint yang **sudah ada** (`POST /api/gemini/generate-poly-object`) lewat queue (§7):
- **Boss sementara**: `category 'character'|'fauna'` → blueprint tervalidasi →
  `registerCustomBlueprint({ id: 'tmp_boss_<missionId>', ... })` → otomatis masuk
  `OBJECT_DATABASE` (sinkron `syncCustomObjectsIntoDatabase` sudah ada) → bisa di-spawn sebagai musuh.
- **Item hadiah sementara**: `category 'item'|'weapon'` → `tmp_item_<missionId>_<n>` →
  stat item (dmg/range/heal) diambil dari brief, disimpan di mission (bukan `BATTLE_ITEMS` statis);
  overlay registry kecil `getBattleItemDefWithTemp(id)` saat equip/pakai.
- **Opsional nanti**: prop marka zona (crystal camp), NPC pemberi misi.

### 6c. Fallback wajib
Jika brief/aset gagal 2x (bridge mati, 422, dsb.):
- Brief → pakai 3–4 template kalimat parametrik ("Bersihkan sarang [biome] …").
- Boss → model bawaan (`chr_exo_heavy` / `fau_mars_wolf` sesuai difficulty).
- Item → `itm_mars_bread` / `wpn_thrown_rock` + credits lebih besar.
- Mission tetap playable, `readiness: 'fallback'`, badge "aset generik" di board.
- Queue tetap jalan untuk misi berikutnya; retry otomatis saat bridge online kembali.

---

## 7. Background Queue (tidak mengganggu game)

Modul `src/engine/missionAssetQueue.ts`:

```ts
type QueueJob =
  | { type: 'brief';    missionId: string }
  | { type: 'asset';    missionId: string; objectId: string; prompt: string; category: ObjectCategory; rigKind?: RigKind };

// 1 worker, FIFO dengan priority: brief > asset(misi AKTIF) > asset(misi available)
// antar-job diberi jeda 1.5s; TIDAK ada polling game-loop — murni async fetch chain.
```

- Karena generator AI ~1 menit **di sisi server**, fetch tidak pernah memblokir frame.
  Yang mahal di klien hanya: `registerCustomBlueprint` (compile geometry — cepat) dan
  **thumbnail bake** (render WebGL kecil) → thumbnail sengaja **lazy**: dibake saat pertama
  kali kartu misi/boss terlihat di UI, bukan saat selesai generate.
- **Dedupe**: objectId yang sudah ada di registry / sudah masuk queue → skip.
- **Re-enqueue saat load**: save punya misi `source:'ai'` dengan `tempAssetIds` yang
  hilang dari registry (ter-GC di sesi lain) → brief tetap, aset di-re-queue otomatis.
- **Pause kondisi**: queue berhenti menarik job baru selama `battleActive` (job yang
  sedang jalan dibiarkan selesai — hanya network wait). Lanjut otomatis setelah battle.

### Log debugging (selalu aktif, murah)

```
[MissionGen] Queue brief mis_ai_17 (queue=1)
[MissionGen] Brief mis_ai_17 OK 4.1s — "Ratu Sarang Kumbang" (hunt_boss, diff 3)
[MissionGen] Queue asset tmp_boss_mis_ai_17 (queue=1) — prompt: "queen insect boss, neon pods…"
[MissionGen] Asset tmp_boss_mis_ai_17 START (bridge gemini/fl…
[MissionGen] Asset tmp_boss_mis_ai_17 DONE 58.6s — 1.420 tris ✓ terdaftar ke DB
[MissionGen] Asset tmp_item_mis_ai_17_1 RETRY 1/1 (422: terlalu sederhana)
[MissionGen] Fallback boss mis_ai_17 → chr_exo_heavy
[MissionGC] custom=41/40 → purge 9 tmp_ (mission done >3 sol, tak direferensikan)
```

Toggle tampil di `SystemMenuModal › Opsi Grafis & Audio › Log Generator: ON/OFF` (default **ON**).

---

## 8. Garbage Collector aset `tmp_`

```
TMP_SOFT_LIMIT = 40    // mulai purge
TMP_PURGE_TO   = 24    // target setelah purge
```

**Pemicu**: setelah `registerCustomBlueprint` `tmp_` baru, atau saat turn-in/expiry.

**Aturan urutan purge (tertua dulu, hanya yang tidak direferensikan):**
1. Bukan milik misi `available|active|generating`.
2. Tidak ada di inventaris/regu **semua slot save engine** (scan localStorage `red_shaft_engine_save_v1_*` — murah, hanya cek string id).
3. Misi pemiliknya sudah `completed/failed/expired` lebih dari 3 sol → prioritas purge.

**Eksekusi**: `removeCustomBlueprint(id)` (registry auto-sync DB) +
`invalidateBakedThumbnail(id)` + hapus dari `tempAssetIds` misi pemiliknya +
log `[MissionGC]`.

Tombol dev **"Purge GC Sekarang"** di board untuk testing.

---

## 9. Daftar Aset — kerangka untuk kamu isi

`src/data/missions.ts` menyediakan kerangka; kamu cukup mengisi data:

```ts
// 1. Misi fixed (judul, brief, objective, rewards) — id aset pakai yang sudah ada
FIXED_MISSIONS: MissionTemplate[]

// 2. Model board (opsional): id model "papan misi" — placeholder: bld_colony_hub
MISSION_BOARD_OBJECT_ID

// 3. Prompt konsep boss AI per difficulty (untuk generator) — boleh kosong, ada default
AI_BOSS_CONCEPTS: { difficulty: number; promptId: string }[]

// 4. Drop table collect (item id + qty) — pakai wpn_/itm_ bawaan
COLLECT_POOL: { itemId: string; qty: [min, max] }[]

// 5. Zona misi (koordinat landmark yang sudah ada)
ZONES: { id: 'dunes_relay'|'cave_east'|'cave_south'|'colony_outskirt'; x; z; radius }
```

---

## 10. Tahap Implementasi

| Fase | Isi | Estimasi |
|---|---|---|
| **1** | Data model + `missions.ts` kerangka + board building + `MissionBoardModal` + accept/track/turn-in + rewards + persist save | dasar terpenting |
| **2** | Aturan refill pool-5 (cooldown, rotasi fixed, expiry per sol, HUD tracker) | kecil |
| **3** | Server `generate-brief` + integrasi queue brief + fallback + log `[MissionGen]` | sedang |
| **4** | Queue asset (boss/item `tmp_`) + register DB + lazy thumbnail + fallback model | sedang |
| **5** | GC + re-enqueue aset saat load + dev buttons + pengujian storage penuh | kecil |

**Risiko & mitiasi**

| Risiko | Mitiasi |
|---|---|
| AI menghasilkan blueprint jelek/422 | retry 1x → fallback model bawaan; mission tetap jalan |
| Bridge/API tidak diisi | semua fitur AI jadi no-op; board jalan penuh dengan misi fixed |
| Item `tmp_` ter-GC padahal di tas pemain (save lama) | GC memindai semua slot save sebelum purge |
| Queue menumpuk (banyak misi aktif) | batas queue 6 job; sisanya antre di refill berikutnya |
| generate-brief menghasilkan JSON liar | clamp ketat di server + whitelist kind/objective |

---

## 11. Keputusan Final (dikonfirmasi)

| Pertanyaan | Keputusan |
|---|---|
| Maks misi aktif | **3** |
| Batalkan misi | Boleh, **asuransi hangus** (tanpa refund), musuh misi dihapus |
| Expiry per sol | **Ya**, langsung di Fase 1 (1–3 sol per misi) |
| Model papan misi | **Dibuat authored** (`bld_mission_board`) |

### 11a. Asuransi & Risiko Misi

```
Premi asuransi (dibayar saat TERIMA misi) = 50 CR + 5% dari reward kredit
Selesai misi                              = reward penuh (premi TIDAK kembali)
Batal / gagal / kedaluwarsa               = premi hangus
  · Senjata yang sedang dipakai           → SELALU AMAN ("aset senjata kembali")
  · Senjata cadangan di tas               → AMAN
  · Item habis pakai di tas               → HILANG SETENGAH per tumpukan (hanya saat kalah)
  · Barang di Bank Deposit                → SELALU AMAN 100%
```

Premi bersifat biaya murni (risk fee): makin besar reward, makin mahal "tiket" misinya.

### 11b. Bank Deposit (`bld_bank`)

- Bangunan authored di plaza koloni (dekat hub). Interaksi `[F]` → **BankVaultModal**.
- Vault bersama satu regu (satu penyimpanan, bukan per anggota), persist di save engine.
- Deposit/withdraw per tumpukan item dari/ke tas anggota regu (pola transfer item yang sudah ada).
- Slot vault besar (mis. 24 tumpukan) — cukup untuk aset mahal sebelum ekspedisi.

### 11c. Ekonomi Awal — Musuh Kecil Random

- **Roaming pack director** di engine tick: jaga 2 pack musuh kecil hidup di gurun
  (jarang 25–60 tile dari pemain, biome dunes), respawn tiap ±2 menit jika kurang.
- Pack kecil = 2–3 musuh ringan (kadal, serigala, pengintai) → koin kredit 25–70 CR/musuh
  + kadang item (memakai `lootDropSystem` yang sudah ada) → sumber uang awal untuk asuransi.
- Pack test bawaan dekat koloni tetap ada sebagai "musuh pertama".
