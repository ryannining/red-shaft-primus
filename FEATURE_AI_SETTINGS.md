# CATATAN PENAMBAHAN FITUR — Pengaturan Umum (AI Model + Grafik)

> Dokumen ini mencatat **semua** perubahan yang saya buat di source `primus-v2` untuk fitur
> **"Model AI umum via AI bridge"** + **"Pengaturan Umum (AI & Grafik)"** + **persist localStorage**.
> Tujuan: fitur ini bisa dibuat ulang (reproduce) di source baru yang belum di-download.
>
> Baseline source: `primus-v2` (React 19 + Three.js + Vite + Express `server.ts`, app AI Studio
> "Red Shaft: Primus"). Semua path di bawah relatif ke root proyek.

---

## 0. Ringkasan fitur

1. **Pengaturan Umum** — satu modal (`GeneralSettingsModal`) dengan 2 section:
   - **AI / Penyedia Model**: URL AI bridge, jenis penyedia (OpenAI-Compatible / Gemini), base URL,
     API key, model (+ tombol **Muat** = ambil daftar model + uji koneksi), tingkat penalaran.
   - **Grafik**: skala resolusi, Ambient Occlusion (GTAO), bayangan matahari + kualitas,
     jarak pandang (chunk radius), batas FPS. Plus badge FPS.
2. **Model AI umum**: generator objek 3D (`ObjectGeneratorModal`) tidak lagi hard-code ke Gemini.
   Ia me-relay request melalui **AI bridge** (`aibridge.go`, port `:8090`) ke penyedia apa pun
   (OpenAI-compatible / Gemini) memakai provider+key+model yang diisi user.
3. **Persist**: setelan AI & grafik disimpan ke `localStorage`, dimuat ulang saat refresh.

**Cara kerja relay** (penting):
```
Browser (ObjectGeneratorModal)
   │  POST /api/gemini/generate-poly-object  { prompt, category, referenceImageBase64?, ai:{...} }
   ▼
server.ts  ──(baca body.ai)──►  POST {bridge}/api/chat  (SSE, body: {messages, settings:{baseUrl,apiKey,model,thinking}})
   ▼
AI bridge (aibridge.go, :8090)  ──►  upstream provider (OpenAI-compatible / Gemini)
   ▼
balasan JSON blueprint (mars-poly-v2) di-parse & divalidasi → dikembalikan ke browser
```
Endpoint bridge yang dipakai: `POST /api/chat` (SSE) dan `POST /api/models`.
Bridge bersifat netral-provider: kita kirim `settings.baseUrl/apiKey/model` per-request.

---

## 1. FILE BARU

### 1.1 `src/engine/aiSettings.ts`  (BARU)
Tipe + default + load/save localStorage untuk setelan AI.

```ts
export type AiProviderKind = 'openai' | 'gemini';
export type AiThinkingLevel = 'off' | 'low' | 'normal';

export interface AiSettings {
  bridgeUrl: string;        // mis. http://127.0.0.1:8090
  provider: AiProviderKind; // 'openai' | 'gemini'
  baseUrl: string;          // upstream OpenAI-compatible (tanpa /chat/completions); diabaikan utk gemini
  apiKey: string;
  model: string;
  thinking: AiThinkingLevel;
}

const STORAGE_KEY = 'primus.ai.settings.v1';
export const GEMINI_DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const DEFAULT_AI_SETTINGS: AiSettings = {
  bridgeUrl: 'http://127.0.0.1:8090', provider: 'openai',
  baseUrl: '', apiKey: '', model: '', thinking: 'low',
};

export function loadAiSettings(): AiSettings { /* baca localStorage, merge dgn default */ }
export function saveAiSettings(s: AiSettings): void { /* tulis localStorage */ }
export function effectiveBaseUrl(s): string { /* gemini → baseUrl||GEMINI_DEFAULT_BASE; openai → baseUrl */ }
export function isAiConfigured(s): boolean { /* bridgeUrl+model terisi, dan (gemini: baseUrl||key) / (openai: baseUrl+key) */ }
```

