// A 3D copy of the printed book on the home page (three.js), instead of a flat cover.
// Front = page 1 of book.pdf (static/img/cover.jpg), plus a spine and page edges drawn on canvases.
// Turns slowly; drag to turn it yourself; holds a still 3/4 view under prefers-reduced-motion.
// Client-only (three needs a canvas): wrapped in <BrowserOnly> by the caller.
import React, {useEffect, useRef} from 'react';
import * as THREE from 'three';

const W = 2.1, H = 2.97, D = 0.34;          // A4 proportions, ~350 pages thick

function canvasTexture(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export default function Book3D({cover, spineTitle, spineSub, label}) {
  const host = useRef(null);
  useEffect(() => {
    const el = host.current;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true});
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
    camera.position.set(0, 0.1, 8.2);

    scene.add(new THREE.AmbientLight(0xffffff, 1.4));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(3, 4, 6);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xf66b71, 0.9);   // Phone Booth crimson, from behind
    rim.position.set(-5, 2, -4);
    scene.add(rim);

    const front = new THREE.TextureLoader().load(cover);
    front.colorSpace = THREE.SRGBColorSpace;
    front.anisotropy = 8;
    const spine = canvasTexture(128, 1024, (g, w, h) => {
      g.fillStyle = '#7a0f1e'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#f3d5b0'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
      g.save(); g.translate(w / 2, h / 2); g.rotate(Math.PI / 2);
      g.fillStyle = '#f5f2ee'; g.font = 'bold 54px "IBM Plex Sans Thai", "Laksaman", sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(spineTitle, 0, -14);
      g.fillStyle = '#f3d5b0'; g.font = '28px "IBM Plex Sans Thai", sans-serif'; g.fillText(spineSub, 0, 30);
      g.restore();
    });
    const pages = canvasTexture(64, 1024, (g, w, h) => {
      g.fillStyle = '#efe9df'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 2) { g.fillStyle = x % 4 ? '#ddd5c8' : '#f6f1e8'; g.fillRect(x, 0, 1, h); }
    });
    const pagesH = canvasTexture(1024, 64, (g, w, h) => {
      g.fillStyle = '#efe9df'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) { g.fillStyle = y % 4 ? '#ddd5c8' : '#f6f1e8'; g.fillRect(0, y, w, 1); }
    });
    const back = new THREE.MeshStandardMaterial({color: 0x7a0f1e, roughness: 0.55});
    const mats = [
      new THREE.MeshStandardMaterial({map: pages, roughness: 0.9}),   // +x: fore edge
      new THREE.MeshStandardMaterial({map: spine, roughness: 0.5}),   // -x: spine
      new THREE.MeshStandardMaterial({map: pagesH, roughness: 0.9}),  // +y: top
      new THREE.MeshStandardMaterial({map: pagesH, roughness: 0.9}),  // -y: bottom
      new THREE.MeshStandardMaterial({map: front, roughness: 0.38, metalness: 0.05}), // +z: cover
      back,                                                            // -z: back
    ];
    const book = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), mats);
    scene.add(book);
    // soft contact shadow
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(1.35, 48),
      new THREE.MeshBasicMaterial({color: 0x000000, transparent: true, opacity: 0.28}));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = -H / 2 - 0.08; shadow.scale.set(1, 0.42, 1);
    scene.add(shadow);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(el);

    // drag to turn
    let dragging = false, lastX = 0, vel = 0, yaw = -0.5, pitch = 0.06;
    const down = (e) => { dragging = true; lastX = e.clientX; el.setPointerCapture?.(e.pointerId); };
    const move = (e) => { if (!dragging) return; const dx = e.clientX - lastX; lastX = e.clientX; yaw += dx * 0.01; vel = dx * 0.01; };
    const up = () => { dragging = false; };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);

    let raf = 0, t0 = performance.now();
    const tick = (t) => {
      const dt = Math.min(0.05, (t - t0) / 1000); t0 = t;
      if (!dragging && !reduce) { vel *= 0.94; yaw += vel + dt * 0.35; }
      book.rotation.set(pitch + Math.sin(t / 2600) * (reduce ? 0 : 0.03), yaw, 0);
      book.position.y = reduce ? 0 : Math.sin(t / 1400) * 0.05;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf); ro.disconnect();
      el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      renderer.dispose(); el.removeChild(renderer.domElement);
    };
  }, [cover, spineTitle, spineSub]);

  return <div ref={host} role="img" aria-label={label} style={{width: '100%', height: '100%', cursor: 'grab', touchAction: 'pan-y'}} />;
}
