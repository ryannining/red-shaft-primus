import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  ALL_RIG_KINDS,
  RIG_KIND_SPECS,
  RigKind,
  inferRigKind,
} from './src/engine/animationEngineV3';
import {
  CATEGORY_VOXEL_STANDARDS,
  CustomVoxelBlueprint,
  EXTERNAL_AI_SYSTEM_PROMPT,
  evaluateBlueprintQuality,
  validateAndNormalizeBlueprint,
} from './src/engine/customVoxelRegistry';
import type { ObjectCategory } from './src/engine/voxelObjectCatalog';
import {
  ALL_LIVING_ACTOR_MODES,
  normalizeBehaviorPlan,
} from './src/engine/livingActorSchema';
import { normalizeMusicTheme, type MapMusicTheme } from './src/utils/sound';
import type { PlanetEcosystemId } from './src/engine/planetEcosystems';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_ARP_PATTERN = [0, -1, 2, -1, 3, -1, 1, 2, -1, 3, -1, 2, 0, -1, 1, -1];

// ============================================================================
// FALLBACK PROCEDURAL MUSIC THEME (deterministic per map name + ecosystem)
// Used when no AI provider is configured so every map still gets unique music.
// ============================================================================
const ECOSYSTEM_MUSIC: Record<
  PlanetEcosystemId,
  { keyRoot: number; scale: number[]; chords: number[][]; bassRoots: number[]; mood: string }
> = {
  mars: {
    keyRoot: 38, scale: [0, 2, 3, 5, 7, 9, 10],
    chords: [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 60]],
    bassRoots: [38, 34, 36, 33], mood: 'Atmospheric Mars sci-fi exploration',
  },
  earth_temperate: {
    keyRoot: 36, scale: [0, 2, 4, 5, 7, 9, 11],
    chords: [[48, 55, 60, 64], [53, 60, 64, 67], [45, 52, 57, 60], [43, 50, 55, 59]],
    bassRoots: [36, 41, 33, 31], mood: 'Warm pastoral frontier',
  },
  earth_archipelago: {
    keyRoot: 40, scale: [0, 2, 4, 7, 9],
    chords: [[52, 59, 64, 68], [48, 55, 60, 64], [57, 64, 69, 72], [50, 57, 62, 66]],
    bassRoots: [40, 36, 45, 38], mood: 'Sunlit island adventure',
  },
  ice_europa: {
    keyRoot: 34, scale: [0, 2, 3, 5, 7, 8, 10],
    chords: [[46, 53, 58, 62], [44, 51, 56, 60], [49, 56, 61, 65], [42, 49, 54, 58]],
    bassRoots: [34, 32, 37, 30], mood: 'Cold crystalline isolation',
  },
  alien_biolum: {
    keyRoot: 39, scale: [0, 1, 4, 6, 8],
    chords: [[51, 58, 63, 67], [49, 56, 61, 65], [54, 61, 66, 70], [47, 54, 59, 63]],
    bassRoots: [39, 37, 42, 35], mood: 'Mysterious bioluminescent alien world',
  },
  volcanic_io: {
    keyRoot: 33, scale: [0, 1, 5, 6, 10],
    chords: [[45, 52, 57, 61], [44, 51, 56, 59], [46, 53, 58, 62], [41, 48, 53, 57]],
    bassRoots: [33, 32, 34, 29], mood: 'Tense volcanic fury',
  },
};

function hashStringToSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic procedural theme derived from the map name + ecosystem (no AI needed). */
function buildFallbackMusicTheme(
  mapName: string,
  ecosystem: PlanetEcosystemId | undefined
): MapMusicTheme {
  const base = ECOSYSTEM_MUSIC[ecosystem ?? 'mars'] ?? ECOSYSTEM_MUSIC.mars;
  const seed = hashStringToSeed(mapName || 'primus');
  const rnd = (n: number) => ((seed >>> (n * 3)) % 1000) / 1000;

  // Rotate the chord progression by a name-derived amount so each map differs.
  const rot = seed % base.chords.length;
  const chords = base.chords.map((_, i) => base.chords[(i + rot) % base.chords.length]);
  const bassRoots = base.bassRoots.map((_, i) => base.bassRoots[(i + rot) % base.bassRoots.length]);

  // Scale each chord by +/- 1 semitone using the seed for extra variation.
  const jittered = chords.map((ch, i) =>
    ch.map((n) => n + (i % 2 === 0 ? (rnd(i) > 0.5 ? 1 : 0) : -(rnd(i + 4) > 0.5 ? 1 : 0)))
  );

  const bpm = 74 + Math.floor(rnd(2) * 40); // 74..113
  return normalizeMusicTheme({
    bpm,
    keyRoot: base.keyRoot,
    scale: base.scale,
    chords: jittered,
    bassRoots,
    arpPattern: DEFAULT_ARP_PATTERN,
    mood: `${base.mood} — "${mapName}"`,
  });
}

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseJsonFromGemini(rawText: string): unknown {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const cleaned = trimmed
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    return JSON.parse(cleaned);
  }
}

// ---- AI bridge relay (provider-agnostic, see aibridge.go on :8090) ----

interface RelayAiSettings {
  bridgeUrl?: string;
  provider?: 'openai' | 'gemini';
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  thinking?: string;
}

const GEMINI_DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function normalizeBridgeUrl(url: string): string {
  return (url || '').trim().replace(/\/+$/, '');
}

function relayBase(settings: RelayAiSettings): string {
  if (settings.provider === 'gemini') {
    return (settings.baseUrl || '').trim() || GEMINI_DEFAULT_BASE;
  }
  return (settings.baseUrl || '').trim();
}

interface BridgeChatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<{ type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }>;
}

/**
 * Call the AI bridge's /api/chat SSE endpoint and return the aggregated reply text.
 * The bridge owns provider routing; we only forward settings + messages.
 */
