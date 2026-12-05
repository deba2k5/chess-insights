'use client';
import { useState } from 'react';
import { useProfile } from '@/lib/profile';
import type { Site } from '@/lib/types';

export default function Avatar({ site, username, size = 40 }: { site: Site; username: string; size?: number }) {
  const { avatar } = useProfile(site, username);
  const [broken, setBroken] = useState('');
  const style = { width: size, height: size, fontSize: size * 0.4 };
  return avatar && avatar !== broken ? (
    <img className="avatar" style={style} src={avatar} alt="" referrerPolicy="no-referrer" onError={() => setBroken(avatar)} />
  ) : (
    <span className="avatar" style={style} aria-hidden>
      {username.slice(0, 1).toUpperCase()}
    </span>
  );
}
