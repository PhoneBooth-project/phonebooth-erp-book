import React, {useCallback, useEffect, useMemo, useState} from 'react';
import Link from '@docusaurus/Link';
import useBaseUrl from '@docusaurus/useBaseUrl';
import data from './data.json';
import styles from './styles.module.css';

// The home page in pictures: every chapter as a row of real app screens (build/make-gallery.py writes data.json).
// A picture opens a pop-up viewer: ← → (or the side buttons, or a swipe) step through every picture of the book,
// Esc or a click on the dark backdrop closes it, and "อ่านบทนี้" goes to the picture's chapter.
// The same viewer opens every picture in the chapters too (DocImages, theme/MDXContent): one look on every page.
const ALL = data.flatMap((ch) => ch.items.map((it) => ({...it, chapter: ch.chapter, title: ch.title, to: ch.to})));
const INDEX = new Map(ALL.map((it, i) => [it.src, i]));

// items: [{full, cap, label?, to?}] — full = the big picture's URL, label = the text before the caption,
// to = a "อ่านบทนี้" link (left out on a chapter page: the reader is already there)
export function Viewer({items, at, setAt}) {
  const it = items[at];
  const n = items.length;
  const step = useCallback((d) => setAt((i) => (i + d + n) % n), [setAt, n]);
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
      new Image().src = items[(at + d + n) % n].full;
    });
  }, [at, items, n]);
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
      {n > 1 && <button type="button" className={`${styles.nav} ${styles.prev}`} onClick={() => step(-1)} aria-label="ภาพก่อนหน้า">‹</button>}
      <figure className={styles.figure}>
        <img src={it.full} alt={it.cap} />
        <figcaption>
          <span className={styles.count}>
            {at + 1} / {n}
            {it.label ? ` · ${it.label}` : ''}
          </span>
          {it.cap && <span className={styles.cap}>{it.cap}</span>}
          {it.to && (
            <Link to={it.to} className={styles.go} onClick={close}>
              อ่านบทนี้ →
            </Link>
          )}
        </figcaption>
      </figure>
      {n > 1 && <button type="button" className={`${styles.nav} ${styles.next}`} onClick={() => step(1)} aria-label="ภาพถัดไป">›</button>}
    </div>
  );
}

export default function Gallery() {
  const base = useBaseUrl('/');
  const [at, setAt] = useState(null);
  const items = useMemo(() => ALL.map((it) => ({full: base + it.big, cap: it.cap, label: `บท ${it.chapter} ${it.title}`, to: it.to})), [base]);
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
      {at !== null && <Viewer items={items} at={at} setAt={setAt} />}
    </section>
  );
}
