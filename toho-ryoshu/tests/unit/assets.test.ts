import { describe, expect, it } from 'vitest';
import { resolvePortrait, setAvailableAssets } from '../../src/systems/assets/resolve';

describe('画像の解決とフォールバック', () => {
  it('表情→通常、衣装→既定の順に代替し、無ければ仮素材(null)', () => {
    setAvailableAssets(['chars/C003/portrait_C003_default_normal_front.webp', 'chars/C005/portrait_C005_default_smile_front.png']);
    expect(resolvePortrait('C003', 'default', 'smile')).toMatch(/portrait_C003_default_normal_front\.webp$/);
    expect(resolvePortrait('C003', 'nightwear', 'shy')).toMatch(/portrait_C003_default_normal_front\.webp$/);
    expect(resolvePortrait('C005', 'default', 'smile')).toMatch(/\.png$/);
    expect(resolvePortrait('C004', 'default', 'smile')).toBeNull();
    // 他人の画像を取り違えない
    expect(resolvePortrait('C030')).toBeNull();
  });
});
