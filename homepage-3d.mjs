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
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  canvas.className = 'hero-three-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 1.25, 7);
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const roundedBoxGeometry = (width, height, depth, radius = 0.08, bevel = 0.015) => {
    const shape = new THREE.Shape();
    const x = -width / 2;
    const y = -height / 2;
    const r = Math.min(radius, width / 2, height / 2);
    shape.moveTo(x + r, y);
    shape.lineTo(x + width - r, y);
    shape.quadraticCurveTo(x + width, y, x + width, y + r);
    shape.lineTo(x + width, y + height - r);
    shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
    shape.lineTo(x + r, y + height);
    shape.quadraticCurveTo(x, y + height, x, y + height - r);
    shape.lineTo(x, y + r);
    shape.quadraticCurveTo(x, y, x + r, y);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelSegments: 3,
      steps: 1,
      bevelSize: bevel,
      bevelThickness: bevel,
      curveSegments: 8
    });
    geometry.translate(0, 0, -depth / 2);
    return geometry;
  };
  const roundedBaseGeometry = (width, height, depth, radius = 0.08, bevel = 0.015) => {
    const geometry = roundedBoxGeometry(width, depth, height, radius, bevel);
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  };
  const createBrushedMetalTexture = () => {
    const textureCanvas = document.createElement('canvas');
    textureCanvas.width = 256;
    textureCanvas.height = 256;
    const context = textureCanvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#808080';
    context.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      const shade = Math.floor(105 + (Math.abs(Math.sin(y * 12.9898) * 43758.5453) % 1) * 45);
      context.strokeStyle = `rgb(${shade}, ${shade}, ${shade})`;
      context.beginPath();
      context.moveTo(0, y);
      context.lineTo(256, y);
      context.stroke();
    }
    const texture = new THREE.CanvasTexture(textureCanvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(4, 4);
    texture.anisotropy = 4;
    return texture;
  };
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
  addEnvironmentPanel(0xffffff, [0, 1, 5], 3, 3);
  addEnvironmentPanel(0x64748b, [5, -1, -2], 3, 4);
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
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.bias = -0.0005;
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0xbfdbfe, 1.6);
  fillLight.position.set(-4, 3, 4);
  scene.add(fillLight);
  const rimLight = new THREE.DirectionalLight(0x7dd3fc, 2.6);
  rimLight.position.set(-4, 4, -4);
  scene.add(rimLight);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.22 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.93, 0);
  ground.receiveShadow = true;
  scene.add(ground);

  const laptop = new THREE.Group();
  const brushedTexture = createBrushedMetalTexture();
  const metal = new THREE.MeshPhysicalMaterial({
    color: 0xcbd5e1,
    metalness: 0.82,
    roughness: 0.24,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22,
    roughnessMap: brushedTexture,
    bumpMap: brushedTexture,
    bumpScale: 0.006
  });
  const darkMetal = new THREE.MeshPhysicalMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.28, clearcoat: 0.2, clearcoatRoughness: 0.3 });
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
  const rubber = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.1, roughness: 0.85 });
  const portMaterial = new THREE.MeshStandardMaterial({ color: 0x020617, metalness: 0.25, roughness: 0.7 });
  const keyMaterial = new THREE.MeshPhysicalMaterial({ color: 0x94a3b8, metalness: 0.25, roughness: 0.28, clearcoat: 0.35, clearcoatRoughness: 0.2 });
  const modifierMaterial = new THREE.MeshPhysicalMaterial({ color: 0x64748b, metalness: 0.25, roughness: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.22 });
  const keyTopMaterial = new THREE.MeshPhysicalMaterial({ color: 0xb6c0cd, metalness: 0.2, roughness: 0.24, clearcoat: 0.4, clearcoatRoughness: 0.18 });
  const modifierTopMaterial = new THREE.MeshPhysicalMaterial({ color: 0x94a3b8, metalness: 0.2, roughness: 0.26, clearcoat: 0.35, clearcoatRoughness: 0.2 });
  const bezelMaterial = new THREE.MeshPhysicalMaterial({ color: 0x1e293b, metalness: 0.45, roughness: 0.22, clearcoat: 0.65, clearcoatRoughness: 0.16 });
  const logoMaterial = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide });
  const base = new THREE.Mesh(roundedBaseGeometry(3.6, 0.16, 2.3, 0.12, 0.025), metal);
  base.position.set(0, -0.78, 0);
  laptop.add(base);
  const deck = new THREE.Mesh(roundedBaseGeometry(3.42, 0.018, 2.12, 0.08, 0.006), new THREE.MeshPhysicalMaterial({ color: 0xb6c0cd, metalness: 0.65, roughness: 0.26, clearcoat: 0.25, clearcoatRoughness: 0.25 }));
  deck.position.set(0, -0.692, 0);
  laptop.add(deck);
  const keyboardWell = new THREE.Mesh(roundedBaseGeometry(2.95, 0.035, 1.15, 0.08, 0.008), darkMetal);
  keyboardWell.position.set(0, -0.665, -0.02);
  laptop.add(keyboardWell);
  const keyGeometry = roundedBaseGeometry(1, 0.06, 1, 0.08, 0.008);
  const keyTopGeometry = roundedBaseGeometry(1, 0.012, 1, 0.06, 0.004);
  const addKey = (x, z, width = 0.18, depth = 0.16, material = keyMaterial) => {
    const key = new THREE.Mesh(keyGeometry, material);
    key.position.set(x, -0.585, z);
    key.scale.set(width, 1, depth);
    laptop.add(key);
    const keyTop = new THREE.Mesh(keyTopGeometry, material === modifierMaterial ? modifierTopMaterial : keyTopMaterial);
    keyTop.position.set(x, -0.542, z);
    keyTop.scale.set(width * 0.78, 1, depth * 0.72);
    laptop.add(keyTop);
  };
  for (let column = 0; column < 14; column += 1) {
    addKey((column - 6.5) * 0.19, -0.48, 0.16, 0.11, modifierMaterial);
  }
  [-0.27, -0.05, 0.17].forEach((z, row) => {
    const count = row === 2 ? 12 : 13;
    const spacing = row === 2 ? 0.215 : 0.205;
    for (let column = 0; column < count; column += 1) {
      addKey((column - (count - 1) / 2) * spacing, z);
    }
  });
  [-1.15, -0.92, -0.69].forEach(x => addKey(x, 0.39, 0.18, 0.16, modifierMaterial));
  addKey(0, 0.39, 1.14, 0.16);
  [0.69, 0.92, 1.15].forEach(x => addKey(x, 0.39, 0.18, 0.16, modifierMaterial));
  addKey(-1.38, 0.39, 0.18, 0.16, modifierMaterial);
  addKey(1.38, 0.39, 0.18, 0.16, modifierMaterial);
  const speakerGeometry = new THREE.CylinderGeometry(0.018, 0.018, 0.012, 8);
  [-1.53, 1.53].forEach(side => {
    for (let row = 0; row < 8; row += 1) {
      for (let column = 0; column < 3; column += 1) {
        const hole = new THREE.Mesh(speakerGeometry, portMaterial);
        hole.position.set(side + (column - 1) * 0.055, -0.678, -0.46 + row * 0.12);
        laptop.add(hole);
      }
    }
  });
  const trackpadBorder = new THREE.Mesh(roundedBaseGeometry(1.18, 0.018, 0.64, 0.08, 0.006), darkMetal);
  trackpadBorder.position.set(0, -0.682, 0.82);
  laptop.add(trackpadBorder);
  const trackpad = new THREE.Mesh(roundedBaseGeometry(1.06, 0.025, 0.54, 0.07, 0.006), new THREE.MeshPhysicalMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.18 }));
  trackpad.position.set(0, -0.655, 0.82);
  laptop.add(trackpad);
  const trackpadLine = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.008, 0.48), darkMetal);
  trackpadLine.position.set(0, -0.638, 0.82);
  laptop.add(trackpadLine);
  [-1.42, 1.42].forEach(x => {
    const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 20), darkMetal);
    hinge.rotation.z = Math.PI / 2;
    hinge.position.set(x, -0.52, -0.88);
    laptop.add(hinge);
    const hingeCap = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.3, 16), metal);
    hingeCap.rotation.z = Math.PI / 2;
    hingeCap.position.set(x, -0.52, -0.88);
    laptop.add(hingeCap);
  });
  const addSidePort = (side, z, width) => {
    const rim = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.075, width + 0.04), metal);
    rim.position.set(side * 1.805, -0.78, z);
    laptop.add(rim);
    const port = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.045, width), portMaterial);
    port.position.set(side * 1.812, -0.78, z);
    laptop.add(port);
    const connector = new THREE.Mesh(new THREE.BoxGeometry(0.034, 0.018, width * 0.55), metal);
    connector.position.set(side * 1.83, -0.78, z);
    laptop.add(connector);
  };
  addSidePort(-1, -0.45, 0.24);
  addSidePort(-1, 0.05, 0.18);
  addSidePort(1, -0.35, 0.24);
  addSidePort(1, 0.25, 0.18);
  const jack = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.035, 16), portMaterial);
  jack.rotation.z = Math.PI / 2;
  jack.position.set(-1.825, -0.78, 0.62);
  laptop.add(jack);
  const jackRing = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 8, 16), metal);
  jackRing.rotation.y = Math.PI / 2;
  jackRing.position.set(-1.845, -0.78, 0.62);
  laptop.add(jackRing);
  [-0.9, -0.45, 0, 0.45].forEach((x, index) => {
    const port = new THREE.Mesh(new THREE.BoxGeometry(index === 2 ? 0.42 : 0.28, 0.065, 0.025), portMaterial);
    port.position.set(x, -0.78, -1.158);
    laptop.add(port);
  });
  for (let index = 0; index < 9; index += 1) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.018, 0.018), portMaterial);
    vent.position.set((index - 4) * 0.22, -0.69, -1.02);
    laptop.add(vent);
  }
  [[-1.35, -0.82], [1.35, -0.82], [-1.35, 0.82], [1.35, 0.82]].forEach(([x, z]) => {
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 16), rubber);
    foot.position.set(x, -0.89, z);
    laptop.add(foot);
  });
  const powerButton = new THREE.Mesh(roundedBaseGeometry(0.22, 0.025, 0.16, 0.04, 0.005), darkMetal);
  powerButton.position.set(1.48, -0.665, 0.62);
  laptop.add(powerButton);
  const powerLed = new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 6), new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
  powerLed.position.set(1.48, -0.645, 0.62);
  laptop.add(powerLed);

  const screenFrontOffset = 0.012;
  const screen = new THREE.Group();
  screen.position.set(0, 0.42, -0.88);
  screen.rotation.x = -0.08;
  laptop.add(screen);
  const lid = new THREE.Mesh(roundedBoxGeometry(3.6, 2.25, 0.14, 0.12, 0.008), metal);
  screen.add(lid);
  const lidBack = new THREE.Mesh(roundedBoxGeometry(3.42, 2.07, 0.018, 0.1, 0.004), darkMetal);
  lidBack.position.z = -0.079;
  screen.add(lidBack);
  const display = new THREE.Mesh(new THREE.PlaneGeometry(3.28, 1.93), screenMaterial);
  display.position.z = 0.076 + screenFrontOffset;
  screen.add(display);
  const addBezel = (width, height, x, y) => {
    const trim = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.018), bezelMaterial);
    trim.position.set(x, y, 0.079 + screenFrontOffset);
    screen.add(trim);
  };
  addBezel(3.28, 0.12, 0, 1.015);
  addBezel(3.28, 0.12, 0, -1.015);
  addBezel(0.12, 1.93, -1.58, 0);
  addBezel(0.12, 1.93, 1.58, 0);
  const cameraDot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), portMaterial);
  cameraDot.position.set(0, 1.035, 0.095 + screenFrontOffset);
  screen.add(cameraDot);
  const cameraRing = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 8, 20), metal);
  cameraRing.position.set(0, 1.035, 0.096 + screenFrontOffset);
  screen.add(cameraRing);
  const cameraLens = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 6), logoMaterial);
  cameraLens.position.set(0, 1.035, 0.126 + screenFrontOffset);
  screen.add(cameraLens);
  [-0.08, 0.08].forEach(x => {
    const microphone = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), portMaterial);
    microphone.position.set(x, 1.035, 0.094 + screenFrontOffset);
    screen.add(microphone);
  });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(3.28, 1.93), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08, depthWrite: false }));
  glass.position.z = 0.084 + screenFrontOffset;
  screen.add(glass);
  const reflection = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 2.2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.08, depthWrite: false }));
  reflection.position.set(-0.85, 0, 0.086 + screenFrontOffset);
  reflection.rotation.z = -0.35;
  screen.add(reflection);
  const lidLogo = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 24), logoMaterial);
  lidLogo.position.set(0, 0, -0.093);
  screen.add(lidLogo);
  [[-1.55, -0.95], [1.55, -0.95], [-1.55, 0.95], [1.55, 0.95]].forEach(([x, y]) => {
    const screw = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.012, 10), darkMetal);
    screw.rotation.x = Math.PI / 2;
    screw.position.set(x, y, -0.095);
    screen.add(screw);
  });
  const screenGlow = new THREE.PointLight(0xbfdbfe, 0.45, 4, 2);
  screenGlow.position.set(0, 0.4, 1.2);
  laptop.add(screenGlow);
  const shadowCasters = new Set([base, deck, keyboardWell, trackpadBorder, trackpad, lid, lidBack]);
  laptop.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = shadowCasters.has(object);
    object.receiveShadow = true;
  });
  display.castShadow = false;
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
    if (brushedTexture) brushedTexture.dispose();
    environmentTarget.dispose();
    renderer.dispose();
  }, { once: true });
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