### 1.2 `src/engine/graphicsSettings.ts`  (BARU)
Objek grafik **mutable** (dibaca render loop tiap frame tanpa re-subscribe effect) + persist.

```ts
export type ShadowQuality = 'off'|'low'|'medium'|'high';
export type FpsCap = 0|30|45|60;
export interface GraphicsSettings {
  renderScale: number;        // multiplier ke devicePixelRatio (0.5 = setengah resolusi)
  ambientOcclusion: boolean;  // GTAO
  shadows: boolean; shadowQuality: ShadowQuality;
  chunkRadius: number;        // radius streaming chunk terrain
  fpsCap: FpsCap;
}
export const SHADOW_RESOLUTION = { off:0, low:512, medium:1024, high:2048 };
export const DEFAULT_GRAPHICS_SETTINGS = { renderScale:0.5, ambientOcclusion:true, shadows:true, shadowQuality:'medium', chunkRadius:2, fpsCap:0 };
export const graphicsSettings: GraphicsSettings = { ...DEFAULT_GRAPHICS_SETTINGS };
const GRAPHICS_STORAGE_KEY = 'primus.graphics.settings.v1';
export function loadGraphicsSettings(): void { /* Object.assign(graphicsSettings, JSON.parse(localStorage...)) */ }
export function saveGraphicsSettings(): void { /* localStorage.setItem(...) */ }
```

### 1.3 `src/components/GeneralSettingsModal.tsx`  (BARU — menggantikan `GraphicsSettingsModal`)
Modal "Pengaturan Umum" dengan section **AI** dan **Grafik**. Props:
```
language, fps,
renderScale, aoEnabled, shadowsEnabled, shadowQuality, chunkRadius, fpsCap,
onRenderScale, onAoEnabled, onShadowsEnabled, onShadowQuality, onChunkRadius, onFpsCap,
aiSettings, onAiSettings, onClose
```
- Header: judul + badge `{fps} FPS` + tombol close.
- **Section AI**: input `URL AI Bridge`; toggle jenis penyedia (OpenAI-Compatible / Gemini);
  input `Base URL` (hanya utk openai); input `API Key` (password); `Model`
  (dropdown bila daftar model sudah dimuat, otherwise input teks) + tombol **Muat**
  (`POST /api/ai/models` → tampilkan pesan "Terhubung — N model tersedia" / error);
  segmented `Tingkat Penalaran` (Mati/Rendah/Normal); pill status koneksi (`isAiConfigured`).
- **Section Grafik**: `Skala Resolusi` (100/75/50/35%), toggle `AO`, toggle `Bayangan`,
  `Kualitas Bayangan` (off/512/1024/2048px), `Jarak Pandang` (1/2/3 → "3×3/5×5/7×7"), `Batas FPS` (Uncapped/30/45/60).
- Semua perubahan langsung memanggil callback `on*` (yang di App akan persist).
- Helper internal: `SectionHeader`, `ToggleRow`, `SegmentedRow<T>`, `TextField`.

> **Catatan migrate:** file lama `src/components/GraphicsSettingsModal.tsx` **dihapus** (digantikan file ini).

### 1.4 Relay di `server.ts`  (TAMBAHAN — lihat §2.1 untuk detail)
Helper + endpoint untuk relay ke bridge (bukan file baru, tapi blok kode baru):
- `callBridgeChat(ai, messages)` — POST `{bridge}/api/chat`, parse SSE (`data:` lines),
  kumpulkan `delta.content` (dan `reply` pada event `done`), lempar error bila ada `error`.
- `callBridgeModels(ai)` — POST `{bridge}/api/models`, kembalikan `string[]`.
- Endpoint `POST /api/ai/models` → `{ models: [...] }`.
- Branch relay di dalam `handleGeneratePolyObject`.

---

## 2. FILE YANG DIUBAH

