import fs from 'node:fs';
import path from 'node:path';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AskMatchPanel } from '../../frontend/src/components/AskMatchPanel';
import {
  loadOfflineScorecard,
  saveOfflineScorecard
} from '../../frontend/src/lib/offline-scorecard';

describe('Phase 8 PWA Manifest, Icons, Offline Scorecard & Voice Fallback', () => {
  it('ships a valid installable webmanifest with real PNG icon files', () => {
    const pubDir = path.resolve(process.cwd(), 'public');
    const manifestPath = path.join(pubDir, 'manifest.webmanifest');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      name: string;
      display: string;
      start_url: string;
      icons: Array<{ src: string; sizes: string; type: string }>;
    };

    expect(manifest.name).toBe('Krikbuzz Live');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    for (const icon of manifest.icons) {
      const iconPath = path.join(pubDir, icon.src.replace(/^\//, ''));
      expect(fs.existsSync(iconPath)).toBe(true);
      const buf = fs.readFileSync(iconPath);
      // Verify real PNG magic signature
      expect(buf.subarray(0, 4).toString('hex')).toBe('89504e47');
    }

    const sw = fs.readFileSync(path.join(pubDir, 'sw.js'), 'utf8');
    expect(sw).toContain('/api/auth');
    expect(sw).toContain('/api/admin');
    expect(sw).toContain("addEventListener('push'");
  });

  it('persists and restores only public scorecard snapshots offline', () => {
    saveOfflineScorecard({
      matchId: 'demo',
      cycleNumber: 5,
      lastSeq: 42,
      syncedAt: '2026-12-21T14:00:00.000Z',
      match: null,
      scorecard: {
        matchId: 'demo',
        title: 'Deccan Volt vs Coastal Titans',
        isSimulated: true,
        formatLabel: 'Simulated 5-Over Showcase',
        status: 'live',
        currentSeq: 42,
        cycleNumber: 5,
        targetRuns: null,
        resultText: null,
        innings: []
      }
    });

    const restored = loadOfflineScorecard('demo');
    expect(restored?.lastSeq).toBe(42);
    expect(restored?.cycleNumber).toBe(5);
    expect((restored as unknown as Record<string, unknown>).token).toBeUndefined();
    expect(loadOfflineScorecard('other-match')).toBeNull();
  });

  it('shows honest voice fallback text when SpeechRecognition is unsupported', () => {
    render(<AskMatchPanel matchId="demo" />);
    expect(
      screen.getByText(/Voice input unavailable in this browser; text input is active/i)
    ).toBeInTheDocument();
  });
});
