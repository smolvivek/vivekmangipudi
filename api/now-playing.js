// Vercel serverless function: latest track for Last.fm user "bumvee".
// 1. Official API first (needs LASTFM_API_KEY, and since 1 Dec 2026 the key's owner must have Last.fm Pro, else error 33).
// 2. Otherwise the public profile page via ./_lastfm-unofficial.js (https://github.com/smolvivek/lastfm-unofficial).
import { getNowPlaying } from './_lastfm-unofficial.js';

const USER = process.env.LASTFM_USER || 'bumvee';
let officialOffUntil = 0; // after a "Pro required" answer, skip the official call for a while on this instance

async function official() {
  const key = process.env.LASTFM_API_KEY;
  if (!key || Date.now() < officialOffUntil) return null;
  const url = `https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=${encodeURIComponent(USER)}&api_key=${key}&format=json&limit=1`;
  const d = await (await fetch(url)).json();
  if (d?.error) { if (d.error === 33 || d.error === 10 || d.error === 26) officialOffUntil = Date.now() + 3600e3; return null; }
  const t = d?.recenttracks?.track?.[0];
  if (!t) return null;
  return { playing: t['@attr']?.nowplaying === 'true', track: t.name, artist: t.artist?.['#text'] || '', url: t.url, source: 'lastfm-api' };
}

async function unofficial() {
  const t = await getNowPlaying(USER, { cacheMs: 10000, userAgent: 'vivekmangipudi.vercel.app now-playing (+https://github.com/smolvivek/lastfm-unofficial)' });
  if (!t) return null;
  return { playing: t.playing, track: t.name, artist: t.artist, url: t.url, source: 'lastfm-public-page' };
}

export default async function handler(req, res) {
  let out = null, lastError = null, lastStatus = null;
  try { out = await official(); } catch (e) { lastError = 'api'; }
  if (!out) { try { out = await unofficial(); } catch (e) { lastError = e?.code || 'unofficial'; lastStatus = e?.status ?? null; } }
  if (!out) return res.status(lastError ? 502 : 404).json({ error: lastError || 'no tracks', ...(lastStatus ? { status: lastStatus } : {}) });
  res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
  return res.status(200).json(out);
}
