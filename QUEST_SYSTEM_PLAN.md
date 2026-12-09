# RENCANA SISTEM QUEST & DIALOG (riset)

Status: **riset / belum diimplementasi**. Dokumen ini hasil audit kode aktual,
bukan asumsi.

---

## 1. Kondisi Aktual (fakta dari kode)

| Aspek | Kondisi sekarang | Lokasi |
|---|---|---|
| Bentuk misi | Datar: `objectives[]` + `progress[]`, tanpa syarat | `engine/missionSystem.ts:38` |
| Objective | 4 jenis: `defeat_boss`, `defeat_pack`, `collect_item`, `reach_zone` | `missionSystem.ts:18` |
| Status | `available → active → completed/failed/expired/cancelled` (linear) | `missionSystem.ts:14` |
| Prasyarat | **Tidak ada** | — |
| Rantai misi | **Tidak ada** (tiap misi independen) | — |
| Flag / state cerita | **Tidak ada** | — |
| Dialog | Satu baris statis per furnitur interior (`dialogId`/`dialogEn`) | `interiorSystem.ts:139` |
| Cabang dialog | **Tidak ada** | — |
| Efek dialog | **Tidak ada** (hanya teks) | — |
| NPC dunia terbuka | **Tidak ada** (NPC hanya di interior) | — |
| Hook interaksi | `triggerNearbyInteraction()` + `building.special` | `VoxelMarsViewport.tsx:4979` |
| Save | `missions`, `bankVault`, `missionSol` — belum ada flag | `systemSettings.ts` `EngineSaveData` |

**Kesimpulan:** untuk misi bercabang + prasyarat + dialog informatif, perlu 5
lapisan baru. Tidak ada satu pun yang sudah ada setengah jadi.

---

## 2. Lima Lapisan yang Dibutuhkan

```
L1  QuestFlags      — state cerita global (persist di save)
L2  Prasyarat misi  — gating: flag, misi selesai, power minimum
L3  Objective baru  — talk_to_npc, deliver_item, use_object
L4  Dialog bercabang— node + pilihan + efek (setFlag, giveMission, giveItem)
L5  Journal UI      — daftar quest aktif/selesai + petunjuk tahap
```

Urutan implementasi harus L1 → L2 → L3 → L4 → L5 (masing-masing bergantung ke atas).

---

## 3. Bentuk Data (TypeScript)

### L1 — Quest flags

```ts
/** Nilai flag: boolean untuk "sudah terjadi", number untuk counter/tahap. */
export type QuestFlagValue = boolean | number;
export type QuestFlags = Record<string, QuestFlagValue>;

// di EngineSaveData:
questFlags?: QuestFlags;
completedMissionIds?: string[];   // untuk prasyarat "misi X selesai"
```

Contoh flag yang dipakai konten:
```
met_supervisor          : true    // sudah ngobrol Pengawas
sector1_beacon_decoded  : true    // suar Proscenium didekripsi
obsidian_vault_found    : true    // Kubah Obsidian ditemukan
lizard_cull_count       : 3       // counter
```

### L2 — Prasyarat misi

```ts
export interface MissionRequirements {
  /** Semua flag ini harus bernilai truthy. */
  flags?: string[];
  /** Flag ini harus FALSY (mis. jangan tampilkan kalau sudah selesai). */
  notFlags?: string[];
  /** Misi ini harus sudah completed. */
  missionsCompleted?: string[];
  /** Power regu minimum (pakai computeSquadPower yang sudah ada). */
  minPower?: number;
  /** Sembunyikan sampai prasyarat terpenuhi (bukan cuma disabled). */
  hidden?: boolean;
}

// Mission & MissionTemplate mendapat:
requires?: MissionRequirements;
```

`availableMissions(board)` difilter ulang dengan `meetsRequirements(m, flags, completed)`.
Itu satu fungsi murni — murah, tidak mengubah struktur board.

### L3 — Objective baru

```ts
export type MissionObjectiveKind =
  | 'defeat_boss' | 'defeat_pack' | 'collect_item' | 'reach_zone'
  | 'talk_to_npc'      // baru
  | 'deliver_item'     // baru: bawa item ke NPC
  | 'use_object';      // baru: interaksi objek dunia (terminal, suar)

// tambahan field di MissionObjective:
npcId?: string;        // untuk talk_to_npc / deliver_item
objectId?: string;     // untuk use_object
```

`talk_to_npc` diselesaikan saat dialog dengan `npcId` itu dibuka (hook di L4).
`deliver_item` = `collect_item` + `talk_to_npc` digabung: cek qty saat dialog.

### L4 — Dialog bercabang

```ts
export interface DialogueEffect {
  setFlag?: { key: string; value: QuestFlagValue };
  giveMission?: string;        // id misi (template) → masuk board
  giveItem?: { itemId: string; qty: number };
  takeItem?: { itemId: string; qty: number };
  unlockSector?: number;       // untuk gating tambang
  startBattle?: string;        // id pack musuh
}

export interface DialogueChoice {
  textId: string;
  textEn: string;
  /** Pilihan hanya muncul kalau syarat terpenuhi. */
  requires?: MissionRequirements;
  effects?: DialogueEffect[];
  /** Node berikutnya; null = tutup dialog. */
  next?: string | null;
}

export interface DialogueNode {
  id: string;
  speakerId: string;           // nama NPC (i18n)
  linesId: string[];           // beberapa baris, klik untuk lanjut
  linesEn: string[];
  choices?: DialogueChoice[];
  /** Efek otomatis saat node dibuka (mis. setFlag "met_x"). */
  onEnter?: DialogueEffect[];
}

export type DialogueTree = Record<string, DialogueNode>;
```

