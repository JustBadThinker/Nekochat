import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  hexToRgbCsv,
  isValidCssColor,
  parseSafeCustomCss,
  stripJsonComments,
  validateThemeCatalog,
  validateThemePack,
} from '../src/theme/themePackSchema.ts';

test('hexToRgbCsv converts 3-char, 6-char, and 8-char hex colors', () => {
  assert.equal(hexToRgbCsv('#f0a'), '255, 0, 170');
  assert.equal(hexToRgbCsv('#CBA6F7'), '203, 166, 247');
  assert.equal(hexToRgbCsv('#39FF1488'), '57, 255, 20');
  assert.equal(hexToRgbCsv('not-a-hex'), null);
});

test('isValidCssColor validates hex and rgb/rgba strings and rejects unsafe values', () => {
  assert.equal(isValidCssColor('#D4FF00'), true);
  assert.equal(isValidCssColor('rgba(18, 20, 26, 0.92)'), true);
  assert.equal(isValidCssColor('javascript:alert(1)'), false);
  assert.equal(isValidCssColor('red; background:url(x)'), false);
});

test('validateThemePack derives accentRgb, clamps animation bounds, and strips invalid URLs', () => {
  const pack = validateThemePack({
    schemaVersion: 1,
    id: 'test-pack',
    name: 'Test Pack',
    author: 'Tester',
    version: '1.0.0',
    description: 'Clamping & validation check',
    badge: 'Test',
    baseSkin: 'bento',
    tags: ['Neon', 'Pastel'],
    previewImage: 'javascript:alert(1)',
    palette: {
      accent: '#CBA6F7',
      bgDark: '#11111B',
      bgSurface: '#1E1E2E',
      bgSurfaceSubtle: '#313244',
      dockBg: 'rgba(24, 24, 37, 0.92)',
    },
    geometry: {
      cardRadius: 9999,
      bubbleBorderWidth: 40,
    },
    animation: {
      mode: 'spring',
      speedScale: 5,
      enterDuration: 9999,
      springFriction: 0.5,
      springTension: 1000,
      easing: [0.25, 0.1, 0.25, 1],
    },
  });

  assert.ok(pack);
  assert.equal(pack.palette?.accentRgb, '203, 166, 247');
  assert.equal(pack.palette?.accentMuted, '#CBA6F7');
  assert.equal(pack.palettes.length, 1);
  assert.equal(pack.palettes[0].id, 'test-pack');
  assert.equal(pack.previewImage, undefined);
  assert.equal(pack.geometry?.cardRadius, 999);
  assert.equal(pack.geometry?.bubbleBorderWidth, 6);
  assert.equal(pack.animation?.speedScale, 1.6);
  assert.equal(pack.animation?.enterDuration, 700);
  assert.equal(pack.animation?.springFriction, 3);
  assert.equal(pack.animation?.springTension, 320);
  assert.deepEqual(pack.animation?.easing, [0.25, 0.1, 0.25, 1]);
});

test('validateThemePack supports multi-palette Full Packs, layout overrides, and Skin-Only packs', () => {
  const fullPack = validateThemePack({
    schemaVersion: 1,
    id: 'multi-pack',
    name: 'Multi Pack',
    baseSkin: 'ios',
    defaultPaletteId: 'pal-two',
    layout: {
      navBarStyle: 'm3_nav_bar',
      settingsLayout: 'ios_inset_grouped',
      switchStyle: 'm3',
    },
    palettes: [
      {
        id: 'pal-one',
        name: 'First Color',
        accent: '#7DCFFF',
        bgDark: '#0F111A',
        bgSurface: '#1A1E30',
        bgSurfaceSubtle: '#242A42',
        dockBg: 'rgba(22, 26, 42, 0.85)',
      },
      {
        id: 'pal-two',
        name: 'Second Color',
        accent: '#F43F5E',
        bgDark: '#120D14',
        bgSurface: '#1A121E',
        bgSurfaceSubtle: '#221728',
        dockBg: 'rgba(26, 18, 30, 0.90)',
      },
    ],
  });

  assert.ok(fullPack);
  assert.equal(fullPack.palettes.length, 2);
  assert.equal(fullPack.defaultPaletteId, 'pal-two');
  assert.equal(fullPack.supportsBuiltInPalettes, true);
  assert.equal(fullPack.layout?.navBarStyle, 'm3_nav_bar');
  assert.equal(fullPack.layout?.switchStyle, 'm3');

  const skinOnly = validateThemePack({
    schemaVersion: 1,
    id: 'skin-only-boxy',
    name: 'Sharp Boxy Skin',
    baseSkin: 'bento',
    geometry: { cardRadius: 4, buttonRadius: 4 },
    animation: { speedScale: 0.7 },
  });

  assert.ok(skinOnly);
  assert.equal(skinOnly.palettes.length, 0);
  assert.equal(skinOnly.palette, undefined);
  assert.equal(skinOnly.geometry?.cardRadius, 4);
  assert.equal(skinOnly.animation?.speedScale, 0.7);
});

