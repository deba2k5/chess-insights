'use client';
import { useProfile } from '@/lib/profile';
import { SITE_NAME, type Site } from '@/lib/types';
import Avatar from './Avatar';

export default function ProfileHeader({ site, username }: { site: Site; username: string }) {
  const profile = useProfile(site, username);
  const url = site === 'chesscom' ? `https://www.chess.com/member/${username}` : `https://lichess.org/@/${username}`;
  const details = [
    profile.name && username,
    profile.location,
    profile.joined && `Joined ${new Date(profile.joined).toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}`,
    profile.followers !== undefined && `${profile.followers} follower${profile.followers === 1 ? '' : 's'}`,
  ].filter(Boolean);
  return (
    <div className="profile">
      <Avatar site={site} username={username} size={72} />
      <div className="profile-text">
        <h2>{profile.name ?? username}</h2>
        <span className="muted">{details.join(' · ')}</span>
      </div>
      <div className="row">
        {profile.league && <span className="chip">{profile.league} league</span>}
        <a className="chip" href={url} target="_blank" rel="noreferrer">{SITE_NAME[site]} ↗</a>
      </div>
    </div>
  );
}