### 2.1 `server.ts`
**(a) Tambah import & konstanta** (di atas):
```ts
interface RelayAiSettings { bridgeUrl?:string; provider?:'openai'|'gemini'; baseUrl?:string; apiKey?:string; model?:string; thinking?:string; }
const GEMINI_DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';
function normalizeBridgeUrl(u){ return (u||'').trim().replace(/\/+$/,''); }
function relayBase(ai){ return ai.provider==='gemini' ? (ai.baseUrl||'').trim()||GEMINI_DEFAULT_BASE : (ai.baseUrl||'').trim(); }
```
**(b) `callBridgeChat` + `callBridgeModels`** (lihat §1.4). Kunci parsing SSE:
- baca `await resp.text()`, split per baris, ambil yang diawali `data:`,
  `JSON.parse` tiap payload, kumpulkan `delta.content`, dan `reply` saat `done`.
- Jika `!resp.ok` → throw `AI bridge {status}: {snippet}`.

**(c) Endpoint `POST /api/ai/models`** (dalam `startServer`, setelah `/api/health`):
```ts
app.post('/api/ai/models', async (req,res)=>{
  const { ai } = req.body; if(!ai) return res.status(400).json({error:'Setelan AI tidak terkirim.'});
  try { res.json({ models: await callBridgeModels(ai) }); }
  catch(err){ res.status(502).json({ error: err.message }); }
});
```

**(d) `handleGeneratePolyObject` — PINDAHKAN guard Gemini ke BAWAH branch relay.**
Urutan penting: `const ai = createGeminiClient(); if(!ai){500}` **harus di bawah** blok `body.ai`,
kalau tidak, request relay selalu gagal 500 "GEMINI_API_KEY belum tersedia". Struktur akhir:
```ts
const handleGeneratePolyObject = async (req,res)=>{
  try{
    const body = req.body;                       // { prompt, category, referenceImageBase64?, ai? }
    if (body.ai && (body.ai.bridgeUrl || body.ai.model)) {
      // bangun system+user message (system = EXTERNAL_AI_SYSTEM_PROMPT),
      // user content = [ {type:'image_url',image_url:{url:'data:mime;base64,...'}}?, {type:'text',text:userText} ]
      // userText menyertakan CATEGORY_VOXEL_STANDARDS[category].gridBounds + STYLE + brief + "Return ONLY JSON mars-poly-v2".
      try {
        const reply = await callBridgeChat(body.ai, [
          { role:'system', content: EXTERNAL_AI_SYSTEM_PROMPT },
          { role:'user',   content: content0 },
        ]);
        const parsed = parseJsonFromGemini(reply);
        const validated = validateAndNormalizeBlueprint({ ...parsed, schemaVersion:'mars-poly-v2', category, voxelScale:1.0 });
        if (validated.ok) return res.json({ blueprint: validated.blueprint });
        return res.status(422).json({ error:`Penyedia AI menghasilkan model tidak valid (${validated.error})...` });
      } catch(e){ return res.status(502).json({ error: e.message }); }
    }
    // FALLBACK legacy: server-side Gemini key (AI Studio Secrets)
    const ai = createGeminiClient();
    if (!ai) return res.status(500).json({ error:'Belum ada penyedia AI. Isi Provider+Key+Model di Pengaturan Umum › AI, atau set GEMINI_API_KEY di server.' });
    /* ...logika Gemini lama yang sudah ada (runAttempt loop, evaluateBlueprintQuality, dst.)... */
  } catch(err){ /* 500 */ }
};
```

### 2.2 `src/main.tsx`
Hydrate setelan persist SEBELUM render pertama:
```ts
import { loadGraphicsSettings } from './engine/graphicsSettings';
import { loadAiSettings } from './engine/aiSettings';
loadGraphicsSettings();
loadAiSettings();
createRoot(...).render(<App />);
```

### 2.3 `src/App.tsx`
- **Import**:
  ```ts
  import { GeneralSettingsModal } from './components/GeneralSettingsModal';
  import { graphicsSettings, loadGraphicsSettings, saveGraphicsSettings, type FpsCap, type ShadowQuality } from './engine/graphicsSettings';
  import { loadAiSettings, saveAiSettings, type AiSettings } from './engine/aiSettings';
  ```
