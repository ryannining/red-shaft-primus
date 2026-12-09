import React, { useState } from 'react';
import { Play, Save, UserPlus } from 'lucide-react';
import { t } from '../i18n/translations';
import { Language } from '../types/game';
import { EngineSaveSlotId, EngineSaveSlotMeta } from '../engine/systemSettings';
import { soundFX } from '../utils/sound';
import {
  CharacterCustomizationPage,
  CharacterCustomizationResult,
} from './CharacterCustomizationPage';
import { ACTIVE_SCENARIO, getScenarioUiTheme } from '../engine/scenarioPack';
import type { PlanetEcosystemId } from '../engine/planetEcosystems';
import { listThemePacks } from '../engine/themePacks';

// =========================================================================
// SENI PROSEDURAL layar judul — pemandangan stylized per-ecosystem, seeded.
// Selalu ada tanpa AI/gambar eksternal; scenario.titleScreen.imageUrl menimpa.
// =========================================================================
const TITLE_PALETTES: Record<PlanetEcosystemId, { sky: [string, string]; layers: string[]; sun: string; verticals?: string; stars: string }> = {
  mars: { sky: ['#2A1015', '#8A3A22'], layers: ['#1A0C08', '#30140C', '#452011'], sun: '#FFD9A0', stars: 'rgba(255,220,180,0.8)' },
  earth_temperate: { sky: ['#12241A', '#5E7C46'], layers: ['#0B1810', '#12261A', '#1B3324'], sun: '#FFE9B0', verticals: '#6E9860', stars: 'rgba(220,255,220,0.55)' },
  earth_archipelago: { sky: ['#10262E', '#3A7C8C'], layers: ['#0A1A20', '#10262E', '#173540'], sun: '#FFF3C4', stars: 'rgba(200,240,255,0.6)' },
  ice_europa: { sky: ['#16202E', '#5E7C9E'], layers: ['#0E1622', '#16243A', '#20304C'], sun: '#EAF6FF', stars: 'rgba(230,245,255,0.75)' },
  volcanic_io: { sky: ['#1C0E0A', '#9A4423'], layers: ['#120806', '#1E0E08', '#2C150A'], sun: '#FFB067', stars: 'rgba(255,190,140,0.7)' },
  alien_biolum: { sky: ['#0A1420', '#163C52'], layers: ['#081018', '#0C1A26', '#112636'], sun: '#7CE8FF', verticals: '#2FBF9F', stars: 'rgba(140,255,230,0.8)' },
};

function mulberry32b(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ProceduralTitleArt: React.FC<{ ecosystem: PlanetEcosystemId; seed: number }> = ({ ecosystem, seed }) => {
  const ref = React.useRef<HTMLCanvasElement | null>(null);
  React.useEffect(() => {
    const cvs = ref.current;
    if (!cvs) return;
    const ctx = cvs.getContext('2d');
    if (!ctx) return;
    const W = cvs.width;
    const H = cvs.height;
    const pal = TITLE_PALETTES[ecosystem] ?? TITLE_PALETTES.mars;
    const rand = mulberry32b(seed || 1337);

    // Langit
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.72);
    sky.addColorStop(0, pal.sky[0]);
    sky.addColorStop(1, pal.sky[1]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Bintang
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = pal.stars;
      const s = rand() * 1.6 + 0.4;
      ctx.fillRect(rand() * W, rand() * H * 0.55, s, s);
    }

    // Matahari/bulan + halo
    const sunX = W * (0.28 + rand() * 0.44);
    const sunY = H * (0.16 + rand() * 0.12);
    const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 90);
    halo.addColorStop(0, pal.sun);
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(sunX - 90, sunY - 90, 180, 180);
    ctx.fillStyle = pal.sun;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 16, 0, Math.PI * 2);
    ctx.fill();

    // 3 lapanjang siluet perbukitan/rimba (semakin dekat semakin gelap)
    for (let layer = 0; layer < 3; layer++) {
      const baseY = H * (0.42 + layer * 0.11);
      const amp = 26 + layer * 10;
      ctx.fillStyle = pal.layers[layer];
      ctx.beginPath();
      ctx.moveTo(0, H);
      let x = 0;
      let y = baseY;
      while (x < W) {
        x += 30 + rand() * 70;
        y = baseY + (rand() - 0.5) * amp * 2;
        ctx.lineTo(x, Math.max(H * 0.3, Math.min(H * 0.9, y)));
      }
      ctx.lineTo(W, H);
      ctx.closePath();
      ctx.fill();
    }

    // Vertikal khas (bambu/pohon/jarum) di lapisan depan
    if (pal.verticals) {
      const count = 8 + Math.floor(rand() * 8);
      for (let i = 0; i < count; i++) {
        const x = rand() * W;
        const h = H * (0.16 + rand() * 0.2);
        const y0 = H * (0.62 + rand() * 0.26);
        ctx.strokeStyle = pal.verticals;
        ctx.lineWidth = 3 + rand() * 4;
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.quadraticCurveTo(x + (rand() - 0.5) * 18, y0 - h * 0.55, x + (rand() - 0.5) * 26, y0 - h);
        ctx.stroke();
      }
    }

    // Kabut bawah
    const fog = ctx.createLinearGradient(0, H * 0.62, 0, H);
    fog.addColorStop(0, 'rgba(0,0,0,0)');
    fog.addColorStop(1, 'rgba(8,10,14,0.85)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, W, H);
  }, [ecosystem, seed]);
  return <canvas ref={ref} width={880} height={560} className="absolute inset-0 w-full h-full object-cover" />;
};

