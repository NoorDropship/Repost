const roundedRect = (ctx, x, y, width, height, radius) => {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

const drawImageCover = (ctx, image, x, y, width, height) => {
  if (!image.width || !image.height) return;
  const scale = Math.max(width / image.width, height / image.height);
  const sourceWidth = width / scale;
  const sourceHeight = height / scale;
  const sourceX = (image.width - sourceWidth) / 2;
  const sourceY = (image.height - sourceHeight) / 2;
  ctx.drawImage(image, sourceX, sourceY, sourceWidth, sourceHeight, x, y, width, height);
};

const drawStorefrontScreen = (ctx, width, height, images) => {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#f3f4f6';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#e5e7eb';
  ctx.fillRect(0, 0, width, 64);
  ctx.fillStyle = '#9ca3af';
  [26, 46, 66].forEach(x => {
    ctx.beginPath();
    ctx.arc(x, 32, 7, 0, Math.PI * 2);
    ctx.fill();
  });
  roundedRect(ctx, 92, 14, width - 124, 36, 18);
  ctx.fillStyle = '#f9fafb';
  ctx.fill();
  ctx.strokeStyle = '#d1d5db';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 2;
  ctx.strokeRect(116, 27, 10, 12);
  ctx.beginPath();
  ctx.arc(121, 27, 5, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = '#4b5563';
  ctx.font = '600 17px Inter, Arial, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText('rimonshop.dokkanio.com', 140, 33);
  const avatar = ctx.createLinearGradient(32, 84, 76, 128);
  avatar.addColorStop(0, '#4d8bff');
  avatar.addColorStop(1, '#2d5fe0');
  ctx.fillStyle = avatar;
  ctx.beginPath();
  ctx.arc(54, 108, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 22px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('R', 54, 109);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0f172a';
  ctx.font = '700 23px Inter, Arial, sans-serif';
  ctx.fillText("Rima's Store", 92, 109);
  roundedRect(ctx, 236, 94, 58, 28, 14);
  ctx.fillStyle = '#ecfdf5';
  ctx.fill();
  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#059669';
  ctx.font = '800 13px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Open', 265, 109);
  ctx.textAlign = 'left';
  const margin = 32;
  const gap = 16;
  const cardWidth = (width - margin * 2 - gap * 2) / 3;
  const cardY = 154;
  const cardHeight = 292;
  const names = ['COSRX Essence', 'BOJ SPF50+', 'Cica Cream'];
  const prices = ['৳1,950', '৳1,200', '৳890'];
  const placeholders = ['#e0f2fe', '#fef3c7', '#ede9fe'];
  for (let index = 0; index < 3; index += 1) {
    const x = margin + index * (cardWidth + gap);
    roundedRect(ctx, x, cardY, cardWidth, cardHeight, 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.save();
    roundedRect(ctx, x + 8, cardY + 8, cardWidth - 16, 174, 10);
    ctx.clip();
    if (images[index]) {
      drawImageCover(ctx, images[index], x + 8, cardY + 8, cardWidth - 16, 174);
    } else {
      const placeholder = ctx.createLinearGradient(x, cardY, x + cardWidth, cardY + 174);
      placeholder.addColorStop(0, placeholders[index]);
      placeholder.addColorStop(1, '#f8fafc');
      ctx.fillStyle = placeholder;
      ctx.fillRect(x + 8, cardY + 8, cardWidth - 16, 174);
      ctx.fillStyle = 'rgba(100, 116, 139, 0.28)';
      ctx.beginPath();
      ctx.arc(x + cardWidth / 2, cardY + 95, 42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#0f172a';
    ctx.font = '700 15px Inter, Arial, sans-serif';
    ctx.fillText(names[index], x + 14, cardY + 207);
    ctx.fillStyle = '#2d5fe0';
    ctx.font = '800 15px Inter, Arial, sans-serif';
    ctx.fillText(prices[index], x + 14, cardY + 235);
  }
  const toastY = height - 88;
  roundedRect(ctx, 32, toastY, width - 64, 64, 16);
  const toast = ctx.createLinearGradient(32, toastY, width - 32, toastY + 64);
  toast.addColorStop(0, '#047857');
  toast.addColorStop(1, '#059669');
  ctx.fillStyle = toast;
  ctx.fill();
  ctx.fillStyle = '#34d399';
  ctx.beginPath();
  ctx.arc(62, toastY + 32, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#064e3b';
  ctx.font = '900 17px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('✓', 62, toastY + 33);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ecfdf5';
  ctx.font = '700 16px Inter, Arial, sans-serif';
  ctx.fillText('COD order confirmed', 88, toastY + 25);
  ctx.fillStyle = '#a7f3d0';
  ctx.font = '500 13px Inter, Arial, sans-serif';
  ctx.fillText('৳890 • order confirmed', 88, toastY + 46);
};

const init = async () => {
  const host = document.getElementById('heroThreeModel');
  const hero = host?.closest('.gradient-ascii-hero');
  if (!host || !hero) return;
  let THREE;
  try {
    THREE = await import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js');
  } catch {
    return;
  }
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  } catch {
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  const canvas = renderer.domElement;
  canvas.className = 'hero-three-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 1.25, 7);
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const environment = new THREE.Scene();
  environment.background = new THREE.Color(0x111827);
  environment.add(new THREE.Mesh(
    new THREE.BoxGeometry(14, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0x1e293b, side: THREE.BackSide })
  ));
  const addEnvironmentPanel = (color, position, width, height) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide })
    );
    mesh.position.set(...position);
    mesh.lookAt(0, 0, 0);
    environment.add(mesh);
  };
  addEnvironmentPanel(0xffffff, [4, 4, 3], 5, 5);
  addEnvironmentPanel(0xdbeafe, [-4, 2, 2], 4, 6);
  addEnvironmentPanel(0xffffff, [0, 5, -3], 4, 3);
  addEnvironmentPanel(0x93c5fd, [0, -4, 4], 6, 3);
  const environmentTarget = pmrem.fromScene(environment, 0.04);
  scene.environment = environmentTarget.texture;
  pmrem.dispose();
  environment.traverse(object => {
    if (!object.isMesh) return;
    object.geometry.dispose();
    object.material.dispose();
  });

  scene.add(new THREE.HemisphereLight(0xf0f9ff, 0x475569, 0.9));
  const keyLight = new THREE.DirectionalLight(0xffffff, 3.8);
  keyLight.position.set(4, 6, 5);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xbfdbfe, 1.6);
  fillLight.position.set(-4, 3, 4);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 2.6);
  rimLight.position.set(-4, 4, -4);
  scene.add(rimLight);

  const laptop = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.68, roughness: 0.22 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.55, roughness: 0.3 });
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 1024;
  screenCanvas.height = 600;
  const screenContext = screenCanvas.getContext('2d');
  let screenTexture = null;
  if (screenContext) {
    const screenImages = [];
    const paintScreen = () => {
      drawStorefrontScreen(screenContext, screenCanvas.width, screenCanvas.height, screenImages);
      if (screenTexture) screenTexture.needsUpdate = true;
    };
    screenTexture = new THREE.CanvasTexture(screenCanvas);
    screenTexture.colorSpace = THREE.SRGBColorSpace;
    screenTexture.anisotropy = 4;
    paintScreen();
    if (typeof Image !== 'undefined') {
      [
        './products/cosrx-snail-96-essence.jpeg',
        './products/boj-relief-sun-spf50.jpeg',
        './products/somebymi-cica-cream.jpeg'
      ].forEach((source, index) => {
        const image = new Image();
        image.onload = () => {
          screenImages[index] = image;
          paintScreen();
        };
        image.src = source;
      });
    }
  }
  const screenMaterial = screenTexture
    ? new THREE.MeshBasicMaterial({ map: screenTexture, toneMapped: false })
    : new THREE.MeshStandardMaterial({ color: 0xf3f4f6, metalness: 0.05, roughness: 0.4 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 2.3), metal);
  base.position.set(0, -0.78, 0);
  laptop.add(base);
  const keyboard = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.045, 1.35), darkMetal);
  keyboard.position.set(0, -0.66, 0.25);
  laptop.add(keyboard);
  const keyGeometry = new THREE.BoxGeometry(0.22, 0.035, 0.18);
  const keyMaterial = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.35, roughness: 0.4 });
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 10; column += 1) {
      const keyCap = new THREE.Mesh(keyGeometry, keyMaterial);
      keyCap.position.set((column - 4.5) * 0.29, -0.625, -0.25 + row * 0.25);
      laptop.add(keyCap);
    }
  }
  const trackpad = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.025, 0.55), darkMetal);
  trackpad.position.set(0, -0.625, 0.78);
  laptop.add(trackpad);

  const screen = new THREE.Group();
  screen.position.set(0, 0.42, -0.88);
  screen.rotation.x = -0.08;
  laptop.add(screen);
  screen.add(new THREE.Mesh(new THREE.BoxGeometry(3.6, 2.25, 0.14), metal));
  const display = new THREE.Mesh(new THREE.PlaneGeometry(3.28, 1.93), screenMaterial);
  display.position.z = 0.076;
  screen.add(display);
  laptop.rotation.set(-0.12, -0.35, 0.04);
  scene.add(laptop);

  let width = 1;
  let height = 1;
  let raf = 0;
  let visible = true;
  let last = 0;
  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;
  const render = now => {
    raf = 0;
    if (!visible || document.hidden) return;
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
    last = now;
    const follow = 1 - Math.exp(-dt * 6);
    currentX += (targetX - currentX) * follow;
    currentY += (targetY - currentY) * follow;
    if (!reduce) {
      laptop.rotation.y = -0.35 + currentX * 0.28 + Math.sin(now * 0.00035) * 0.04;
      laptop.rotation.x = -0.12 + currentY * 0.12;
    }
    camera.position.x = currentX * 0.22;
    camera.position.y = 1.25 + currentY * 0.12;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    hero.classList.add('hero-three-ready');
    if (!reduce) raf = requestAnimationFrame(render);
  };
  function wake() {
    if (!raf && visible && !document.hidden) raf = requestAnimationFrame(render);
  }
  const resize = () => {
    width = Math.max(1, host.clientWidth);
    height = Math.max(1, host.clientHeight);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    wake();
  };
  const onPointerMove = event => {
    const rect = hero.getBoundingClientRect();
    targetX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    targetY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    wake();
  };
  const onPointerLeave = () => {
    targetX = 0;
    targetY = 0;
    wake();
  };
  const onVisibility = () => {
    last = 0;
    wake();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  const intersection = new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting);
    if (visible) {
      last = 0;
      wake();
    }
  });
  intersection.observe(host);
  hero.addEventListener('pointermove', onPointerMove, { passive: true });
  hero.addEventListener('pointerleave', onPointerLeave);
  document.addEventListener('visibilitychange', onVisibility);
  resize();
  wake();
  window.addEventListener('pagehide', () => {
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    intersection.disconnect();
    hero.removeEventListener('pointermove', onPointerMove);
    hero.removeEventListener('pointerleave', onPointerLeave);
    document.removeEventListener('visibilitychange', onVisibility);
    if (screenTexture) screenTexture.dispose();
    environmentTarget.dispose();
    renderer.dispose();
  }, { once: true });
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
