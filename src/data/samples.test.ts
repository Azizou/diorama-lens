import { describe, expect, it } from 'vitest';
import { getMultiSideSamplePreset, getSamplePhotos, resolvePublicAssetUrl } from './samples';

describe('samples catalog', () => {
  it('resolves public URLs with or without trailing/leading slashes', () => {
    expect(resolvePublicAssetUrl('samples/test.jpg', '/diorama-lens')).toBe(
      '/diorama-lens/samples/test.jpg',
    );
    expect(resolvePublicAssetUrl('/samples/test.jpg', '/diorama-lens/')).toBe(
      '/diorama-lens/samples/test.jpg',
    );
  });

  it('returns curated museum sample plates and 3-side preset', () => {
    const samples = getSamplePhotos('/diorama-lens/');
    expect(samples).toHaveLength(3);
    expect(samples[0].url).toBe('/diorama-lens/samples/alpine-stag.jpg');
    expect(samples[1].url).toBe('/diorama-lens/samples/botanical-conservatory.jpg');
    expect(samples[2].url).toBe('/diorama-lens/samples/lantern-shrine.jpg');

    const preset = getMultiSideSamplePreset('/diorama-lens/');
    expect(preset.sides.map((s) => s.side)).toEqual(['back', 'left', 'right']);
    expect(preset.sides[0].url).toBe('/diorama-lens/samples/botanical-conservatory.jpg');
  });
});