- **State** (di dalam `App()`):
  ```ts
  const [graphics, setGraphics] = useState({ renderScale, ambientOcclusion, shadows, shadowQuality, chunkRadius, fpsCap }); // init dari graphicsSettings
  const [liveFps, setLiveFps] = useState(0);
  const [aiSettings, setAiSettings] = useState<AiSettings>(() => loadAiSettings());
  const [generalSettingsOpen, setGeneralSettingsOpen] = useState(false);

  const updateGraphics = <K extends keyof typeof graphics>(key:K, value) => {
    (graphicsSettings as unknown as Record<string, unknown>)[key as string] = value; // mirror ke objek mutable
    setGraphics(prev => { const next = {...prev,[key]:value}; saveGraphicsSettings(); return next; }); // persist
  };
  const updateAiSettings = useCallback((next: AiSettings) => { setAiSettings(next); saveAiSettings(next); }, []);
  ```
- **Render `VoxelMarsViewport`**: tambah props
  `onFpsUpdate={setLiveFps}`, `onOpenGeneralSettings={() => setGeneralSettingsOpen(true)}`, dan
  semua props grafik + handler (`renderScale, aoEnabled, shadowsEnabled, shadowQuality, chunkRadius, fpsCap, onRenderScale, onAoEnabled, onShadowsEnabled, onShadowQuality, onChunkRadius, onFpsCap`).
- **Render modal** (dalam blok `engineView==='VOXEL_ENGINE'`, setelah workbench):
  ```tsx
  {generalSettingsOpen && (
    <GeneralSettingsModal
      language={lang} fps={liveFps}
      renderScale={graphics.renderScale} aoEnabled={graphics.ambientOcclusion}
      shadowsEnabled={graphics.shadows} shadowQuality={graphics.shadowQuality}
      chunkRadius={graphics.chunkRadius} fpsCap={graphics.fpsCap}
      onRenderScale={v=>updateGraphics('renderScale',v)} onAoEnabled={v=>updateGraphics('ambientOcclusion',v)}
      onShadowsEnabled={v=>updateGraphics('shadows',v)} onShadowQuality={(v:ShadowQuality)=>updateGraphics('shadowQuality',v)}
      onChunkRadius={v=>updateGraphics('chunkRadius',v)} onFpsCap={(v:FpsCap)=>updateGraphics('fpsCap',v)}
      aiSettings={aiSettings} onAiSettings={updateAiSettings}
      onClose={()=>setGeneralSettingsOpen(false)} />
  )}
  ```

### 2.4 `src/components/VoxelMarsViewport.tsx`
- **Props interface**: tambah `onOpenGeneralSettings: () => void;` (dan `onFpsUpdate?: (fps:number)=>void;`
  plus props grafik jika belum ada dari langkah grafik sebelumnya).
- **Import**: hapus `GraphicsSettingsModal`; tambah `import { graphicsSettings, SHADOW_RESOLUTION, type ShadowQuality, type FpsCap } from '../engine/graphicsSettings';`
- **Tombol dock** (`Res {Math.round(renderScale*100)}%`, ikon `Globe`): `onClick={onOpenGeneralSettings}`.
  Label menampilkan `Res X%` (+ `· AO OFF` bila AO mati).
- **Render loop** membaca `graphicsSettings` langsung:
  - `if (composer && gtaoPass && graphicsSettings.ambientOcclusion) composer.render(); else renderer.render(...)`
  - FPS cap & penghitung FPS di awal `tick()`:
    ```ts
    const cap = graphicsSettings.fpsCap;
    fpsFrameAccum.current += rawDt; fpsFrameCount.current++;
    if (cap>0){ fpsCapAccum.current+=rawDt; if(fpsCapAccum.current < 1/cap){ frameId=requestAnimationFrame(tick); return; } fpsCapAccum.current=0; }
    fpsReportAccum.current += rawDt;
    if (fpsReportAccum.current>=1){ const avg=fpsFrameAccum.current/Math.max(1,fpsFrameCount.current); if(avg>0) onFpsUpdateRef.current?.(Math.round(1/avg)); fpsReportAccum.current=0; fpsFrameAccum.current=0; fpsFrameCount.current=0; }
    ```
    (refs: `onFpsUpdateRef`, `fpsFrameAccum`, `fpsFrameCount`, `fpsReportAccum`, `fpsCapAccum`.)
