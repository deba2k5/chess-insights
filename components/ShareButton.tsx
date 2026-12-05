'use client';
import { useEffect, useState } from 'react';

const LINK = 'https://chess-insights-beta.vercel.app';

/**
 * A button that draws a share card in the browser and offers to share, download or copy it,
 * or start a post on X. Nothing leaves the device unless you choose to share it.
 */
export default function ShareButton({
  label = 'Share',
  make,
  text,
  filename,
  className,
}: {
  label?: string;
  make: () => Promise<HTMLCanvasElement>;
  /** Suggested post text; the site link is added. */
  text: string;
  filename: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [image, setImage] = useState<{ url: string; blob: Blob } | null>(null);
  const [note, setNote] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let url = '';
    setImage(null);
    setFailed(false);
    setNote('');
    make()
      .then((canvas) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png')))
      .then((blob) => {
        if (cancelled) return;
        if (!blob) return setFailed(true);
        url = URL.createObjectURL(blob);
        setImage({ url, blob });
      })
      .catch(() => !cancelled && setFailed(true));
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKey);
      if (url) URL.revokeObjectURL(url);
    };
    // make changes identity every render; the card is drawn once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const post = `${text}\n\n${LINK}`;
  const file = image ? new File([image.blob], `${filename}.png`, { type: 'image/png' }) : null;
  const canShareFile = !!file && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [file] });
  const canCopy = typeof window !== 'undefined' && 'ClipboardItem' in window && !!navigator.clipboard?.write;

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [file], text: post });
    } catch {
      // closing the share sheet is not an error worth reporting
    }
  }

  function download() {
    if (!image) return;
    const a = document.createElement('a');
    a.href = image.url;
    a.download = `${filename}.png`;
    a.click();
    setNote('Saved. Attach it to your post.');
  }

  async function copy() {
    if (!image) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image.blob })]);
      setNote('Image copied. Paste it into your post.');
    } catch {
      setNote('Copying images is not supported here. Use Download instead.');
    }
  }

  function postOnX() {
    window.open(`https://x.com/intent/post?text=${encodeURIComponent(post)}`, '_blank', 'noopener');
    setNote('X opened with your text. Attach the image you saved or copied.');
  }

  return (
    <>
      <button type="button" className={`share-btn ${className ?? ''}`} onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v14" />
        </svg>
        {label}
      </button>
      {open && (
        <div className="share-back" onClick={() => setOpen(false)}>
          <div className="share-dialog" role="dialog" aria-modal="true" aria-label="Share card" onClick={(e) => e.stopPropagation()}>
            <div className="share-top">
              <h2>Share card</h2>
              <button className="share-close" onClick={() => setOpen(false)} aria-label="Close">×</button>
            </div>
            <div className="share-preview">
              {image ? <img src={image.url} alt="Share card preview" /> : failed ? <p className="error">Could not draw the card.</p> : <div className="loading" />}
            </div>
            <div className="row share-actions">
              {canShareFile && <button className="primary" onClick={share}>Share…</button>}
              <button className={canShareFile ? '' : 'primary'} onClick={download} disabled={!image}>Download PNG</button>
              {canCopy && <button onClick={copy} disabled={!image}>Copy image</button>}
              <button onClick={postOnX}>Post on X</button>
            </div>
            <p className="muted share-note" aria-live="polite">{note || 'Made in your browser. Nothing is uploaded until you share it.'}</p>
          </div>
        </div>
      )}
    </>
  );
}
