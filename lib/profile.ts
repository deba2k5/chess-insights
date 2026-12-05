'use client';
import { useEffect, useState } from 'react';
import type { Site } from './types';

export interface Profile {
  avatar?: string;
  name?: string;
  league?: string;
  location?: string;
  followers?: number;
  /** ms since epoch */
  joined?: number;
}

const cache = new Map<string, Promise<Profile>>();

/** Only Chess.com publishes avatars; Lichess players get initials. */
export function fetchProfile(site: Site, username: string): Promise<Profile> {
  if (site !== 'chesscom') return Promise.resolve({});
  const key = username.toLowerCase();
  let request = cache.get(key);
  if (!request) {
    request = fetch(`https://api.chess.com/pub/player/${encodeURIComponent(key)}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Profile request failed (${res.status})`);
        return res.json();
      })
      .then((p) => ({
        avatar: p.avatar,
        name: p.name,
        league: p.league,
        location: p.location,
        followers: p.followers,
        joined: p.joined ? p.joined * 1000 : undefined,
      }))
      .catch(() => {
        cache.delete(key); // try again next time; initials show meanwhile
        return {};
      });
    cache.set(key, request);
  }
  return request;
}

export function useProfile(site: Site, username: string): Profile {
  const [loaded, setLoaded] = useState<{ key: string; profile: Profile }>();
  const key = `${site}:${username}`;
  useEffect(() => {
    let stale = false;
    fetchProfile(site, username).then((profile) => !stale && setLoaded({ key, profile }));
    return () => {
      stale = true;
    };
  }, [site, username, key]);
  return loaded?.key === key ? loaded.profile : {};
}
