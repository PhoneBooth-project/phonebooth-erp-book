import React, {useCallback, useEffect, useState} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import data from './data.json';
import styles from './styles.module.css';

// The home page in pictures: every chapter as a row of real app screens (build/make-gallery.py writes data.json).
// A picture opens a pop-up viewer: ← → (or the side buttons, or a swipe) step through every picture of the book,
// Esc or a click on the dark backdrop closes it, and "อ่านบทนี้" goes to the picture's chapter.
const ALL = data.flatMap((ch) => ch.items.map((it) => ({...it, chapter: ch.chapter, title: ch.title, to: ch.to})));
const INDEX = new Map(ALL.map((it, i) => [it.src, i]));

function Viewer({at, setAt}) {
  const base = useBaseUrl('/');
  const it = ALL[at];
  const step = useCallback((d) => setAt((i) => (i + d + ALL.length) % ALL.length), [setAt]);
  const close = useCallback(() => setAt(null), [setAt]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [step, close]);
  // preload the neighbours so the next step shows at once
  useEffect(() => {
    [1, -1].forEach((d) => {
      const n = ALL[(at + d + ALL.length) % ALL.length];
      new Image().src = base + n.big;
    });
  }, [at, base]);
  let x0 = null;
  return (
    <div
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={it.cap}
      onClick={(e) => e.target === e.currentTarget && close()}
      onTouchStart={(e) => (x0 = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        if (x0 === null) return;
        const dx = e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1);
        x0 = null;
      }}>
      <button type="button" className={styles.close} onClick={close} aria-label="ปิด">×</button>
      <button type="button" className={`${styles.nav} ${styles.prev}`} onClick={() => step(-1)} aria-label="ภาพก่อนหน้า">‹</button>
      <figure className={styles.figure}>
        <img src={base + it.big} alt={it.cap} />
        <figcaption>
          <span className={styles.count}>
            {at + 1} / {ALL.length} · บท {it.chapter} {it.title}
          </span>
          <span className={styles.cap}>{it.cap}</span>
          <Link to={it.to} className={styles.go} onClick={close}>
            อ่านบทนี้ →
          </Link>
        </figcaption>
      </figure>
      <button type="button" className={`${styles.nav} ${styles.next}`} onClick={() => step(1)} aria-label="ภาพถัดไป">›</button>
    </div>
  );
}

export default function Gallery() {
  const base = useBaseUrl('/');
  const [at, setAt] = useState(null);
  return (
    <section className={styles.gallery} aria-label="ภาพทุกบท">
      {data.map((ch) => (
        <div key={ch.chapter} className={styles.chapter}>
          <Link to={ch.to} className={styles.head}>
            <b>{ch.chapter}</b> {ch.title} <small>{ch.items.length} ภาพ</small>
          </Link>
          <div className={styles.grid}>
            {ch.items.map((it) => (
              <button type="button" key={it.src} className={styles.shot} onClick={() => setAt(INDEX.get(it.src))}>
                <img src={base + it.src} alt={it.cap} loading="lazy" decoding="async" />
                <span className={styles.label}>
                  <span>{it.cap}</span>
                </span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {at !== null && <Viewer at={at} setAt={setAt} />}
    </section>
  );
}