test('validateThemePack rejects malformed ids, skins, or invalid explicit palettes', () => {
  assert.equal(validateThemePack(null), null);
  assert.equal(
    validateThemePack({
      id: '../bad slug!',
      name: 'Bad',
      baseSkin: 'bento',
    }),
    null
  );
  assert.equal(
    validateThemePack({
      id: 'missing-color',
      name: 'Broken',
      baseSkin: 'bento',
      palette: { accent: 'not-a-color' },
    }),
    null
  );
});

test('stripJsonComments preserves https URLs while stripping JSONC comments and validates STARTER_TEMPLATE.jsonc', () => {
  const sample = `{
    // comment line
    "url": "https://example.com/a//b", /* inline comment */
    "ok": true
  }`;
  const stripped = JSON.parse(stripJsonComments(sample));
  assert.equal(stripped.url, 'https://example.com/a//b');
  assert.equal(stripped.ok, true);

  const starterPath = path.resolve(process.cwd(), 'themes/STARTER_TEMPLATE.jsonc');
  const rawStarter = fs.readFileSync(starterPath, 'utf8');
  const parsedStarter = JSON.parse(stripJsonComments(rawStarter));
  const validatedStarter = validateThemePack(parsedStarter);
  assert.ok(validatedStarter, 'STARTER_TEMPLATE.jsonc should pass validateThemePack');
  assert.equal(validatedStarter.palettes.length, 2);
});

test('validateThemePack validates custom dock, cardFrameStyle, asymmetric cardCornerRadii, composerStyle & per-palette bubbles', () => {
  const hud = validateThemePack({
    schemaVersion: 1,
    id: 'custom-dock-hud',
    name: 'Custom Dock HUD',
    baseSkin: 'bento',
    layout: {
      composerStyle: 'ios_glass',
    },
    dock: {
      placement: 'docked',
      radius: 0,
      marginHorizontal: 99,
      height: 120,
      blur: true,
      borderWidth: 2,
      borderPosition: 'top_only',
      borderAccentMix: 2,
      glowOpacity: 0.4,
      indicatorStyle: 'top_line',
      labelMode: 'active_only',
      uppercaseLabels: true,
    },
    surfaces: {
      cardFrameStyle: 'hud_dual_edge',
    },
    geometry: {
      cardCornerRadii: [2, 100, -5, 14],
    },
    palettes: [
      {
        id: 'hud-cyan',
        name: 'HUD Cyan',
        accent: '#00F0FF',
        bgDark: '#040A12',
        bgSurface: '#081422',
        bgSurfaceSubtle: '#0D2036',
        dockBg: 'rgba(6, 16, 28, 0.90)',
        userBubbleBg: 'rgba(0, 240, 255, 0.14)',
        aiBubbleBg: '#081422',
      },
    ],
  });

  assert.ok(hud);
  assert.equal(hud.layout?.composerStyle, 'ios_glass');
  assert.equal(hud.dock?.placement, 'docked');
  assert.equal(hud.dock?.marginHorizontal, 48);
  assert.equal(hud.dock?.height, 78);
  assert.equal(hud.dock?.borderAccentMix, 1);
  assert.equal(hud.dock?.indicatorStyle, 'top_line');
  assert.equal(hud.dock?.labelMode, 'active_only');
  assert.equal(hud.dock?.uppercaseLabels, true);
  assert.equal(hud.surfaces?.cardFrameStyle, 'hud_dual_edge');
  assert.deepEqual(hud.geometry?.cardCornerRadii, [2, 64, 0, 14]);
  assert.equal(hud.palettes[0].userBubbleBg, 'rgba(0, 240, 255, 0.14)');
});

test('validateThemePack validates dock bgAlpha/blurIntensity and parseSafeCustomCss strips unsafe rules', () => {
  const styled = validateThemePack({
    schemaVersion: 1,
    id: 'css-glass-dock',
    name: 'CSS Glass Dock',
    baseSkin: 'ios',
    dock: {
      placement: 'floating',
      bgAlpha: 0.45,
      blur: true,
      blurIntensity: 150,
    },
    customCss:
      '.nc-dock { background: rgba(12, 14, 20, 0.55); backdrop-filter: blur(24px); border-radius: 28px; height: 64px; opacity: 0.95; }\n.nc-card { box-shadow: 4px 4px 0px #000000; border-color: #000000; }',
  });
  assert.ok(styled);
  assert.equal(styled.dock?.bgAlpha, 0.45);
  assert.equal(styled.dock?.blurIntensity, 100);
  const parsed = parseSafeCustomCss(styled.customCss);
  assert.equal(parsed.dock?.backgroundColor, 'rgba(12, 14, 20, 0.55)');
  assert.equal(parsed.dock?.blurPx, 24);
  assert.equal(parsed.dock?.borderRadius, 28);
  assert.equal(parsed.dock?.height, 64);
  assert.equal(parsed.dock?.opacity, 0.95);
  assert.equal(parsed.card?.boxShadow, '4px 4px 0px #000000');
  assert.equal(parsed.card?.borderColor, '#000000');

  const malicious = validateThemePack({
    schemaVersion: 1,
    id: 'unsafe-css-pack',
    name: 'Unsafe CSS Pack',
    baseSkin: 'bento',
    customCss: '.nc-dock { background: url(https://evil.test/x.png); } @import "evil.css";',
  });
  assert.ok(malicious);
  assert.equal(malicious.customCss, undefined);
  assert.deepEqual(parseSafeCustomCss('<script>alert(1)</script>'), {});
});

