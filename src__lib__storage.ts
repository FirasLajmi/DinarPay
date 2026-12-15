'use client';

import { useEffect, useState } from 'react';
import { supabaseBrowser } from '@/lib/supabase/client';

/** Resolves `storage://bucket/path` references to short-lived signed URLs; passes http(s) URLs through. */
export async function resolveStorageUrl(ref: string | null | undefined, expiresIn = 900): Promise<string | null> {
  if (!ref) return null;
  if (!ref.startsWith('storage://')) return ref;
  const [bucket, ...rest] = ref.slice('storage://'.length).split('/');
  const { data, error } = await supabaseBrowser().storage.from(bucket).createSignedUrl(rest.join('/'), expiresIn);
  return error ? null : data.signedUrl;
}

export function useStorageUrl(ref: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    resolveStorageUrl(ref).then((u) => alive && setUrl(u));
    return () => {
      alive = false;
    };
  }, [ref]);
  return url;
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function validateImage(file: File): string | null {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) return 'Please upload a JPG, PNG or WebP image.';
  if (file.size > MAX_IMAGE_BYTES) return 'Image is too large (max 5 MB).';
  return null;
}

export const fileExt = (file: File) => (file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg');

/** Subtle two-tone chime for incoming messages / new orders. */
export function playChime() {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    const now = ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.08, now + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.32);
    });
    setTimeout(() => ctx.close(), 800);
  } catch {
    /* autoplay blocked: ignore */
  }
}
