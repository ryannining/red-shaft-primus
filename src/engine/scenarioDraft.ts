// =========================================================================
// SCENARIO DRAFT — kanal localStorage antara Scenario Studio (panel chat)
// dan game preview (iframe). Studio menulis draft, preview membacanya saat boot.
// =========================================================================
import { ScenarioPack, fixWorldForThemedScenario } from './scenarioPack';
import { listThemePacks } from './themePacks';

const DRAFT_KEY = 'primus.scenario.draft.v1';

export interface ScenarioDraft {
  pack: ScenarioPack;
  updatedAt: number;
}

export function saveScenarioDraft(pack: ScenarioPack): void {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify({ pack, updatedAt: Date.now() }));
  } catch (err) {
    console.warn('[ScenarioDraft] Gagal menyimpan draft:', err);
  }
}

export function loadScenarioDraft(): ScenarioPack | null {
  try {
    const raw = window.localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ScenarioDraft;
    const pack = parsed?.pack ?? null;
    if (!pack) return null;
    // Auto-fix: skenario bertema (memakai aset <themeId>_*) yang dunianya masih
    // Mars → earth_temperate + koloni off. Dipersist supaya konsisten.
    const fixed = fixWorldForThemedScenario(pack, listThemePacks().map((p) => p.id));
    if (fixed !== pack) saveScenarioDraft(fixed);
    return fixed;
  } catch {
    return null;
  }
}

export function clearScenarioDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    /* ignore */
  }
}
