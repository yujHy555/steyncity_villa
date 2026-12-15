import { describe, expect, it } from 'vitest';
import { COURTYARD_VILLA_MANIFEST } from './courtyardVillaManifest';
import { buildShowcaseRenderPrompt } from '../services/showcaseAiService';

describe('Courtyard Villa website manifest and render prompt builder', () => {
  it('defines accurate 2-storey 4-bedroom 412 m² (16.2m × 16.0m) villa data across all 7 showcase sections', () => {
    expect(COURTYARD_VILLA_MANIFEST.property.totalAreaSqm).toBe(412);
    expect(COURTYARD_VILLA_MANIFEST.property.groundAreaSqm + COURTYARD_VILLA_MANIFEST.property.firstAreaSqm).toBe(412);
    expect(COURTYARD_VILLA_MANIFEST.elevations[0].datumFirst).toContain('+3.100');
    expect(COURTYARD_VILLA_MANIFEST.elevations[0].datumPeak).toContain('+6.200');
    expect(COURTYARD_VILLA_MANIFEST.slides.length).toBe(8);
    expect(COURTYARD_VILLA_MANIFEST.slides.every((s) => !s.imageUrl.includes('ortho-') && !s.imageUrl.includes('iso-'))).toBe(true);
    expect(COURTYARD_VILLA_MANIFEST.elevations.every((e) => Boolean(e.imageUrl))).toBe(true);
    expect(COURTYARD_VILLA_MANIFEST.isometricSheets?.length).toBeGreaterThanOrEqual(5);
    expect(COURTYARD_VILLA_MANIFEST.roofPlanImageUrl).toBe('/assets/villa/ortho-top.jpg');
    expect(COURTYARD_VILLA_MANIFEST.rooms.some((r) => r.level === 'first')).toBe(true);
    expect(COURTYARD_VILLA_MANIFEST.rooms.some((r) => r.level === 'ground')).toBe(true);
    expect(COURTYARD_VILLA_MANIFEST.elevations.length).toBe(4);
    expect(COURTYARD_VILLA_MANIFEST.materials.length).toBeGreaterThanOrEqual(8);
    expect(COURTYARD_VILLA_MANIFEST.panoramas.length).toBe(4);
    expect(COURTYARD_VILLA_MANIFEST.walkthrough.detectionTracks.length).toBeGreaterThanOrEqual(3);
  });

  it('builds camera-locked AI render prompts combining viewpoint, lighting, and material moodboard', () => {
    const prompt = buildShowcaseRenderPrompt(COURTYARD_VILLA_MANIFEST, {
      viewpointId: 'rear-poolside',
      lighting: 'Golden Hour / Dusk',
      materialSummary: 'Travertine Stone; Smoked Oak; Black Aluminum',
      customPrompt: 'Add warm pool underwater cove lighting',
      provider: 'demo',
    });

    expect(prompt).toContain('THE 4-BEDROOM COURTYARD VILLA');
    expect(prompt).toContain('Golden Hour / Dusk');
    expect(prompt).toContain('Travertine Stone; Smoked Oak; Black Aluminum');
    expect(prompt).toContain('Add warm pool underwater cove lighting');
  });
});