Penyimpanan: `src/data/dialogues.ts` (konten authored) — satu objek per NPC.

### NPC di dunia terbuka

Perlu memperluas `WORLD_PROPS`/NPC registry dengan field:
```ts
{ id: 'npc_supervisor', x: 14, z: 9, dialogueId: 'dlg_supervisor', labelId: 'Pengawas Primus' }
```
Hook: di `triggerNearbyInteraction()`, sebelum cek prop biasa, cari NPC terdekat
(`≤2.0 tile`) → buka `DialogueModal`.

---

## 4. Contoh Alur Quest Utama (target desain)

```
[Quest Utama] "Jejak Proscenium"

Tahap 1 — mission: talk_to_npc "npc_supervisor"
          prasyarat: —
          efek selesai: setFlag met_supervisor=true, giveMission q_main_02

Tahap 2 — mission: reach_zone "south_road"  (periksa suar)
          prasyarat: flags [met_supervisor]
          efek selesai: setFlag beacon_checked=true, giveMission q_main_03

Tahap 3 — mission: collect_item "itm_proscenium_log" ×1
          prasyarat: flags [beacon_checked]
          efek selesai: setFlag log_found=true, giveMission q_main_04

Tahap 4 — dialog "npc_supervisor" (node khusus)
          syarat: flags [log_found]
          pilihan: "Serahkan log" → takeItem log, setFlag vault_revealed, unlockSector 3

Tahap 5 — mission: defeat_boss "Penjaga Kubah Obsidian"
          prasyarat: flags [vault_revealed]
          efek selesai: setFlag vault_cleared → ending
```

Misi sampingan (fixed board sekarang) tetap jalan paralel — tidak terpengaruh.

---

## 5. Dampak ke Kode yang Sudah Ada

| File | Perubahan |
|---|---|
| `engine/missionSystem.ts` | + `requires`, + 3 objective kind, + `meetsRequirements()`, filter di `availableMissions` |
| `data/missions.ts` | + field `requires` pada template, + misi kampanye |
| `data/dialogues.ts` | **baru** — dialog tree authored |
| `engine/dialogueSystem.ts` | **baru** — runner node, evaluasi choice, apply effect |
| `engine/questFlags.ts` | **baru** — get/set flag, helper `meetsRequirements` |
| `components/DialogueModal.tsx` | **baru** — UI dialog + pilihan |
| `components/QuestJournalModal.tsx` | **baru** — journal (bisa digabung ke MissionBoardModal sebagai tab) |
| `components/VoxelMarsViewport.tsx` | hook NPC di `triggerNearbyInteraction`, apply effect, simpan flag |
| `engine/systemSettings.ts` | + `questFlags`, `completedMissionIds` di `EngineSaveData` |
| `engine/interiorSystem.ts` | NPC interior bisa memakai `dialogueId` tree (opsional, kompatibel) |

Tidak ada breaking change: semua field baru **opsional**, misi fixed lama tetap
berjalan tanpa `requires`.

---

## 6. Tingkat Kompleksitas — pilih sesuai kebutuhan

| Tier | Isi | Usaha | Nilai |
|---|---|---|---|
| **A** | L1 + L2: flag + prasyarat + rantai misi (tanpa dialog) | ~3–4 jam | Quest utama berurutan; cukup untuk struktur campaign |
| **B** | A + L3 + L4: dialog bercabang + NPC dunia + efek | ~1 hari | Alur "ngobrol NPC untuk dapat info/misi" seperti yang diminta |
| **C** | B + L5 + ending + cutscene kamera | ~2–3 hari | Campaign penuh |

**Rekomendasi: mulai Tier A**, lalu B. Tier A sudah memberi 80% rasa "ada
misi utama yang mensyaratkan misi lain".

---

## 7. Risiko

| Risiko | Mitigasi |
|---|---|
| Save lama tanpa `questFlags` | default `{}` saat load; flag hilang = misi prasyarat tidak muncul (aman, tidak crash) |
| Misi kampanye bisa dibatalkan → rantai putus | tandai `uncancellable: true` untuk misi kampanye |
| Dialog tree besar susah dirawat | satu file per NPC / per kampanye; id node berprefiks |
| Flag typo (string bebas) | konstanta `FLAGS` terpusat di `questFlags.ts` |
| Prasyarat mustahil (deadlock) | dev tool "tampilkan semua misi" + log `[Quest]` saat filter |

---

## 8. Catatan Tambahan dari Audit

Dua hal lain yang ditemukan dan relevan untuk campaign:

1. **Kalah battle auto-revive 50% HP** (`VoxelMarsViewport.tsx:2814`) — membuat
   misi kampanye tidak punya taruhan. Sebaiknya diganti "kembali ke koloni +
   denda kredit" sebelum campaign dibangun.
2. **Sektor tambang tidak bergerbang** — `MINE_SECTORS` (3 sektor, teks menyebut
   Kubah Obsidian -700m) bisa dimasuki semua. `unlockSector` di
   `DialogueEffect` di atas dirancang untuk menutup celah ini.