- **Renderer init**: `renderer.setPixelRatio(isSoftwareGl?1:Math.min(dpr,2)*graphicsSettings.renderScale)`;
  `renderer.shadowMap.enabled = graphicsSettings.shadows`.
- **Chunk dinamis**: di `syncChunksAround` ganti `CHUNK_VIEW_RADIUS` → `const radius = graphicsSettings.chunkRadius;`
  (loop unload & load memakai `radius`). Tambah `forceChunkRescanRef` yang me-reset `lastChunkX/lastChunkZ = NaN`
  agar perubahan radius langsung di-rescan.
- **Sun light ref**: `sunLightRef.current = lighting.sunLight;` setelah `createMarsLightingRig`.
- **Effect** sinkron prop → engine:
  - shadow quality: set `sun.castShadow`, `sun.shadow.mapSize.{width,height}=SHADOW_RESOLUTION[q]`, dispose `sun.shadow.map`, lalu `graphicsSettings.shadowQuality/shadows = ...`.
  - chunk radius: `graphicsSettings.chunkRadius = chunkRadius; forceChunkRescanRef.current?.();`
  - fpsCap: `graphicsSettings.fpsCap = fpsCap;`
- **Hapus** state lokal `graphicsOpen/setGraphicsOpen` dan render `GraphicsSettingsModal` lama.

### 2.5 `src/components/ObjectGeneratorModal.tsx`
- Import `import { loadAiSettings } from '../engine/aiSettings';`
- Di `handleGenerateGemini`, sertakan setelan AI pada body fetch:
  ```ts
  const ai = loadAiSettings();
  body: JSON.stringify({ prompt, category, referenceImageBase64, referenceImageMimeType, ai })
  ```
- Ubah teks error generik: `'Gagal membuat objek dengan AI.'`.

### 2.6 `src/engine/openWorld.ts` (opsional, hanya jika radius chunk dibuat dinamis penuh)
`CHUNK_VIEW_RADIUS` tetap diekspor, tetapi `VoxelMarsViewport` kini memakai `graphicsSettings.chunkRadius`.

### 2.7 `vite.config.ts` (opsional)
Menambah `resolve.dedupe: ['react','react-dom']` tidak menyelesaikan kasus symlink lintas-filesystem.
**Solusi sebenarnya** ada di cara menjalankan (§3), bukan di config. Boleh dibiarkan tanpa `dedupe`.

---

## 3. CARA MENJALANKAN (PENTING — terkait bug React ganda)

Source asli ada di SMB share (`/mnt/smbshare/game1/primus-v2`) yang di-mount dengan **`noexec`**,
sehingga binary `node_modules` (esbuild/tsx) **tidak bisa dieksekusi** di sana. Menjalankan `bun install`
+ `bun run dev` langsung di share **gagal** (`EACCES` saat postinstall esbuild).

**Solusi yang terbukti**: salin proyek ke disk lokal (bukan symlink!) dan jalankan dari sana.
```bash
mkdir -p /tmp/opencode/primus
cd /mnt/smbshare/game1/primus-v2
tar --exclude=node_modules --exclude=.aistudio -cf - . | tar -C /tmp/opencode/primus -xf -
cd /tmp/opencode/primus
bun install
PORT=3000 bun run dev        # server: http://0.0.0.0:3000
```

** Jebakan yang saya temui (JANGAN diulang):**
- **Jangan symlink `src`/`server.ts`** dari share ke folder lokal. Karena share punya `node_modules`
  sendiri, file di bawah `/mnt/smbshare/.../src` me-resolve **React dari share**, sedangkan app jalan
  memakai React lokal → **dua salinan React** → error *"Invalid hook call / useState is null"* dan
  halaman **blank**. `resolve.dedupe` tidak menolong karena path-nya memang berbeda.
- Solusi: **jalankan 100% dari salinan lokal** (satu `node_modules`). Jika ingin source tetap di share,
  pastikan **share TIDAK punya `node_modules` sendiri** (hapus `/mnt/smbshare/game1/primus-v2/node_modules`)
  agar semua resolve ke satu salinan.
