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
  renderer.toneMappingExposure = 1.15;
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
  environment.background = new THREE.Color(0x020617);
  environment.add(new THREE.Mesh(
    new THREE.BoxGeometry(14, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.BackSide })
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
  addEnvironmentPanel(0x7dd3fc, [4, 4, 3], 4, 4);
  addEnvironmentPanel(0x2563eb, [-4, 2, 2], 3, 5);
  addEnvironmentPanel(0xffffff, [0, 5, -3], 3, 2);
  addEnvironmentPanel(0x38bdf8, [0, -4, 4], 5, 2);
  const environmentTarget = pmrem.fromScene(environment, 0.04);
  scene.environment = environmentTarget.texture;
  pmrem.dispose();
  environment.traverse(object => {
    if (!object.isMesh) return;
    object.geometry.dispose();
    object.material.dispose();
  });

  scene.add(new THREE.AmbientLight(0x93c5fd, 0.45));
  const keyLight = new THREE.DirectionalLight(0xe0f2fe, 3.2);
  keyLight.position.set(4, 6, 5);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x2563eb, 2.4);
  rimLight.position.set(-4, 2, -3);
  scene.add(rimLight);

  const laptop = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x9ca3af, metalness: 0.78, roughness: 0.26 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.65, roughness: 0.32 });
  const screenMaterial = new THREE.MeshStandardMaterial({
    color: 0x0b1220,
    metalness: 0.35,
    roughness: 0.25,
    emissive: 0x0c4a6e,
    emissiveIntensity: 0.3
  });
  const base = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.16, 2.3), metal);
  base.position.set(0, -0.78, 0);
  laptop.add(base);
  const keyboard = new THREE.Mesh(new THREE.BoxGeometry(3.15, 0.045, 1.35), darkMetal);
  keyboard.position.set(0, -0.66, 0.25);
  laptop.add(keyboard);
  const keyGeometry = new THREE.BoxGeometry(0.22, 0.035, 0.18);
  const keyMaterial = new THREE.MeshStandardMaterial({ color: 0x374151, metalness: 0.4, roughness: 0.45 });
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
  const addScreenPanel = (width, height, x, y, color, opacity = 1) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity })
    );
    mesh.position.set(x, y, 0.079);
    screen.add(mesh);
  };
  addScreenPanel(3.28, 0.16, 0, 0.88, 0x1e293b);
  addScreenPanel(0.18, 0.18, -1.42, 0.88, 0xf87171);
  addScreenPanel(0.18, 0.18, -1.18, 0.88, 0xfcd34d);
  addScreenPanel(0.18, 0.18, -0.94, 0.88, 0x86efac);
  addScreenPanel(1.0, 0.22, -0.95, 0.58, 0x7dd3fc);
  addScreenPanel(1.0, 0.22, 0.15, 0.58, 0x38bdf8);
  addScreenPanel(1.0, 0.22, 1.25, 0.58, 0xe0f2fe);
  [0x38bdf8, 0x7dd3fc, 0xe0f2fe].forEach((color, index) => {
    addScreenPanel(0.88, 1.0, -1.05 + index * 1.05, -0.12, color, 0.85);
  });
  const logo = new THREE.Mesh(
    new THREE.TorusGeometry(0.16, 0.025, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
  );
  logo.position.set(0, -0.88, 0.085);
  screen.add(logo);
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
    environmentTarget.dispose();
    renderer.dispose();
  }, { once: true });
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
