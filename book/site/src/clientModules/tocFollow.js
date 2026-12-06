// Keeps the active entry of the contents column in view while the reader scrolls.
// Docusaurus already marks the heading being read (.table-of-contents__link--active);
// on the one-page book (/read) the column is long, so it scrolls itself to follow.
import ExecutionEnvironment from '@docusaurus/ExecutionEnvironment';

let last = null;
let queued = false;

function follow() {
  queued = false;
  const box = document.querySelector('.theme-doc-toc-desktop');
  const active = box?.querySelector('.table-of-contents__link--active');
  if (!box || !active || active === last) return;
  last = active;
  active.setAttribute('aria-current', 'location');
  box.querySelectorAll('[aria-current="location"]').forEach((a) => a !== active && a.removeAttribute('aria-current'));
  const b = box.getBoundingClientRect();
  const a = active.getBoundingClientRect();
  if (a.top < b.top + 40 || a.bottom > b.bottom - 40) {
    box.scrollTo({top: box.scrollTop + (a.top - b.top) - b.height / 3, behavior: 'smooth'});
  }
}

if (ExecutionEnvironment.canUseDOM) {
  window.addEventListener(
    'scroll',
    () => {
      if (!queued) {
        queued = true;
        // after the theme's own scroll handler has moved the active class
        setTimeout(() => requestAnimationFrame(follow), 60);
      }
    },
    {passive: true},
  );
}

export function onRouteDidUpdate() {
  last = null;
  setTimeout(follow, 300);
}
