(() => {
  const overlay = document.getElementById('dkLoadingScreen');
  if (!overlay) return;
  const cells = document.getElementById('dkLoaderCells');
  const pattern = [0, 1, 2, 3, 1, 2, 3, 4, 2, 3, 4, 5, 3, 4, 5, 6];
  const cycle = 450;
  if (cells) {
    pattern.forEach(unit => {
      const cell = document.createElement('span');
      cell.className = 'lattice-loader__cell';
      cell.dataset.lit = '45';
      cell.style.setProperty('--dk-delay', `${unit * 90 - cycle * 2}ms`);
      cells.appendChild(cell);
    });
  }
  let hidden = false;
  const hide = () => {
    if (hidden) return;
    hidden = true;
    overlay.classList.add('is-hidden');
    overlay.setAttribute('aria-hidden', 'true');
    window.setTimeout(() => overlay.remove(), 450);
  };
  const reveal = () => window.setTimeout(hide, 900);
  if (document.readyState === 'complete') reveal();
  else window.addEventListener('load', reveal, { once: true });
  window.setTimeout(hide, 2500);
})();