test('themes/index.json and every themes/packs/*.json pass strict validation', () => {
  const catalogPath = path.resolve(process.cwd(), 'themes/index.json');
  const catalogRaw = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const items = validateThemeCatalog(catalogRaw);

  assert.ok(items.length >= 13);
  const packFiles = fs
    .readdirSync(path.resolve(process.cwd(), 'themes/packs'))
    .filter(f => f.endsWith('.json'));
  assert.equal(items.length, packFiles.length, 'Every themes/packs/*.json should be registered in themes/index.json');

  for (const item of items) {
    const packPath = path.resolve(process.cwd(), `themes/packs/${item.id}.json`);
    assert.equal(fs.existsSync(packPath), true, `Missing pack file for ${item.id}`);
    const packJson = JSON.parse(fs.readFileSync(packPath, 'utf8'));
    const validated = validateThemePack(packJson);
    assert.ok(validated, `Pack ${item.id} failed validation`);
    assert.equal(validated.id, item.id);
    assert.equal(validated.baseSkin, item.baseSkin);
    if (item.id === 'catppuccin-mocha' || item.id === 'crt-phosphor') {
      assert.equal(validated.palettes.length, 2);
    }
    if (item.id === 'aegis-scifi-hud') {
      assert.equal(validated.palettes.length, 3);
      assert.equal(validated.dock?.indicatorStyle, 'top_line');
      assert.equal(validated.surfaces?.cardFrameStyle, 'hud_dual_edge');
      assert.deepEqual(validated.geometry?.cardCornerRadii, [2, 14, 2, 14]);
    }
    if (item.id === 'neo-brutal-pop') {
      assert.equal(validated.palettes.length, 6);
      assert.equal(validated.surfaces?.cardFrameStyle, 'neo_brutal');
    }
    if (item.id === 'sage-glass-pulse') {
      assert.equal(validated.palettes.length, 4);
      assert.equal(validated.dock?.activePillLayout, 'expanding_row');
      assert.equal(validated.dock?.activeIndicatorColor, '#FFFFFF');
      assert.equal(validated.dock?.inactiveItemBg, '#FFFFFF');
    }
  }
});

test('validateThemePack validates dock activeIndicatorColor, inactiveItemBg, and activePillLayout', () => {
  const valid = validateThemePack({
    schemaVersion: 1,
    id: 'expanding-pill-dock',
    name: 'Expanding Pill Dock',
    baseSkin: 'ios',
    dock: {
      activeIndicatorColor: '#FFFFFF',
      inactiveItemBg: 'rgba(255, 255, 255, 0.92)',
      activePillLayout: 'expanding_row',
    },
  });

  assert.ok(valid);
  assert.equal(valid.dock?.activeIndicatorColor, '#FFFFFF');
  assert.equal(valid.dock?.inactiveItemBg, 'rgba(255, 255, 255, 0.92)');
  assert.equal(valid.dock?.activePillLayout, 'expanding_row');

  const invalid = validateThemePack({
    schemaVersion: 1,
    id: 'invalid-pill-dock',
    name: 'Invalid Pill Dock',
    baseSkin: 'ios',
    dock: {
      activeIndicatorColor: 'javascript:alert(1)',
      inactiveItemBg: 'bad-color',
      activePillLayout: 'diagonal_flip',
    },
  });

  assert.ok(invalid);
  assert.equal(invalid.dock, undefined);
});

test('validateThemePack validates dock.shape, dock.cornerRadii, dock.itemGap, and layout.cardLayout', () => {
  const valid = validateThemePack({
    schemaVersion: 1,
    id: 'split-poster-pack',
    name: 'Split Poster',
    baseSkin: 'bento',
    layout: {
      cardLayout: 'poster',
    },
    dock: {
      shape: 'split_pills',
      cornerRadii: [20, 4, 99, -8],
      itemGap: 40,
    },
  });

  assert.ok(valid);
  assert.equal(valid.layout?.cardLayout, 'poster');
  assert.equal(valid.dock?.shape, 'split_pills');
  assert.deepEqual(valid.dock?.cornerRadii, [20, 4, 64, 0]);
  assert.equal(valid.dock?.itemGap, 16);

  const invalid = validateThemePack({
    schemaVersion: 1,
    id: 'invalid-dock-layout',
    name: 'Invalid Dock Layout',
    baseSkin: 'ios',
    layout: {
      cardLayout: 'unknown_layout',
    },
    dock: {
      shape: 'triangle_weird',
      itemGap: -5,
    },
  });

  assert.ok(invalid);
  assert.equal(invalid.layout?.cardLayout, undefined);
  assert.equal(invalid.dock?.shape, undefined);
  assert.equal(invalid.dock?.itemGap, 0);
});
