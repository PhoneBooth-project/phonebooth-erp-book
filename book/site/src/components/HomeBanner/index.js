import React from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import BrowserOnly from '@docusaurus/BrowserOnly';
import useBaseUrl from '@docusaurus/useBaseUrl';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import {useDocsSidebar} from '@docusaurus/plugin-content-docs/client';
import styles from './styles.module.css';
// The PDF comes straight from the book directory (build/make-pdf.sh), so the site keeps no copy of it.
import pdfUrl from '@site/../book.pdf';
// The picture edition (build/make-visual.py): one real app screen per page.
import visualUrl from '@site/../visual.pdf';

// The chapter list is read from the live sidebar (sidebars.js): one source for both.
// Categories become parts; a chapter's one-line note is its customProps.note (optional).
// A flat sidebar (no categories) becomes one untitled part.
function useParts(home) {
  const items = useDocsSidebar()?.items ?? [];
  const links = (list) =>
    list
      .filter((item) => item.type === 'link' && item.href !== home)
      .map((item) => ({to: item.href, label: item.label, note: item.customProps?.note}));
  const categories = items.filter((item) => item.type === 'category');
  if (categories.length === 0) {
    const flat = links(items);
    return flat.length ? [{title: '', chapters: flat}] : [];
  }
  return categories.map((cat) => ({title: cat.label, chapters: links(cat.items)}));
}

export default function HomeBanner() {
  const {siteConfig} = useDocusaurusContext();
  const {proofLine, pdfName, readLabel, pdfLabel, visualLabel, tocLabel} = siteConfig.customFields;
  const parts = useParts(useBaseUrl('/'));
  const first = parts[0]?.chapters[0];
  const coverUrl = useBaseUrl('/img/cover.jpg');
  return (
    <>
      <header className={clsx('hero', styles.heroBanner)}>
        <div className={clsx('container', styles.heroGrid)}>
          {/* the book in 3D (three.js); the flat cover until the script loads */}
          <div className={styles.book3d}>
            <BrowserOnly fallback={<img src={coverUrl} alt={siteConfig.title} className={styles.coverFallback} />}>
              {() => {
                const Book3D = require('@site/src/components/Book3D').default;
                return <Book3D cover={coverUrl} spineTitle={siteConfig.title} spineSub="erp Oracle · 2026-12-06" label={`ปกหนังสือ ${siteConfig.title} แบบ 3 มิติ หมุนได้`} />;
              }}
            </BrowserOnly>
          </div>
          <div className={styles.heroText}>
          {/* Not a heading: the page's one h1 is the preface's own title below. */}
          <p className={clsx('hero__title', styles.coverTitle)}>{siteConfig.title}</p>
          <p className="hero__subtitle">{siteConfig.tagline}</p>
          <div className={styles.buttons}>
            {first && (
              <Link className={clsx('button button--lg', styles.ctaRead)} to={first.to}>
                {readLabel}
              </Link>
            )}
            <a className={clsx('button button--lg', styles.ctaPdf || styles.ctaRead)} href={pdfUrl} download="Phone-Booth-บน-Odoo-2026-12-06.pdf">
              {pdfLabel}
            </a>
            {visualLabel && (
              <a className={clsx('button button--lg', styles.ctaPdf || styles.ctaRead)} href={visualUrl} download="Phone-Booth-บน-Odoo-ฉบับภาพ-2026-12-07.pdf">
                {visualLabel}
              </a>
            )}
          </div>
          {proofLine && <p className={styles.proofLine}>{proofLine}</p>}
          </div>
        </div>
      </header>
      {parts.length > 0 && (
        <nav className={styles.parts} aria-label={tocLabel}>
          {parts.map((part) => (
            <div key={part.title || 'chapters'} className={styles.part}>
              {part.title && <p className={styles.partTitle}>{part.title}</p>}
              <ul className={styles.chapters}>
                {part.chapters.map((c) => (
                  <li key={c.to}>
                    <Link to={c.to}>{c.label}</Link>
                    {c.note && <span>{c.note}</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      )}
    </>
  );
}