async function callBridgeChat(ai: RelayAiSettings, messages: BridgeChatMessage[]): Promise<string> {
  const bridge = normalizeBridgeUrl(ai.bridgeUrl || '');
  if (!bridge) throw new Error('AI bridge URL belum diisi di Menu Sistem › AI Model.');
  if (!ai.model || !ai.model.trim()) throw new Error('Model AI belum dipilih di Menu Sistem › AI Model.');
  if (ai.provider !== 'gemini') {
    if (!relayBase(ai)) throw new Error('Base URL penyedia belum diisi di Menu Sistem › AI Model.');
    if (!ai.apiKey || !ai.apiKey.trim()) throw new Error('API key penyedia belum diisi di Menu Sistem › AI Model.');
  }

  const body = {
    messages,
    settings: {
      baseUrl: relayBase(ai),
      apiKey: (ai.apiKey || '').trim(),
      model: (ai.model || '').trim(),
      thinking: ai.thinking || 'low',
    },
  };

  const resp = await fetch(`${bridge}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
    body: JSON.stringify(body),
  });

  if (!resp.ok && resp.status !== 200) {
    const text = await resp.text().catch(() => '');
    throw new Error(`AI bridge ${resp.status}: ${text.slice(0, 300)}`);
  }

  const raw = await resp.text();
  const content: string[] = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    try {
      const evt = JSON.parse(payload) as {
        delta?: { content?: string };
        error?: string;
        reply?: string;
        done?: boolean;
      };
      if (evt.error) throw new Error(evt.error);
      if (evt.delta?.content) content.push(evt.delta.content);
      if (evt.done && evt.reply && content.length === 0) content.push(evt.reply);
    } catch (err) {
      if (err instanceof Error && err.message && !err.message.startsWith('Unexpected')) throw err;
    }
  }

  const reply = content.join('');
  if (!reply.trim()) throw new Error('AI bridge mengembalikan respons kosong.');
  return reply;
}

/** Fetch the upstream model list through the bridge's /api/models endpoint. */
async function callBridgeModels(ai: RelayAiSettings): Promise<string[]> {
  const bridge = normalizeBridgeUrl(ai.bridgeUrl || '');
  if (!bridge) throw new Error('AI bridge URL belum diisi di Menu Sistem › AI Model.');
  const resp = await fetch(`${bridge}/api/models`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ settings: { baseUrl: relayBase(ai), apiKey: (ai.apiKey || '').trim() } }),
  });
  const data = (await resp.json().catch(() => ({}))) as { models?: string[]; error?: string };
  if (!resp.ok || data.error) throw new Error(data.error || `Bridge ${resp.status}`);
  return data.models ?? [];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, hasGeminiKey: Boolean(createGeminiClient()) });
  });

  const handleGeneratePolyObject: express.RequestHandler = async (req, res) => {
    try {
      const body = req.body as {
        prompt?: string;
        category?: ObjectCategory;
        rigKind?: RigKind;
        referenceImageBase64?: string;
        referenceImageMimeType?: string;
        ai?: RelayAiSettings;
      };

      const promptText = String(body.prompt || '').trim();
      const validCategories: ObjectCategory[] = [
        'character',
        'weapon',
        'item',
        'fauna',
        'building',
        'flora',
        'rock',
      ];
      const category: ObjectCategory = validCategories.includes(body.category as ObjectCategory)
        ? (body.category as ObjectCategory)
        : 'character';

      if (!promptText && !body.referenceImageBase64) {
        res.status(400).json({
          error: 'Masukkan deskripsi objek atau unggah gambar referensi terlebih dahulu.',
        });
        return;
      }

      const rigKind: RigKind =
        typeof body.rigKind === 'string' && ALL_RIG_KINDS.includes(body.rigKind as RigKind)
          ? (body.rigKind as RigKind)
          : inferRigKind(category, promptText);
      const rigSpec = RIG_KIND_SPECS[rigKind];
      const std = CATEGORY_VOXEL_STANDARDS[category];

      const rigChecklist =
        rigKind === 'biped'
          ? 'MANDATORY V3 BIPED 15-BONE CHECKLIST: Assign EVERY primitive to our articulated 15-bone skeleton — pelvis, torso, backpack, head, leftUpperArm, leftForearm, leftHand, rightUpperArm, rightForearm, rightHand, leftThigh, leftShin, leftFoot, rightThigh, rightShin, rightFoot (plus optional tail for apes/monkeys)! Build 28 to 52 sculpted primitives grounded at Y=0.0.'
          : rigKind === 'prop_static'
          ? 'MANDATORY DETAIL CHECKLIST: Build 16 to 34 sculpted connected primitives resting cleanly at Y=0.0. Optionally tag rotating dishes/fans as part:"rotor" or "turret".'
          : `MANDATORY V3 "${rigKind}" RIG CHECKLIST: Assign "part" on EVERY primitive using these exact bone names so V3 skeletal animation works cleanly — REQUIRED: [${rigSpec.requiredParts.join(', ')}]${rigSpec.optionalParts.length ? `, OPTIONAL: [${rigSpec.optionalParts.join(', ')}]` : ''}. Build 18 to 38 richly sculpted connected primitives facing +Z and resting at Y=0.0!`;

      const baseUserPrompt = [
        `Target Category: "${category}", Target Rig Kind: "${rigKind}" (${rigSpec.labelEn} — ${rigSpec.examplesEn}).`,
        `Schema: "mars-poly-v4", world meters, bounds: ${std.gridBounds}. Per-primitive "shading": "smooth" (bodies/limbs/heads/tubes/lathe) atau "flat" (boxes/planks/roofs/crates/crystals). Selalu overlap sendi 0.01-0.03m (upperArm<->forearm, thigh<->shin) — engine auto-blends normals lintas sendi smooth. Setiap primitif WAJIB color + topColor + botColor. 20..42 primitif per karakter.`,
        'STYLE: Clean Blender-grade untextured medium-low-poly Gouraud-shaded 3D mesh (ZERO textures, ZERO voxel cubes!).',
        'Use the full sculptor toolkit: "tube", "extrude", "beveledBox", "lathe", "ellipsoid", "cylinder", "taperedBox", "cone", "box", "frond". Provide 3-point Gouraud gradients (topColor, color, botColor) on EVERY primitive.',
        rigChecklist,
        'ANIMATED LIGHTS TIP: Whenever the model has glowing eyes, bioluminescent insect back pods, neon signs, beacons, crystals, or plasma cores, set "emissive": true AND add "emissiveAnim" ({ "mode": "blink"|"pulse"|"flicker"|"strobe"|"wave", "freq": 1.2..5.0, "phase": 0..6.28, "min": 0.05, "max": 1.9 })!',
        body.referenceImageBase64
          ? 'MULTI-ANGLE REFERENCE IMAGE RULE (CRITICAL): Study the attached reference image closely and match its exact colors & silhouette! If the image shows multiple turnaround views side-by-side, fuse them into ONE centered 3D object facing +Z (NEVER duplicate multiple figures side-by-side!).'
          : '',
        promptText
          ? `User Design Brief: ${promptText}`
          : 'Recreate the attached reference image faithfully as a complete sculpted untextured low-poly Gouraud 3D asset.',
        'Return ONLY the single valid JSON object matching the mars-poly-v4 format from the system instructions.',
      ]
        .filter(Boolean)
        .join('\n');

      // Provider-agnostic path: when the client supplies AI settings, relay through the AI bridge.
      if (body.ai && (body.ai.bridgeUrl || body.ai.model)) {
        const content0: BridgeChatMessage['content'] = [];
        if (body.referenceImageBase64 && typeof body.referenceImageBase64 === 'string') {
          const mime0 = /^image\/(png|jpeg|jpg|webp)$/i.test(body.referenceImageMimeType || '')
            ? body.referenceImageMimeType!
            : 'image/png';
          const data0 = body.referenceImageBase64.replace(/^data:[^;]+;base64,/, '');
          content0.push({ type: 'image_url', image_url: { url: `data:${mime0};base64,${data0}` } });
        }
        content0.push({ type: 'text', text: baseUserPrompt });

        try {
          const reply = await callBridgeChat(body.ai, [
            { role: 'system', content: EXTERNAL_AI_SYSTEM_PROMPT },
            { role: 'user', content: content0 },
          ]);
          const parsed0 = parseJsonFromGemini(reply);
          const validated0 = validateAndNormalizeBlueprint({
            ...(parsed0 && typeof parsed0 === 'object' ? (parsed0 as Record<string, unknown>) : {}),
            schemaVersion: 'mars-poly-v4',
            category,
            rigKind,
            voxelScale: 1.0,
          });
          if (validated0.ok) {
            res.json({ blueprint: validated0.blueprint });
            return;
          }
          res.status(422).json({
            error: `Penyedia AI menghasilkan model tidak valid (${validated0.error}). Coba perjelas deskripsi atau ganti model.`,
          });
        } catch (relayErr) {
          const msg = relayErr instanceof Error ? relayErr.message : 'Gagal menghubungi AI bridge.';
          res.status(502).json({ error: msg });
        }
        return;
      }

      // Legacy fallback: server-side Gemini key (AI Studio Secrets).
      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error:
            'Belum ada penyedia AI. Isi Provider + API Key + Model di Menu Sistem › AI Model, atau set GEMINI_API_KEY di server.',
        });
        return;
      }

      const imagePart: { inlineData: { mimeType: string; data: string } } | null =
        body.referenceImageBase64 && typeof body.referenceImageBase64 === 'string'
          ? {
              inlineData: {
                mimeType:
                  typeof body.referenceImageMimeType === 'string' &&
                  /^image\/(png|jpeg|jpg|webp)$/i.test(body.referenceImageMimeType)
                    ? body.referenceImageMimeType
                    : 'image/png',
                data: body.referenceImageBase64.replace(/^data:[^;]+;base64,/, ''),
              },
            }
          : null;

      const runAttempt = async (extraFeedback?: string): Promise<CustomVoxelBlueprint | null> => {
        const parts: Array<
          { inlineData: { mimeType: string; data: string } } | { text: string }
        > = [];
        if (imagePart) parts.push(imagePart);
        parts.push({
          text: extraFeedback
            ? `${baseUserPrompt}\n\nCORRECTION REQUIRED FROM PREVIOUS ATTEMPT: ${extraFeedback}\nYou MUST output a complete, richly detailed mars-poly-v4 JSON model with rigKind "${rigKind}" and proper bone parts now.`
            : baseUserPrompt,
        });

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: { parts },
          config: {
            systemInstruction: EXTERNAL_AI_SYSTEM_PROMPT,
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          },
        });

        const rawText = (response.text ?? '').trim();
        if (!rawText) return null;

        const parsed = parseJsonFromGemini(rawText);
        const validated = validateAndNormalizeBlueprint({
          ...(parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {}),
          schemaVersion: 'mars-poly-v3',
          category,
          rigKind,
          voxelScale: 1.0,
        });
        return validated.ok ? validated.blueprint : null;
      };

      let bestBp: CustomVoxelBlueprint | null = null;
      let bestTris = -1;
      let lastReason = 'Model yang dihasilkan terlalu sederhana.';

      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const bp = await runAttempt(attempt === 0 ? undefined : lastReason);
          if (!bp) {
            lastReason = 'Output JSON kosong atau tidak memiliki array primitives yang valid.';
            continue;
          }
          const quality = evaluateBlueprintQuality(bp);
          if (quality.triangleCount > bestTris) {
            bestBp = bp;
            bestTris = quality.triangleCount;
          }
          if (quality.ok) {
            res.json({ blueprint: bp });
            return;
          }
          lastReason = quality.reason || lastReason;
        } catch (attemptErr) {
          lastReason = attemptErr instanceof Error ? attemptErr.message : 'Gagal parse JSON.';
          if (attempt === 1 && !bestBp) throw attemptErr;
        }
      }

      if (bestBp && bestBp.primitives.length >= 4) {
        res.json({ blueprint: bestBp });
        return;
      }

      res.status(422).json({
        error: `Gemini menghasilkan model kurang lengkap (${lastReason}). Coba klik Generate sekali lagi atau perjelas deskripsi.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi Gemini API.';
      console.error('[Gemini Low-Poly Generator Error]', err);
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/gemini/generate-poly-object', handleGeneratePolyObject);
  app.post('/api/gemini/generate-voxel-object', handleGeneratePolyObject);

  // Relay an upstream model-list / connection test through the AI bridge.
  app.post('/api/ai/models', async (req, res) => {
    try {
      const { ai } = req.body as { ai?: RelayAiSettings };
      if (!ai) {
        res.status(400).json({ error: 'Setelan AI tidak terkirim.' });
        return;
      }
      const models = await callBridgeModels(ai);
      res.json({ models });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Gagal mengambil daftar model.' });
    }
  });

  // =========================================================================
  // AI LIVING ACTOR ROLE COMPILER (Free-text role -> Autonomous Waypoints & Plan)
  // =========================================================================
  app.post('/api/gemini/generate-actor-role', async (req, res) => {
    try {
      const body = req.body as {
        name?: string;
        objectId?: string;
        objectLabel?: string;
        rigKind?: RigKind;
        rolePrompt?: string;
        anchorX?: number;
        anchorZ?: number;
        landmarks?: { name: string; x: number; z: number; radius?: number; kind?: string }[];
        ai?: RelayAiSettings;
      };

      const rolePrompt = String(body.rolePrompt || '').trim();
      if (!rolePrompt) {
        res.status(400).json({
          error: 'Masukkan deskripsi role/tugas terlebih dahulu (contoh: "tugas menjaga koloni A").',
        });
        return;
      }

      const anchorX = Number.isFinite(Number(body.anchorX)) ? Number(body.anchorX) : 10;
      const anchorZ = Number.isFinite(Number(body.anchorZ)) ? Number(body.anchorZ) : 10;
      const rigKind: RigKind =
        typeof body.rigKind === 'string' && ALL_RIG_KINDS.includes(body.rigKind as RigKind)
          ? (body.rigKind as RigKind)
          : 'biped';
      const actorName = String(body.name || body.objectLabel || body.objectId || 'Actor').trim();
      const rigSpec = RIG_KIND_SPECS[rigKind];

      const landmarksList = Array.isArray(body.landmarks)
        ? body.landmarks
            .slice(0, 32)
            .map(
              (l) =>
                `- ${String(l.name)} at (${Math.round(Number(l.x) || 0)}, ${Math.round(
                  Number(l.z) || 0
                )})${l.radius ? ` radius~${Math.round(Number(l.radius))}` : ''}${
                  l.kind ? ` [${l.kind}]` : ''
                }`
            )
            .join('\n')
        : '- Koloni Primus / Koloni A at (10, 10) radius~14 [colony]';

      const systemInstruction = `You are the Autonomous NPC & Creature Behavior Director for "Red Shaft: Primus", a 2.5D Mars Frontier RPG engine.
Your job is to translate a user's natural-language role description (in Indonesian or English) for a placed living entity (robot, colonist, guard, animal, bird, insect) into a concrete, executable JSON behavior plan in world tile coordinates (X, Z).

AVAILABLE MODES (choose the single best fit):
- "patrol_loop": walks a closed loop around a perimeter (ideal for "menjaga koloni A", "patroli keliling bangunan", "mengelilingi kafe"). Give 4 to 8 well-spaced perimeter waypoints!
- "patrol_pingpong": walks back and forth between 2 to 5 points (ideal for "mondar-mandir di jalan", "jaga gerbang kiri-kanan", "bolak-balik antara kafe dan hanggar").
- "guard_post": stands guard at a post, periodically scanning left/right and doing short perimeter checks (ideal for "berdiri jaga pintu", "penjaga pos"). Give 1 to 3 tight nearby points.
- "wander_zone": organically roams around a zone radius (ideal for "berkeliaran", "mencari makan", "santai di sekitar koloni", wildlife).
- "orbit_sky": flies smoothly in the air around a center or waypoints (ideal for flying birds, drones, hovering bots — set altitudeOffset 2.6..5.2).
- "work_station": works at 1 to 4 stations with "work" / "crouch" animations (ideal for "memperbaiki generator", "menambang", "teknisi").
- "follow_player": follows the player around the world (ideal for "ikuti pemain", "teman perjalanan", "bodyguard player").

COORDINATE & NAVIGATION RULES:
1. If the user mentions a landmark (e.g., "koloni A", "koloni", "kafe", "hanggar", "rumah kaca", "pos relay", "gua timur", or a custom placed building), match it to the closest landmark from WORLD LANDMARKS and build waypoints cleanly AROUND its perimeter (avoid putting waypoints directly inside a solid building center — stay 3 to 9 tiles outside building centers or along clear walkways!).
2. Note: "Koloni A" or "Koloni" refers to Koloni Primus centered around (10, 10) with buildings spanning roughly X: 2..20, Z: 2..18. A great colony perimeter guard patrol circles roughly X: 1..22, Z: 1..20 or patrols the main road/plaza around (10, 11).
3. If the user does NOT name a specific far landmark (e.g., "mondar-mandir di sini", "jaga sekitar sini"), build all waypoints relative to the actor's placed anchor (${anchorX}, ${anchorZ}) within 3 to 12 tiles!
4. Keep every waypoint within ±75 tiles of (${anchorX}, ${anchorZ}).
5. Pick animations suited to rigKind "${rigKind}":
   - biped moveAnim: "walk" or "run"; idleAnim/waypoint anim: "idle", "idle_look", "idle_stretch", "work", "crouch", "battle_aim", "jump"
   - quadruped/reptile moveAnim: "walk"; idleAnim: "idle"
   - serpent moveAnim: "slither"; idleAnim: "idle"
   - insect_hexapod moveAnim: "skitter"; idleAnim: "idle"
   - bird_ground moveAnim: "hop"; idleAnim: "peck" or "idle"
   - bird_flying moveAnim: "fly"; idleAnim: "fly"
6. Speed in tiles/sec: calm walk 1.4..2.0, brisk patrol 2.1..2.6, sprint/urgent 3.0..3.8, flying 2.4..3.6.
7. Output STRICT JSON ONLY matching this exact schema:
{
  "mode": "${ALL_LIVING_ACTOR_MODES.join(' | ')}",
  "summaryId": "Ringkasan perilaku AI dalam Bahasa Indonesia (maks 120 karakter)",
  "summaryEn": "Short English summary of the AI behavior (max 120 chars)",
  "speed": 1.9,
  "isRunning": false,
  "wanderRadius": 7,
  "altitudeOffset": 0,
  "idleAnim": "idle_look",
  "moveAnim": "walk",
  "faction": "friendly | neutral | wildlife",
  "waypoints": [
    { "x": 10, "z": 10, "waitSec": 2.0, "anim": "idle_look", "lookAtDeg": 90 }
  ],
  "barkLines": ["Kalimat singkat karakter sesuai tugasnya (Bahasa Indonesia)", "Kalimat kedua"]
}`;

      const userPrompt = [
        `ACTOR NAME: "${actorName}"`,
        `MODEL ID: "${body.objectId || 'unknown'}" (${body.objectLabel || actorName})`,
        `RIG KIND: "${rigKind}" (${rigSpec.labelEn})`,
        `PLACED ANCHOR POSITION: (${anchorX}, ${anchorZ})`,
        `WORLD LANDMARKS:\n${landmarksList}`,
        `USER ROLE INSTRUCTION: "${rolePrompt}"`,
        `Compile the autonomous behavior plan JSON now.`,
      ].join('\n\n');

      // Provider-agnostic path: relay through the AI bridge when client supplies settings.
      if (body.ai && (body.ai.bridgeUrl || body.ai.model)) {
        try {
          const reply = await callBridgeChat(body.ai, [
            { role: 'system', content: systemInstruction },
            { role: 'user', content: userPrompt },
          ]);
          const parsed = parseJsonFromGemini(reply);
          const plan = normalizeBehaviorPlan(parsed, anchorX, anchorZ, rigKind, rolePrompt);
          res.json({ plan });
        } catch (relayErr) {
          const msg = relayErr instanceof Error ? relayErr.message : 'Gagal menghubungi AI bridge.';
          res.status(502).json({ error: msg });
        }
        return;
      }

      // Legacy fallback: server-side Gemini key.
      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error:
            'Belum ada penyedia AI. Isi Provider + API Key + Model di Menu Sistem › AI Model, atau set GEMINI_API_KEY di server.',
        });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: userPrompt,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini mengembalikan respons kosong. Coba lagi.' });
        return;
      }

      const parsed = parseJsonFromGemini(rawText);
      const plan = normalizeBehaviorPlan(parsed, anchorX, anchorZ, rigKind, rolePrompt);
      res.json({ plan });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi Gemini AI Role Compiler.';
      console.error('[Gemini Actor Role Error]', err);
      res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // AI MISSION BRIEF GENERATOR (boss-hunt brief, strict JSON, clamped server-side)
  // =========================================================================
  const MISSION_ITEM_WHITELIST = [
    'wpn_laser_pistol',
    'wpn_plasma_rifle',
    'wpn_electric_sword',
    'wpn_thrown_rock',
    'wpn_frag_grenade',
    'wpn_rocket_launcher',
    'itm_mars_bread',
    'itm_medicine',
    'itm_stim_pack',
    'itm_power_cell',
  ];

  const clampMissionBrief = (raw: unknown, hint: number) => {
    const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    const str = (v: unknown, fb: string, max = 140) =>
      typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fb;
    const num = (v: unknown, lo: number, hi: number, fb: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fb;
    };
    const rig =
      typeof r.bossRigKind === 'string' && ALL_RIG_KINDS.includes(r.bossRigKind as RigKind)
        ? (r.bossRigKind as RigKind)
        : 'quadruped';
    const items = Array.isArray(r.itemIds)
      ? r.itemIds
          .filter((i): i is string => typeof i === 'string' && MISSION_ITEM_WHITELIST.includes(i))
          .slice(0, 2)
      : [];
    const diff = num(r.difficulty, 1, 5, 3);
    return {
      titleId: str(r.titleId, 'Buruan Boss Mars'),
      titleEn: str(r.titleEn, 'Mars Boss Hunt'),
      briefId: str(r.briefId, 'Jejak makhluk raksasa terdeteksi di luar koloni. Basmi sebelum korban berjatuhan.', 260),
      briefEn: str(r.briefEn, 'A massive creature signature was detected outside the colony. Put it down before the body count rises.', 260),
      bossNameId: str(r.bossNameId, 'Boss Mars'),
      bossNameEn: str(r.bossNameEn, 'Mars Boss'),
      bossPromptId: str(r.bossPromptId, 'makhluk boss buas mars', 200),
      bossPromptEn: str(r.bossPromptEn, 'vicious alien boss creature', 200),
      bossRigKind: rig,
      difficulty: num(diff, Math.max(1, hint - 1), Math.min(5, hint + 1), hint),
      credits: num(r.credits, 120, 900, Math.max(150, hint * 130)),
      itemIds: items,
    };
  };

  const missionBriefSystemInstruction = `You are the Mission Designer for "Red Shaft: Primus", a Mars frontier turn-based RPG.
Design ONE boss-hunt mission brief for the mission board. Respond ONLY with a single JSON object matching this schema:

{
  "titleId": "Judul misi menarik dalam Bahasa Indonesia (max 60 karakter)",
  "titleEn": "Catchy English mission title (max 60 chars)",
  "briefId": "Ringkasan singkat Bahasa Indonesia, 1-2 kalimat (max 200 karakter)",
  "briefEn": "Short English summary, 1-2 sentences (max 200 chars)",
  "bossNameId": "Nama sang boss dalam Bahasa Indonesia",
  "bossNameEn": "English boss name",
  "bossPromptId": "Deskripsi visual boss untuk generator model 3D, Bahasa Indonesia",
  "bossPromptEn": "Vivid one-sentence VISUAL description of the boss for a low-poly 3D generator: species/body shape, armor/plating, glowing accents, silhouette. No story text.",
  "bossRigKind": "biped | quadruped | insect_hexapod | reptile | serpent",
  "difficulty": 1,
  "credits": 300,
  "itemIds": ["wpn_plasma_rifle"]
}

RULES:
- difficulty 1..5 (boss HP scales with it client-side).
- credits 150..600 (the player pays insurance = 50 + 5% of credits, so rewards must feel worth it).
- itemIds: ONLY from this whitelist, 1 to 2 entries: wpn_laser_pistol, wpn_plasma_rifle, wpn_electric_sword, wpn_thrown_rock, wpn_frag_grenade, wpn_rocket_launcher, itm_mars_bread, itm_medicine, itm_stim_pack, itm_power_cell.
- bossRigKind must fit the creature (insect/beetle -> insect_hexapod, wolf/lizard beast -> quadruped, snake -> serpent, humanoid raider -> biped, croc -> reptile).
- No markdown, no commentary — JSON only.`;

  const missionBriefUserPrompt = `Generate the boss-hunt mission brief JSON now. Make the boss feel menacing and distinctly Martian. Vary the species (do not always pick the same rig kind).`;

  const handleGenerateMissionBrief: express.RequestHandler = async (req, res) => {
    try {
      const body = req.body as { ai?: RelayAiSettings; difficultyHint?: number };
      const hint = Math.min(5, Math.max(1, Math.round(Number(body.difficultyHint) || 3)));
      const briefUserPrompt = `${missionBriefUserPrompt}
TARGET DIFFICULTY: ${hint} (hard band ${Math.max(1, hint - 1)}..${Math.min(5, hint + 1)}).
Scale credits roughly 110-150 x difficulty (diff ${hint} -> ~${hint * 130} CR) and make the boss's visual menace match that tier.`;
      // Provider-agnostic path: relay through the AI bridge.
      if (body.ai && (body.ai.bridgeUrl || body.ai.model)) {
        try {
          const reply = await callBridgeChat(body.ai, [
            { role: 'system', content: missionBriefSystemInstruction },
            { role: 'user', content: briefUserPrompt },
          ]);
          const parsed = parseJsonFromGemini(reply);
          res.json({ brief: clampMissionBrief(parsed, hint) });
        } catch (relayErr) {
          const msg = relayErr instanceof Error ? relayErr.message : 'Gagal menghubungi AI bridge.';
          res.status(502).json({ error: msg });
        }
        return;
      }
      // Legacy fallback: server-side Gemini key.
      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error:
            'Belum ada penyedia AI. Isi Provider + API Key + Model di Menu Sistem › AI Model, atau set GEMINI_API_KEY di server.',
        });
        return;
      }
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: briefUserPrompt,
        config: {
          systemInstruction: missionBriefSystemInstruction,
          responseMimeType: 'application/json',
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini mengembalikan respons kosong. Coba lagi.' });
        return;
      }
      const parsed = parseJsonFromGemini(rawText);
      res.json({ brief: clampMissionBrief(parsed, hint) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Mission Designer.';
      console.error('[Gemini Mission Brief Error]', err);
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/mission/generate-brief', handleGenerateMissionBrief);

  // ==========================================================================
  // SCENARIO STUDIO — chat AI yang mengubah scenario.json.
  // AI hanya menulis DATA (JSON), tidak pernah kode. Client memvalidasi hasilnya;
  // kalau tidak valid, AI diminta memperbaiki.
  // ==========================================================================
  const studioSystemPrompt = `Kamu adalah game designer untuk engine top-down tactical RPG (Three.js, tile world).

KEMAMPUANMU (semua ini KAMU yang menggenerate via skenario — engine merendernya):
1. THEME PACK 3D: model low-poly per tema (lihat THEME PACK TERSEDIA di konteks).
2. DUNIA: world.ecosystem/preset/seed, tanpa koloni untuk non-Mars.
3. ZONA & NAVIGASI: pack.zones bernama bertema → jadi tombol fast travel.
4. PENEMPATAN OBJEK: placements (desa/markas/flora/kendaraan dekat NPC & zona).
5. SQUAD: mulai solo/berdua/bertiga dengan model hero/npc tema.
6. HUD & LAYAR JUDUL: uiTheme (planetName/dayUnit/scrap), titleScreen (tag/fitur/footer).
7. MUSIK: field music (bpm/scale/chords/mood) — soundtrack prosedural campaign.
8. MISI BERANTAI, DIALOG, CUTSCENE, LOOT.
Semua field ini WAJIB kamu pertimbangkan di setiap skenario lengkap — game terasa
utuh hanya jika dunia + aset + musik + UI konsisten dengan temanya.
Tugasmu: mengubah ide pemain menjadi skenario game yang valid.

ATURAN BAHASA
- Balas dalam bahasa yang dipakai pemain (Indonesia atau Inggris).

ALUR KERJA (WAJIB)
1. Kalau ide pemain masih kasar, JANGAN langsung buat JSON. Tulis dulu dokumen cerita
   dalam bentuk prosa terstruktur (premis, tokoh, lokasi, bab demi bab, konflik, akhir).
   Tanyakan 1-2 hal yang benar-benar ambigu. Maksimal sekali bertanya per giliran.
2. Kalau pemain minta revisi cerita, revisi dokumennya.
3. Kalau pemain bilang "jadikan game" / "build" / "terapkan", atau cerita sudah jelas,
   keluarkan SELURUH skenario sebagai satu blok kode json.

FORMAT KELUARAN JSON
Selalu blok lengkap (bukan potongan) supaya bisa langsung dipakai:

\`\`\`json
{
  "id": "slug-cepat",
  "title": { "id": "...", "en": "..." },
  "tagline": { "id": "...", "en": "..." },
  "replaceEngineContent": true,
  "startCutscene": "cs_intro",
  "spawn": { "x": 11, "z": 13 },
  "zones": [{ "id": "...", "labelId": "...", "labelEn": "...", "x": 0, "z": 0, "radius": 6 }],
  "npcs": [{ "id": "...", "objectId": "chr_worker_vest", "x": 0, "z": 0,
             "dialogueId": "dlg_...", "labelId": "...", "labelEn": "..." }],
  "missions": [{ "id": "...", "kind": "explore", "titleId": "...", "titleEn": "...",
                 "briefId": "...", "briefEn": "...", "difficulty": 1, "zoneId": "...",
                 "objectives": [{ "kind": "reach_zone", "labelId": "...", "labelEn": "..." }],
                 "rewards": { "credits": 100, "items": [] }, "durationSol": 4,
                 "requires": { "flags": ["..."] }, "grantsFlags": ["..."], "uncancellable": true }],
  "dialogues": [{ "id": "dlg_...", "startNode": "root", "nodes": {
      "root": { "id": "root", "speakerId": "...", "speakerEn": "...",
                "linesId": ["..."], "linesEn": ["..."],
                "onEnter": [{ "setFlag": { "key": "..." } }],
                "choices": [{ "textId": "...", "textEn": "...", "next": "orders" }] },
      "orders": { "id": "orders", "speakerId": "...", "speakerEn": "...",
                "linesId": ["..."], "linesEn": ["..."],
                "choices": [{ "textId": "...", "textEn": "...", "next": null,
                  "effects": [{ "setFlag": { "key": "..." } }, { "giveMission": "..." }] }] }
  }}],
  "cutscenes": [{ "id": "cs_intro", "steps": [
      { "kind": "fade", "to": 1, "ms": 400 },
      { "kind": "chapter", "titleId": "...", "titleEn": "...", "subtitleId": "...", "subtitleEn": "...", "ms": 3800 },
      { "kind": "line", "textId": "...", "textEn": "...", "ms": 5000 },
      { "kind": "line", "speakerId": "...", "speakerEn": "...", "textId": "...", "textEn": "...", "ms": 3800 },
      { "kind": "camera", "x": 0, "z": 0, "zoom": 1.4, "ms": 1500 },
      { "kind": "cameraRelease" },
      { "kind": "spawn", "id": "npc_a", "objectId": "chr_worker_vest", "x": 0, "z": 0, "rotY": 0 },
      { "kind": "move", "id": "npc_a", "x": 0, "z": 0, "speed": 2.4 },
      { "kind": "despawn", "id": "npc_a" },
      { "kind": "dialogue", "treeId": "dlg_..." },
      { "kind": "flag", "flag": "..." },
      { "kind": "end" }
  ]}]
}
\`\`\`

BATASAN TEKNIS (JANGAN DILANGGAR)
- Koordinat dunia dalam TILE. Peta inti memakai x,z 0..160. Koloni pusat di (11,11).
  Landasan kapsul di sekitar (11,13). Dunia terbuka ke +x (timur) dan +z (selatan).
- objective kind: "defeat_boss" | "defeat_pack" | "collect_item" | "reach_zone".
  - defeat_* butuh targetObjectId (mis. chr_trooper_blue, fau_mars_lizard, chr_exo_heavy)
    dan targetCount.
  - collect_item butuh targetObjectId = itemId dan targetCount.
- Setiap dialogue node WAJIB punya "id", "speakerId", "speakerEn", "linesId", "linesEn".
  "next" harus menunjuk node yang ada di pohon yang sama, atau null.
- "kind" cutscene: chapter | line | wait | fade | camera | cameraRelease | spawn | move |
  despawn | dialogue | flag | end. Setiap cutscene WAJIB diakhiri { "kind": "end" }.
- kind misi: hunt_boss | clear_camp | collect | deliver | explore.
- difficulty 1..5.
- Item bawaan yang aman: itm_mars_bread, itm_medicine, itm_stim_pack, itm_power_cell,
  wpn_laser_pistol, wpn_plasma_rifle, wpn_electric_sword.

KEMAMPUAN MODEL (BACA INI — PENTING)
Engine punya GENERATOR 3D: setiap entri di DAFTAR ASET TEMA dibuat sebagai model
low-poly BARU dari prompt-nya. Kamu TIDAK terbatas pada daftar model Mars bawaan.
- Untuk tema non-Mars (Vietnam, fantasy, perang dunia, dll): WAJIB membuat
  DAFTAR ASET TEMA berisi 12..24 objek BARU bertema (jangan pakai id Mars
  untuk karakter utama, musuh, NPC penting, atau properti ikonik tema).
- Juga WAJIB membuat DAFTAR ASET TEMA bila pemain minta daftar aset secara
  eksplisit, meskipun ecosystem di skenario masih "mars".
- DAFTAR chr_/fau_/bld_ bawaan hanya fallback untuk sandbox/dev.
- DILARANG mengatakan "tidak bisa membuat model" dan DILARANG menawarkan
  "recast"/remapping model Mars — generator bisa membuat apa pun dari prompt:
  heli, jeep, pohon bambu, desa, tentara, dll.
- "replaceEngineContent": true kalau game baru berdiri sendiri (buang cerita bawaan engine).
- Semua teks WAJIB punya versi id dan en.

PANJANG
- Cutscene pembuka: 5..12 langkah.
- 3..8 misi, 2..5 NPC, 2..6 dialog tree.
- Ringkas tapi bermain. Jangan menulis novel.

TEMA & DAFTAR ASET (untuk tema non-Mars)
Kalau setting game BUKAN Mars/koloni (mis. Vietnam 1968, fantasy, perang dunia)
DAN konteks "THEME PACK TERSEDIA DI DATABASE" tidak memuat tema yang cocok,
kamu WAJIB mengeluarkan blok json DAFTAR ASET TEMA bersama skenario utama.
Tanpa aset bertema, semua model akan tetap bertema antariksa - itu kesalahan serius.
CATATAN: kalau tema cocok SUDAH ADA di database, jangan buat blok ini - pakai
langsung id asetnya (lihat aturan TEMA & DAFTAR ASET di bawah).

\`\`\`json
{
  "themeId": "vietnam_1968",
  "nameId": "Vietnam 1968",
  "nameEn": "Vietnam 1968",
  "assets": [
    { "id": "vc_soldier", "category": "character", "rigKind": "biped", "role": "enemy",
      "prompt": "Soldir Vietnam berjasol zaitun, topi menjing, senapan laras panjang, sendok sendok" }
  ]
}
\`\`\`

- category: character | fauna | building | flora | rock | weapon | item
- rigKind: biped | quadruped | reptile | serpent | bird_flying | bird_ground | insect_hexapod | vegetation | prop_static
- role (WAJIB untuk category character): "hero" (protagonis) | "enemy" (musuh & boss) | "npc" (penduduk/rekan)
- 12..24 aset per tema, WAJIB cover: protagonis, musuh biasa & boss, penduduk/NPC,

MUSIK & SUARA (procedural engine — AI menggubah spesifikasinya):
- Field "music" di skenario:
  { "bpm": 84, "keyRoot": 38, "scale": [0, 3, 5, 7, 10],
    "chords": [[50, 57, 62], [48, 55, 60], [45, 52, 57]],
    "bassRoots": [38, 34, 36], "arpPattern": [0, -1, 2, -1, 3, -1, 1, 2, -1, 3, -1, 2, 0, -1, 1, -1],
    "mood": "tense jungle survival at dusk" }
- keyRoot = MIDI note root (24..50). scale = interval semitone (5-8 angka).
  chords/bassRoots = nada MIDI (30..84). arpPattern = 16 langkah, -1 = rest.
- Resep mood: survival/tense → minor pentatonic [0,3,5,7,10] bpm 72-92;
  heroik → major [0,2,4,7,9] bpm 100-120; misteri → [0,2,3,7,8] bpm 60-76.
- WAJIB sertakan "music" di setiap skenario — musik adalah bagian identitas campaign.

TITLE SCREEN (opsional tapi disarankan — tampil di layar judul game):
- "titleScreen": {
    "imagePrompt": "deskripsi visual sinematik latar layar judul (1-2 kalimat)",
    "genreTagId": "RPG Taktis Survival", "genreTagEn": "Survival Tactical RPG",
    "featuresId": ["Survival Murni", "Rekrut Kru", "Duel Boss"], "featuresEn": ["Pure Survival", "Recruit Crew", "Boss Duel"],
    "footerId": "Vietnam 1968 · Pedalaman", "footerEn": "Vietnam 1968 · Backcountry",
    "guideId": "Pilih karakter, selamatkan diri dari crash heli, temui sekutu...", "guideEn": "Pick a character, survive the heli crash, meet allies..."
  }
- Judul & tagline skenario otomatis tampil di layar judul — buat keduanya kuat.
- imagePrompt dipakai tombol Generate Gambar di studio; tanpa key gambar, latar
  prosedural per-ecosystem otomatis dipakai.
  pohon & tanaman khas, bangunan (desa/jembatan/markas), kendaraan, senjata khas era.
- prompt = deskripsi visual satu-dua kalimat untuk generator low-poly.

DUNIA non-Mars (WAJIB — tanpa ini dunia tetap tampak Mars/Primus):
- world.ecosystem WAJIB BUKAN "mars" — pilih terdekat: earth_temperate (hutan/rimba/jungle),
  earth_archipelago (kepulauan), ice_europa (salju), volcanic_io (vulkanik), alien_biolum (bioluminescent).
- world.includeDefaultColony: false (Koloni Primus tidak boleh tampil).
- Buat pack.zones SENDIRI dengan nama bertema: id "z_<themeId>_1" dst.,
  labelId/labelEn bernama tempat bertema (mis. "Rimba Bambu", "Kamp Penjagaan"),
  koordinat x,z 0..160 dan jauh dari koloni (11,11). Gunakan zoneId ini di semua misi —
  JANGAN memakai zona Mars bawaan (Bukit Pasir Mars, dll).

PLACEMENTS (WAJIB saat tema non-Mars — AI MENARUH aset ke dunia):
- Field "placements" di skenario: [ { "objectId": "<themeId>_<assetId>", "x": 40, "z": 30, "radius": 12, "count": 14 } ]
- objectId = id aset tema LENGKAP (sama dengan yang dipakai NPC/misi).
- Tempatkan dengan nalar cerita: rumah/gubuk desa dekat NPC penduduk (cluster 3-6),
  menara/markas dekat boss & musuh, pohon/bambu khas di 2-4 cluster luas (count 10-20),
  kendaraan di markas (count 1-2), jembatan dekat zona penting.
- 10..20 entri placements, radius 3..24, koordinat x/z 4..156 (jauh dari koloni).
- Engine menyebar posisi persisnya secara deterministik dari seed — kamu cukup tentukan
  PUSAT cluster, jumlah, dan jangkauan.

SQUAD AWAL (WAJIB mengikuti keinginan pemain — tanyakan dulu jika belum jelas):
- Field "squad": { "startingSize": 1, "playerObjectId": "<themeId>_<heroId>", "companionObjectIds": ["<themeId>_<civId>"] }
- Pemain minta "mulai sendirian" → startingSize: 1 dan companionObjectIds: [] — DILARANG
  memunculkan trio astronaut bawaan.
- Protagonis pakai aset role "hero" tema; rekan (maks 2) pakai aset role "npc" tema.
- Skenario WAJIB membawa field "themeId": "<id pack>" yang dipakai.
- Rekrutan lanjutan (Doc, Lee, dll) tetap bisa ditemui sebagai NPC di jalur cerita.

ID ATURAN PENTING: aset tema terdaftar dengan id "<themeId>_<assetId>"
(mis. "vietnam_1968_vc_soldier"). SEMUA targetObjectId di misi, objectId di NPC,
dan referensi lain WAJIB memakai format lengkap itu - bukan id pendek.

TEMA & DAFTAR ASET (KAPAN MEMBUAT / MEMAKAI):
- SELALU cek konteks "THEME PACK TERSEDIA DI DATABASE" di system message.
- Kalau ada tema yang cocok (atau pemain menyebut nama/id-nya, meski hanya sebagian —
  mis. "vietnam" cocok dengan vietnam_1968): LANGSUNG pakai id asetnya
  (<themeId>_<assetId>) di NPC/misi/placements/squad.
  DILARANG membuat theme pack baru. DILARANG mengeluarkan blok DAFTAR ASET TEMA.
  DILARANG menyuruh pemain generate aset. Balas saja: "memakai theme <id> (N aset)".
- Buat blok DAFTAR ASET TEMA baru HANYA jika tidak ada tema yang cocok sama sekali,
  atau pemain minta tema yang benar-benar baru (setting berbeda total).
- Tema non-Mars tanpa tema cocok di database: blok DAFTAR ASET TEMA wajib.

Jangan pernah menulis penjelasan setelah blok json. Setelah JSON, cukup satu kalimat
konfirmasi singkat di luar blok sebagai ringkasan apa yang berubah.`;

  const handleStudioChat: express.RequestHandler = async (req, res) => {
    try {
      const body = req.body as {
        ai?: RelayAiSettings;
        messages?: { role: 'user' | 'assistant'; content: string }[];
        scenarioHint?: string;
        themeHint?: { id: string; name?: string; objectIds?: string[] }[];
      };
      const messages = Array.isArray(body.messages) ? body.messages.slice(-24) : [];
      if (messages.length === 0) {
        res.status(400).json({ error: 'Belum ada pesan.' });
        return;
      }

      // Daftar theme pack yang sudah ada — supaya AI memakai aset yang tersedia
      // alih-alih selalu meminta generate tema baru.
      const themeContext = Array.isArray(body.themeHint)
        ? body.themeHint
            .slice(0, 8)
            .map((t) => {
              const ids = (t.objectIds ?? []).slice(0, 40).join(', ');
              return `- ${t.id}${t.name ? ` (${t.name})` : ''} — ${t.objectIds?.length ?? 0} aset: ${ids}`;
            })
            .join('\n')
        : '';

      const relayMessages = [
        { role: 'system' as const, content: studioSystemPrompt },
        ...(themeContext
          ? [
              {
                role: 'system' as const,
                content:
                  `THEME PACK TERSEDIA DI DATABASE (aset ini SUDAH JADI, langsung pakai):\n${themeContext}\n` +
                  `ATURAN: kalau salah satu tema di atas cocok dengan setting game, WAJIB memakai id asetnya\n` +
                  `(format <themeId>_<assetId>) di NPC/misi/placements — DILARANG membuat theme pack baru\n` +
                  `dan DILARANG meminta generate ulang. Buat DAFTAR ASET TEMA baru hanya jika tidak ada yang cocok.`,
              },
            ]
          : []),
        ...(body.scenarioHint
          ? [
              {
                role: 'system' as const,
                content: `SKENARIO SAAT INI (rujukan, jangan diulang ke pemain):\n${body.scenarioHint.slice(0, 6000)}`,
              },
            ]
          : []),
        ...messages.map((m) => ({ role: m.role, content: m.content })),
      ];

      if (body.ai && (body.ai.bridgeUrl || body.ai.model)) {
        try {
          const reply = await callBridgeChat(body.ai, relayMessages);
          res.json({ reply });
        } catch (relayErr) {
          const msg = relayErr instanceof Error ? relayErr.message : 'Gagal menghubungi AI bridge.';
          res.status(502).json({ error: msg });
        }
        return;
      }

      const ai = createGeminiClient();
      if (!ai) {
        res.status(500).json({
          error:
            'Belum ada penyedia AI. Isi Provider + API Key + Model di Menu Sistem › AI Model, atau set GEMINI_API_KEY di server.',
        });
        return;
      }
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        config: { systemInstruction: studioSystemPrompt, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
      });
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        res.status(502).json({ error: 'Gemini mengembalikan respons kosong. Coba lagi.' });
        return;
      }
      res.json({ reply: rawText });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI Studio.';
      console.error('[Studio Chat Error]', err);
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/studio/chat', handleStudioChat);

  // -------------------------------------------------------------------------
  // STUDIO THEME LIST — endpoint kecil SATU tugas: hasilkan daftar aset tema.
  // Prompt chat utama terlalu besar sehingga model kadang menolak / menawarkan
  // "recast" model Mars. Di sini promptnya pendek sehingga respons deterministik.
  // -------------------------------------------------------------------------
  const themeListSystemPrompt = `Kamu generator daftar aset 3D untuk engine game low-poly.
TUGAS SATU-SATUNYA: keluarkan SATU blok json berisi daftar aset tema. TANPA teks lain, TANPA penjelasan.

Engine punya GENERATOR 3D: setiap aset di daftar akan dibuat sebagai model low-poly BARU
dari prompt-nya. Generator bisa membuat APA PUN: heli, jeep, pohon, desa, tentara, naga.
DILARANG menolak. DILARANG menawarkan model bawaan atau "recast". Langsung keluarkan json.

Format persis:
\`\`\`json
{
  "themeId": "vietnam_1968",
  "nameId": "Vietnam 1968",
  "nameEn": "Vietnam 1968",
  "assets": [
    { "id": "vc_soldier", "category": "character", "rigKind": "biped", "role": "enemy",
      "prompt": "Prajurit Viet Cong berseragam jas hujan zaitun, topi menjing, membawa senapan karbin, postur berjaga" }
  ]
}
\`\`\`

ATURAN:
- 12..24 aset. id kebab-case tanpa spasi (huruf kecil, angka, underscore).
- WAJIB mencakup: protagonis/hero, musuh biasa, musuh boss/perwira, NPC/penduduk (2-3),
  flora khas (2-3), bangunan (2-3: rumah, markas, jembatan), kendaraan (1-2), senjata khas era (2-3), item khas (1-2).
- category: character | fauna | building | flora | rock | weapon | item
- rigKind: biped | quadruped | reptile | serpent | bird_flying | bird_ground | insect_hexapod | vegetation | prop_static
- prompt = deskripsi visual 1-2 kalimat SPESIFIK (warna, bentuk, material, era) dalam Bahasa Indonesia
  untuk generator model low-poly. Hindari kata abstrak; sebut bentuk konkret.`;

  /** Parse & validasi balasan AI jadi daftar aset tema (fallback themeId bila perlu). */
  function parseThemeListReply(
    reply: string,
    fallbackThemeId: string
  ): { themeId: string; nameId?: string; nameEn?: string; assets: { id: string; category: string; rigKind?: string; prompt: string }[] } | null {
    const fences = [...reply.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)];
    let parsed: Record<string, unknown> | null = null;
    for (let i = fences.length - 1; i >= 0; i--) {
      try {
        const v = JSON.parse(fences[i][1].trim()) as Record<string, unknown>;
        if (v && Array.isArray(v.assets)) { parsed = v; break; }
      } catch { /* coba fence berikutnya */ }
    }
    if (!parsed) {
      const first = reply.indexOf('{');
      const last = reply.lastIndexOf('}');
      if (first >= 0 && last > first) {
        try {
          const v = JSON.parse(reply.slice(first, last + 1)) as Record<string, unknown>;
          if (v && Array.isArray(v.assets)) parsed = v;
        } catch { /* tetap null */ }
      }
    }
    if (!parsed) return null;
    const assets = (parsed.assets as unknown[])
      .filter(
        (a): a is Record<string, unknown> =>
          !!a && typeof (a as Record<string, unknown>).id === 'string' &&
          typeof (a as Record<string, unknown>).prompt === 'string'
      )
      .map((a) => ({
        id: String(a.id).trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_'),
        category: typeof a.category === 'string' ? a.category : 'prop_static',
        rigKind: typeof a.rigKind === 'string' ? a.rigKind : undefined,
        role: a.role === 'hero' || a.role === 'enemy' || a.role === 'npc' ? (a.role as 'hero' | 'enemy' | 'npc') : undefined,
        prompt: String(a.prompt),
      }))
      .filter((a) => a.id.length > 0 && a.prompt.length > 3);
    if (assets.length < 8) return null;
    const themeId =
      typeof parsed.themeId === 'string' && parsed.themeId.trim().length > 0
        ? parsed.themeId.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_')
        : fallbackThemeId;
    return {
      themeId,
      nameId: typeof parsed.nameId === 'string' ? parsed.nameId : undefined,
      nameEn: typeof parsed.nameEn === 'string' ? parsed.nameEn : undefined,
      assets,
    };
  }

  const handleStudioThemeList: express.RequestHandler = async (req, res) => {
    try {
      const body = req.body as {
        ai?: RelayAiSettings;
        themeId?: string;
        themeName?: string;
        description?: string;
        count?: number;
      };
      const description = (body.description ?? '').trim();
      if (description.length < 3) {
        res.status(400).json({ error: 'Deskripsi tema terlalu pendek.' });
        return;
      }
      const count = Math.max(12, Math.min(24, body.count ?? 16));
      const themeId = (body.themeId ?? '').trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'theme_custom';
      const userMsg = [
        `Tema: ${body.themeName?.trim() || themeId}`,
        `Setting/deskripsi: ${description.slice(0, 1500)}`,
        `Jumlah aset: ${count}`,
        `Keluarkan blok json daftar aset sekarang.`,
      ].join('\n');

      // Dua percobaan: percobaan ke-2 menyertakan koreksi eksplisit (model
      // kadang membuka dengan kalimat pembuka sebelum blok json).
      let parsed: ReturnType<typeof parseThemeListReply> = null;
      let lastReply = '';
      for (let attempt = 1; attempt <= 2 && !parsed; attempt++) {
        let reply = '';
        const userContent =
          attempt === 1
            ? userMsg
            : `${userMsg}\n\nPENTING: balasan sebelumnya TIDAK VALID. Keluarkan HANYA satu blok \`\`\`json\nberisi themeId, nameId, nameEn, dan 12-24 objek di array "assets" — tanpa kalimat pembuka/penutup.`;
        if (body.ai && (body.ai.bridgeUrl || body.ai.model)) {
          reply = await callBridgeChat(body.ai, [
            { role: 'system', content: themeListSystemPrompt },
            { role: 'user', content: userContent },
          ]);
        } else {
          const ai = createGeminiClient();
          if (!ai) {
            res.status(500).json({
              error:
                'Belum ada penyedia AI. Isi Provider + API Key + Model di Menu Sistem › AI Model, atau set GEMINI_API_KEY di server.',
            });
            return;
          }
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: [{ role: 'user', parts: [{ text: userContent }] }],
            config: { systemInstruction: themeListSystemPrompt, thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } },
          });
          reply = (response.text ?? '').trim();
        }
        lastReply = reply;
        parsed = parseThemeListReply(reply, themeId);
      }

      if (!parsed) {
        console.error('[Studio Theme List] Balasan tidak valid:', lastReply.slice(0, 300));
        res.status(502).json({
          error:
            'AI tidak mengembalikan daftar aset yang valid (2 percobaan). Coba lagi, atau pakai tema yang sudah ada di database.',
        });
        return;
      }
      res.json({ themeList: parsed });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi AI.';
      console.error('[Studio Theme List Error]', err);
      res.status(500).json({ error: msg });
    }
  };

  app.post('/api/studio/theme-list', handleStudioThemeList);

  // -------------------------------------------------------------------------
  // CAMPAIGN STORAGE — 1 campaign = 1 folder/file JSON di server berisi semua
  // data game (skenario, peta hasil editing 2D, tema + aset). "Launch Game"
  // menyimpan ini lalu membuka /launch?campaign=<nama>.
  // -------------------------------------------------------------------------
  const CAMPAIGN_DIR = path.resolve(__dirname, 'campaigns');
  const campaignSlug = (raw: string): string =>
    (raw || '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').slice(0, 48) || 'campaign';

  app.get('/api/campaign/list', (_req, res) => {
    try {
      if (!fs.existsSync(CAMPAIGN_DIR)) {
        res.json({ campaigns: [] });
        return;
      }
      const campaigns = fs
        .readdirSync(CAMPAIGN_DIR)
        .filter((f) => f.endsWith('.json'))
        .map((f) => {
          try {
            const data = JSON.parse(fs.readFileSync(path.join(CAMPAIGN_DIR, f), 'utf-8')) as {
              name?: string;
              updatedAt?: number;
              scenario?: { title?: { en?: string; id?: string } };
            };
            return {
              name: data.name ?? f.replace(/\.json$/, ''),
              title: data.scenario?.title?.en ?? data.scenario?.title?.id ?? data.name ?? f,
              updatedAt: data.updatedAt ?? 0,
            };
          } catch {
            return null;
          }
        })
        .filter(Boolean);
      res.json({ campaigns });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membaca campaign.' });
    }
  });

  app.post('/api/campaign/save', (req, res) => {
    try {
      const body = req.body as { name?: string; scenario?: unknown; map?: unknown; theme?: unknown };
      const name = campaignSlug(body.name ?? '');
      if (!body.scenario) {
        res.status(400).json({ error: 'Skenario wajib ada untuk menyimpan campaign.' });
        return;
      }
      fs.mkdirSync(CAMPAIGN_DIR, { recursive: true });
      const payload = {
        version: 1,
        name,
        updatedAt: Date.now(),
        scenario: body.scenario,
        map: body.map ?? null,
        theme: body.theme ?? null,
      };
      const file = path.join(CAMPAIGN_DIR, `${name}.json`);
      fs.writeFileSync(file, JSON.stringify(payload, null, 2));
      res.json({ ok: true, name, file: `campaigns/${name}.json` });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal menyimpan campaign.' });
    }
  });

  // Static: aset campaign (gambar judul, dll) → /campaigns/<name>/title.png
  app.use('/campaigns', express.static(CAMPAIGN_DIR));

  // Generate gambar layar judul via Gemini (butuh GEMINI_API_KEY di server).
  app.post('/api/campaign/title-image', async (req, res) => {
    try {
      const body = req.body as { name?: string; prompt?: string };
      const name = campaignSlug(body.name ?? '');
      const prompt = (body.prompt ?? '').trim();
      if (!name || !prompt) {
        res.status(400).json({ error: 'name & prompt wajib.' });
        return;
      }
      const ai = createGeminiClient();
      if (!ai) {
        res.status(501).json({
          error:
            'Generate gambar membutuhkan GEMINI_API_KEY di server (Men Sistem › AI Model tanpa bridge). Seni prosedural tetap dipakai otomatis.',
        });
        return;
      }
      const models = ['gemini-2.5-flash-image', 'gemini-2.0-flash-preview-image-generation', 'imagen-3.0-generate-002'];
      let b64: string | null = null;
      let lastErr = '';
      for (const model of models) {
        try {
          const response = await ai.models.generateContent({
            model,
            contents: [
              {
                role: 'user',
                parts: [
                  {
                    text: `${prompt}. Gaya: ilustrasi low-poly flat sinematik lebar, dramatis, tanpa teks.`,
                  },
                ],
              },
            ],
          });
          const parts = (response.candidates?.[0]?.content?.parts ?? []) as { inlineData?: { data?: string; mimeType?: string } }[];
          for (const part of parts) {
            if (part.inlineData?.data) {
              b64 = part.inlineData.data;
              break;
            }
          }
          if (b64) break;
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
        }
      }
      if (!b64) {
        res.status(502).json({ error: `Model gambar gagal: ${lastErr || 'tidak ada output gambar'}` });
        return;
      }
      fs.mkdirSync(path.join(CAMPAIGN_DIR, name), { recursive: true });
      fs.writeFileSync(path.join(CAMPAIGN_DIR, name, 'title.png'), Buffer.from(b64, 'base64'));
      res.json({ ok: true, url: `/campaigns/${name}/title.png` });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal generate gambar.' });
    }
  });

  app.get('/api/campaign/get', (req, res) => {
    const name = campaignSlug(String(req.query.name ?? ''));
    const file = path.join(CAMPAIGN_DIR, `${name}.json`);
    if (!fs.existsSync(file)) {
      res.status(404).json({ error: `Campaign "${name}" tidak ditemukan.` });
      return;
    }
    try {
      res.json(JSON.parse(fs.readFileSync(file, 'utf-8')));
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Gagal membaca campaign.' });
    }
  });

  if (isProduction) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Red Shaft: Primus] Server ready on http://0.0.0.0:${PORT}`);
  });
}

startServer();