interface TitleScreenProps {
  language: Language;
  onToggleLanguage: () => void;
  onOpenManual: () => void;
  engineSlots: Record<EngineSaveSlotId, EngineSaveSlotMeta | null>;
  onStartNew: (result: CharacterCustomizationResult) => void;
  onContinue: (slotId: EngineSaveSlotId) => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  language,
  onToggleLanguage,
  onOpenManual,
  engineSlots,
  onStartNew,
  onContinue,
}) => {
  const [step, setStep] = useState<'menu' | 'customize'>('menu');

  // ===== CAMPAIGN TITLE — dibaca dari skenario aktif (draft/build) =====
  const sc = ACTIVE_SCENARIO;
  const ts = sc?.titleScreen;
  const ui = getScenarioUiTheme();
  const brand = ui.brandTitle || t(language, 'appTitle');
  const bigTitle = (language === 'id' ? sc?.title?.id : sc?.title?.en) || t(language, 'appTitle');
  // Fallback berbeda untuk skenario BERTEMA (bukan Mars) — jangan sampai
  // tag genre/panduan/fitur/footer bawaan Mars muncul di campaign Vietnam.
  const themedScenario = Boolean(
    sc && (sc.themeId || sc.squad || (sc.world && sc.world.ecosystem !== 'mars') || sc.titleScreen)
  );
  const genreTag =
    (language === 'id' ? ts?.genreTagId : ts?.genreTagEn) ??
    (themedScenario
      ? language === 'id'
        ? `Taktis Survival · ${ui.locationId}`
        : `Tactical Survival · ${ui.locationEn}`
      : t(language, 'titleTagline'));
  const intro = (language === 'id' ? sc?.tagline?.id : sc?.tagline?.en) || t(language, 'titleIntro');
  const features =
    (language === 'id' ? ts?.featuresId : ts?.featuresEn) ??
    (themedScenario
      ? language === 'id'
        ? ['Taktik Bergilir', '3D Low-Poly', 'Survival', 'Hingga 3 Kru']
        : ['Turn-Based Tactical', 'Low-Poly Flat 3D', 'Survival', 'Up to 3 Crew']
      : ['Turn-Based Tactical Grid', 'Low-Poly Flat 3D', 'Scrap Crafting', 'Up to 3 Crew']);
  const guide =
    (language === 'id' ? ts?.guideId : ts?.guideEn) ??
    (themedScenario
      ? language === 'id'
        ? `Pilih karakter utamamu, lalu bertahan hidup: penuhi rantai misi, hindari patroli musuh, dan capai eksfiltrasi di ${ui.locationId}.`
        : `Pick your main character, then survive: complete the mission chain, evade enemy patrols, and reach extraction in ${ui.locationEn}.`
      : language === 'id'
      ? 'Pilih karakter utama dari kumpulan model low-poly flat 3D, lalu jelajahi Koloni Primus, rekrut kru, dan bertempur turn-based di permukaan Mars.'
      : 'Pick your main character from the low-poly flat 3D model library, then explore Primus Colony, recruit crew, and fight turn-based battles on the Martian surface.');
  const footerLeft =
    (language === 'id' ? ts?.footerId : ts?.footerEn) ??
    (themedScenario ? `${ui.locationId} · ${ui.planetName}` : 'Primus Spaceport · Mars Frontier');
  const artImage = ts?.imageUrl;
  const artEco = sc?.world?.ecosystem ?? 'mars';
  const artSeed = sc?.world?.seed ?? 1337;

  const availableSlots = Object.values(engineSlots)
    .filter((s): s is EngineSaveSlotMeta => Boolean(s))
    .sort((a, b) => b.savedAt - a.savedAt);

  if (step === 'customize') {
    // Campaign bertema: hanya karakter theme pack yang bisa dipilih
    // (astronaut Mars tidak muncul di daftar).
    const themePack = sc?.themeId
      ? listThemePacks().find((p) => p.id === sc.themeId)
      : themedScenario
      ? listThemePacks().find((p) => JSON.stringify({ n: sc?.npcs ?? [], m: sc?.missions ?? [], c: sc?.cutscenes ?? [], pl: sc?.placements ?? [] }).includes(`${p.id}_`))
      : undefined;
    const allowed = themePack
      ? themePack.objects.filter((o) => o.category === 'character').map((o) => o.id)
      : undefined;
    return (
      <CharacterCustomizationPage
        language={language}
        allowedObjectIds={allowed}
        onBack={() => {
          soundFX.playClick();
          setStep('menu');
        }}
        onStart={onStartNew}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0B0D10] text-slate-100 flex flex-col justify-between p-6 md:p-10">
      <div className="max-w-6xl w-full mx-auto flex items-center justify-between border-b border-[#2D3643] pb-4">
        <span className="font-display text-xl font-bold tracking-tight text-amber-400 whitespace-nowrap">
          {brand}
        </span>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onOpenManual();
            }}
            className="text-sm font-medium text-slate-300 hover:text-amber-400 transition-colors whitespace-nowrap"
          >
            {t(language, 'navManual')}
          </button>
          <button
            type="button"
            onClick={() => {
              soundFX.playClick();
              onToggleLanguage();
            }}
            className="px-3 py-1.5 text-xs font-mono-tabular font-semibold border border-[#2D3643] bg-[#14181F] text-amber-400 hover:border-amber-400 transition-colors whitespace-nowrap"
          >
            {language === 'id' ? 'Bahasa: ID / EN' : 'Language: EN / ID'}
          </button>
        </div>
      </div>

      <main className="max-w-6xl w-full mx-auto my-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between bg-[#14181F] border border-[#2D3643] overflow-hidden">
          <div className="relative h-64 sm:h-72 lg:h-80 w-full bg-[#0B0D10] overflow-hidden">
            {artImage ? (
              <img
                src={artImage}
                alt={bigTitle}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <ProceduralTitleArt ecosystem={artEco} seed={artSeed} />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#14181F] via-[#14181F]/30 to-transparent" />
          </div>
          <div className="p-6 md:p-8 flex-1 flex flex-col justify-between gap-4">
            <div>
              <p className="text-xs font-mono-tabular text-amber-400 mb-2">{genreTag}</p>
              <h1 className="font-display text-3xl md:text-4xl font-bold text-slate-100 leading-tight mb-4 [text-wrap:balance]">
                {bigTitle}
              </h1>
              <p className="text-sm md:text-base text-slate-300 leading-relaxed">{intro}</p>
            </div>
            <div className="pt-4 border-t border-[#2D3643] flex flex-wrap items-center gap-3 text-xs font-mono-tabular text-slate-400">
              {features.map((f, i) => (
                <React.Fragment key={f}>
                  {i > 0 && <span aria-hidden="true">·</span>}
                  <span>{f}</span>
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-6 bg-[#14181F] border border-[#2D3643] p-6 md:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="text-sm text-slate-300 leading-relaxed">{guide}</div>

            <button
              type="button"
              onClick={() => {
                soundFX.playCraft();
                setStep('customize');
              }}
              className="w-full px-5 py-3 bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm tracking-wide flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <UserPlus className="w-4 h-4" />
              <span>{language === 'id' ? 'Mulai Baru — Pilih Karakter' : 'New Game — Choose Character'}</span>
            </button>

            <div className="space-y-2">
              <div className="text-[11px] font-mono-tabular text-slate-500 uppercase flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" />
                <span>{language === 'id' ? 'Lanjutkan Permainan' : 'Continue Game'}</span>
              </div>
              {availableSlots.length === 0 ? (
                <div className="px-3 py-2.5 border border-[#1E242E] bg-[#0F1218] text-slate-600 text-xs">
                  {language === 'id' ? 'Belum ada simpanan.' : 'No saves yet.'}
                </div>
              ) : (
                availableSlots.map((slot) => (
                  <button
                    key={slot.slotId}
                    type="button"
                    onClick={() => {
                      soundFX.playClick();
                      onContinue(slot.slotId);
                    }}
                    className="w-full text-left px-3 py-2 border border-[#2D3643] bg-[#0B0D10] hover:border-amber-400 flex items-center justify-between gap-3 transition-colors"
                  >
                    <span className="flex items-center gap-2 text-xs text-slate-300 truncate">
                      <Play className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span className="font-display font-semibold truncate">{slot.leaderName}</span>
                    </span>
                    <span className="text-[10px] font-mono-tabular text-slate-500 shrink-0">
                      {slot.biome} · {slot.credits} CR
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          <div className="pt-4 border-t border-[#2D3643] flex items-center justify-between text-xs font-mono-tabular text-slate-500">
            <span>{footerLeft}</span>
            <span>{language === 'id' ? 'Simpanan: Browser LocalStorage' : 'Save Data: Browser LocalStorage'}</span>
          </div>
        </div>
      </main>
    </div>
  );
};
