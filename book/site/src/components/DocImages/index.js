import React, {useEffect, useRef, useState} from 'react';
import {useLocation} from '@docusaurus/router';
import {Viewer} from '@site/src/components/Gallery';

// Every picture inside a chapter opens the same pop-up viewer as the home gallery (Nat 2026-12-07:
// "ทุกรูปที่อยู่ใน Docs ... คลิกแล้วดูรูปใหญ่เป็น pop up ... ให้มันเหมือนกันทุกหน้า").
// ← → step through the pictures of this page, Esc or the backdrop closes. The caption is the
// picture's alt text (the book's own caption line). Works on the one-page book (/read) too.
export default function DocImages({children}) {
  const box = useRef(null);
  const {pathname} = useLocation();
  const [items, setItems] = useState([]);
  const [at, setAt] = useState(null);
  useEffect(() => {
    const imgs = Array.from(box.current?.querySelectorAll('.markdown img') ?? []).filter((img) => !img.closest('a'));
    setItems(imgs.map((img) => ({full: img.currentSrc || img.src, cap: img.alt || ''})));
    const handlers = imgs.map((img, i) => {
      img.classList.add('zoomable');
      img.setAttribute('tabindex', '0');
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', `ดูภาพใหญ่: ${img.alt || 'ภาพ'}`);
      const open = () => setAt(i);
      const key = (e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open());
      img.addEventListener('click', open);
      img.addEventListener('keydown', key);
      return () => {
        img.removeEventListener('click', open);
        img.removeEventListener('keydown', key);
      };
    });
    setAt(null);
    return () => handlers.forEach((off) => off());
  }, [pathname]);
  return (
    <div ref={box}>
      {children}
      {at !== null && items[at] && <Viewer items={items} at={at} setAt={setAt} />}
    </div>
  );
}
