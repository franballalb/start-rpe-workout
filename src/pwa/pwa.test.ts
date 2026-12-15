import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { isIosSafari, validateWebManifest } from './registerPwa.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  const signature = buf.subarray(0, 8);
  assert.deepEqual(
    signature,
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    `${filePath} must be a valid PNG file`,
  );
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('Phase 5 PWA Manifest, Icons, Service Worker & Offline Readiness', () => {
  it('has a valid manifest.webmanifest with standalone mode, shortcuts, and all icon assets on disk', () => {
    const manifestPath = path.join(PUBLIC_DIR, 'manifest.webmanifest');
    assert.equal(fs.existsSync(manifestPath), true);

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const validation = validateWebManifest(manifest);
    assert.equal(validation.valid, true, validation.errors.join('; '));
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.theme_color, '#101010');
    assert.equal(manifest.background_color, '#000000');
    assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 3);

    for (const icon of manifest.icons as Array<{ src: string; sizes: string; type: string }>) {
      const resolved = path.join(PUBLIC_DIR, icon.src.replace(/^\.\//, ''));
      assert.equal(fs.existsSync(resolved), true, `Missing icon asset: ${icon.src}`);

      if (icon.type === 'image/png') {
        const { width, height } = readPngDimensions(resolved);
        const [expW, expH] = icon.sizes.split('x').map(Number);
        assert.equal(width, expW);
        assert.equal(height, expH);
      } else if (icon.type === 'image/svg+xml') {
        const svg = fs.readFileSync(resolved, 'utf8');
        assert.ok(svg.includes('<svg'));
      }
    }

    // Verify Apple Touch Icon (180x180)
    const appleIconPath = path.join(PUBLIC_DIR, 'icons/apple-touch-icon.png');
    assert.deepEqual(readPngDimensions(appleIconPath), { width: 180, height: 180 });
  });

  it('provides a Service Worker with precache, offline navigation fallback, and SKIP_WAITING update flow', () => {
    const swPath = path.join(PUBLIC_DIR, 'sw.js');
    assert.equal(fs.existsSync(swPath), true);

    const sw = fs.readFileSync(swPath, 'utf8');
    assert.ok(sw.includes("addEventListener('install'"));
    assert.ok(sw.includes("addEventListener('activate'"));
    assert.ok(sw.includes("addEventListener('fetch'"));
    assert.ok(sw.includes('SKIP_WAITING'));
    assert.ok(sw.includes('./offline.html'));
    assert.ok(sw.includes('./manifest.webmanifest'));

    // Every precached static file inside public/ must exist
    for (const rel of [
      'offline.html',
      'manifest.webmanifest',
      'icons/icon.svg',
      'icons/icon-192.png',
      'icons/icon-512.png',
      'icons/icon-maskable-512.png',
      'icons/apple-touch-icon.png',
    ]) {
      assert.equal(fs.existsSync(path.join(PUBLIC_DIR, rel)), true, `Missing precache asset ${rel}`);
    }
  });

  it('wires PWA manifest, apple-touch-icon, and standalone meta tags in index.html', () => {
    const html = fs.readFileSync(path.join(ROOT_DIR, 'index.html'), 'utf8');
    assert.ok(html.includes('rel="manifest"'));
    assert.ok(html.includes('manifest.webmanifest'));
    assert.ok(html.includes('rel="apple-touch-icon"'));
    assert.ok(html.includes('apple-mobile-web-app-capable'));
    assert.ok(html.includes('name="theme-color"'));
  });

  it('detects iOS Safari correctly and rejects incomplete manifests in validateWebManifest', () => {
    const iosSafariUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const iosChromeUa =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1';
    assert.equal(isIosSafari(iosSafariUa), true);
    assert.equal(isIosSafari(iosChromeUa), false);

    const bad = validateWebManifest({ name: '', display: 'browser', icons: [] });
    assert.equal(bad.valid, false);
    assert.ok(bad.errors.length >= 4);
  });
});
