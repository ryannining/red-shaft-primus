import { useState, useEffect } from 'react';
import {
  CharacterCustomizationPage,
  CharacterCustomizationResult,
} from './components/CharacterCustomizationPage';
import { ManualModal } from './components/Modals';
import { ScenarioStudio } from './components/ScenarioStudio';
import { TitleScreen } from './components/TitleScreen';
import { VoxelMarsViewport } from './components/VoxelMarsViewport';
import {
  EngineSaveSlotId,
  clearActiveSessionSlot,
  getActiveSessionSlot,
  listEngineSaveSlots,
  setActiveSessionSlot,
} from './engine/systemSettings';
import { PROTAGONIST_DEFAULT_SKILLS, SkillKey } from './engine/battleSystem';
import { Language } from './types/game';
import { getCampaignBoot } from './engine/campaignBoot';

/** Boot preview studio — diisi dari pemilihan karakter sebelum dunia dimuat. */
const previewPlayerBoot: {
  name: string;
  objectId: string;
  skills?: Partial<Record<SkillKey, number>>;
} = { name: 'Operator', objectId: 'chr_miner_yellow', skills: { ...PROTAGONIST_DEFAULT_SKILLS } };

type EngineBoot =
  | { mode: 'new'; name: string; objectId: string; skills: Record<SkillKey, number> }
  | { mode: 'continue'; slotId: EngineSaveSlotId };

// ?studio=1  → halaman Scenario Studio (chat + preview)
// ?studio=preview → iframe preview saja (memakai draft, tanpa chat)
const studioParam = () => {
  try {
    return new URLSearchParams(window.location.search).get('studio');
  } catch {
    return null;
  }
};
const isStudioRoute = () => studioParam() === '1';

export default function App() {
  const [language, setLanguage] = useState<Language>('id');
  // Refresh halaman → otomatis lanjutkan sesi/peta terakhir (marker + slot auto
  // diisi engine saat mount; kalau autosave belum ada, tampil layar judul).
  const [boot, setBoot] = useState<EngineBoot | null>(() => {
    const slot = getActiveSessionSlot();
    if (slot && listEngineSaveSlots()[slot]) {
      return { mode: 'continue', slotId: slot };
    }
    return null;
  });
  const [showManual, setShowManual] = useState(false);
  // Halaman Scenario Studio: chat kiri + game preview kanan.
  const [studioOpen, setStudioOpen] = useState<boolean>(() => isStudioRoute());
  // Preview studio: mulai dari PEMILIHAN KARAKTER dulu (✨ Reset → pilih → main).
  const [previewCharConfirmed, setPreviewCharConfirmed] = useState(false);

  // Lightweight session meters owned by the app shell; the engine mutates them
  // through callbacks (suit energy, credits, scrap badge).
  const [energy, setEnergy] = useState(100);
  const [maxEnergy, setMaxEnergy] = useState(120);
  const [scrapCount, setScrapCount] = useState(0);

  const toggleLanguage = () => setLanguage((prev) => (prev === 'id' ? 'en' : 'id'));

  // Sesi aktif ditandai segera saat mulai/lanjut — refresh halaman akan otomatis
  // melanjutkan peta & posisi terakhir lewat slot autosave 'auto'.
  useEffect(() => {
    if (boot) setActiveSessionSlot('auto');
  }, [boot]);

  // Preview studio: langsung dunia + cutscene pembuka dari paket/draft, tanpa
  // layar judul dan tanpa menyentuh slot simpanan pemain.
  if (studioParam() === 'preview') {
    // Pemilihan karakter dulu — sama dengan alur game asli. Setelah dikonfirmasi,
    // dunia dimuat dengan skenario draft (squad/hero bertema menimpa pilihan
    // model Mars bila skenario bertema).
    if (!previewCharConfirmed) {
      return (
        <>
          <TitleScreen
            language={language}
            onToggleLanguage={toggleLanguage}
            onOpenManual={() => setShowManual(true)}
            engineSlots={listEngineSaveSlots()}
            onStartNew={(result: CharacterCustomizationResult) => {
              previewPlayerBoot.name = result.name;
              previewPlayerBoot.objectId = result.objectId;
              previewPlayerBoot.skills = result.skills;
              setPreviewCharConfirmed(true);
            }}
            onContinue={() => {
              // Preview tanpa persistensi — lanjut memakai karakter default.
              setPreviewCharConfirmed(true);
            }}
          />
          {showManual && <ManualModal language={language} onClose={() => setShowManual(false)} />}
        </>
      );
    }
    return (
      <VoxelMarsViewport
        key="studio-preview"
        language={language}
        onToggleLanguage={toggleLanguage}
        energy={100}
        maxEnergy={120}
        scrapCount={0}
        onEnergyDelta={() => {}}
        onCreditsDelta={() => {}}
        onCollectProp={() => {}}
        onOpenWorkbench={() => {}}
        disablePersistence
        initialPlayerName={previewPlayerBoot.name}
        initialPlayerObjectId={previewPlayerBoot.objectId}
        initialPlayerSkills={previewPlayerBoot.skills}
      />
    );
  }

  if (isStudioRoute()) {
    return (
      <ScenarioStudio
        language={language}
        onToggleLanguage={toggleLanguage}
        onClose={() => {
          clearActiveSessionSlot();
          setStudioOpen(false);
        }}
      />
    );
  }

  if (!boot) {
    return (
      <>
        <TitleScreen
          language={language}
          onToggleLanguage={toggleLanguage}
          onOpenManual={() => setShowManual(true)}
          engineSlots={listEngineSaveSlots()}
          onStartNew={(result: CharacterCustomizationResult) =>
            setBoot({ mode: 'new', name: result.name, objectId: result.objectId, skills: result.skills })
          }
          onContinue={(slotId) => setBoot({ mode: 'continue', slotId })}
        />
        {showManual && <ManualModal language={language} onClose={() => setShowManual(false)} />}
      </>
    );
  }

  const isNew = boot.mode === 'new';

  return (
    <VoxelMarsViewport
      key={isNew ? `new:${boot.objectId}:${boot.name}` : `continue:${boot.slotId}`}
      language={language}
      onToggleLanguage={toggleLanguage}
      energy={energy}
      maxEnergy={maxEnergy}
      scrapCount={scrapCount}
      onEnergyDelta={(delta) => setEnergy((prev) => Math.max(0, Math.min(maxEnergy, prev + delta)))}
      onCreditsDelta={(delta) => {
        if (delta) void delta;
      }}
      onCollectProp={() => setScrapCount((prev) => prev + 1)}
      onOpenWorkbench={() => {
        // The classic RPG crafting panel was removed; crafting now lives inside
        // the engine's Squad menu.
      }}
      initialPlayerName={isNew ? boot.name : undefined}
      initialPlayerObjectId={isNew ? boot.objectId : undefined}
      initialPlayerSkills={isNew ? boot.skills : undefined}
      autoLoadSlot={!isNew ? boot.slotId : undefined}
      onExitToTitle={() => {
        // Mulai ulang → layar judul (pilih karakter). Marker sesi dibuang agar
        // refresh berikutnya tidak melompat langsung ke peta.
        clearActiveSessionSlot();
        setBoot(null);
      }}
    />
  );
}