- **Alur kerja edit**: edit source di share → sinkron ke salinan lokal → dev server hot-reload:
  ```bash
  cp -r /mnt/smbshare/game1/primus-v2/src /mnt/smbshare/game1/primus-v2/server.ts /tmp/opencode/primus/
  ```
- Jika port 3000 tertahan proses lama: `pkill -9 -f "[t]sx server"; pkill -9 -f "bun run dev"`, lalu cek
  `ss -ltnp | grep 3000` dan `kill -9 <pid>`.

---

## 4. VERIFIKASI (yang sudah saya uji end-to-end)

1. `bun install` + `bun run dev` → `[Red Shaft: Primus] Server ready on http://0.0.0.0:3000`.
2. `GET /api/health` → `{"ok":true,"hasGeminiKey":false}`.
3. Buka `http://localhost:3000/` → scene render, tombol **Res 50%** tampil.
4. Klik **Res %** → modal **Pengaturan Umum** muncul: section **AI** (bridge/provider/baseURL/key/model/Muat/
   tingkat penalaran) dan section **Grafik** (resolusi/AO/bayangan/jarak/FPS) + badge FPS.
5. **Persist**: isi API key+model, ubah resolusi ke 35% → tutup → **reload halaman** → nilai tetap
   (terkonfirmasi `localStorage['primus.ai.settings.v1']` & `['primus.graphics.settings.v1']` terisi,
   dan tombol menampilkan `Res 35%` setelah refresh).
6. **Daftar model / uji koneksi**: tombol **Muat** memanggil `/api/ai/models` → lewat bridge → provider.
   (Diuji dengan provider palsu → balasan error upstream diteruskan dengan rapi; dengan mock provider →
   "Terhubung — 2 model tersedia".)
7. **Generate objek 3D** (mock provider): Database Objek → *Generator AI / Prompt* → isi prompt →
   *Generate* → blueprint `mars-poly-v2` tervalidasi, modal tertutup (objek dibuat), **0 error console**.
   Chain: browser → `server.ts` (branch `body.ai`) → bridge `:8090` `/api/chat` → provider → parse+validasi.

**Pengujian relay tanpa provider sungguhan** (opsional, mock OpenAI-compatible di `:8765`):
```bash
# mock: GET /v1/models → {data:[{id:'mock-suit-v1'},...]};  POST /v1/chat/completions → SSE berisi blueprint JSON
curl -X POST localhost:3000/api/ai/models -H 'Content-Type: application/json' \
  -d '{"ai":{"bridgeUrl":"http://127.0.0.1:8090","provider":"openai","baseUrl":"http://127.0.0.1:8765/v1","apiKey":"mock","model":"mock-suit-v1"}}'
```

---

## 5. CHECKLIST REPRODUCE DI SOURCE BARU

- [ ] Tambah `src/engine/aiSettings.ts` (§1.1).
- [ ] Tambah `src/engine/graphicsSettings.ts` (§1.2) — jika grafik sudah ada, pastikan ada `load/save` localStorage.
- [ ] Tambah `src/components/GeneralSettingsModal.tsx` (§1.3); hapus `GraphicsSettingsModal.tsx` lama.
- [ ] `server.ts`: helper relay + `POST /api/ai/models` + pindahkan guard Gemini ke bawah branch `body.ai` (§2.1).
- [ ] `main.tsx`: panggil `loadGraphicsSettings()` & `loadAiSettings()` sebelum render (§2.2).
- [ ] `App.tsx`: state `graphics`+`aiSettings`+`generalSettingsOpen`, `updateGraphics`(persist), `updateAiSettings`(persist), pass props + render modal (§2.3).
- [ ] `VoxelMarsViewport.tsx`: prop `onOpenGeneralSettings`, tombol dock buka modal, render loop baca `graphicsSettings` (AO, fpsCap, renderScale, chunkRadius), FPS cap+counter, effect shadow/chunk, hapus modal lama (§2.4).
- [ ] `ObjectGeneratorModal.tsx`: kirim `ai: loadAiSettings()` pada body generate (§2.5).
- [ ] Jalankan dari salinan lokal (§3); uji persist + relay (§4).
```
