(() => {
  const hero = document.querySelector('.gradient-ascii-hero');
  if (!hero) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  if (reduce) return;
  let pointerX = 0;
  let pointerY = 0;
  let frame = 0;
  const update = () => {
    frame = 0;
    const scroll = Math.min(1, Math.max(0, window.scrollY / Math.max(hero.offsetHeight, 1)));
    hero.style.setProperty('--hero-bg-x', `${pointerX * 14}px`);
    hero.style.setProperty('--hero-bg-y', `${pointerY * 10 - scroll * 30}px`);
    hero.style.setProperty('--hero-visual-x', `${pointerX * -12}px`);
    hero.style.setProperty('--hero-visual-y', `${pointerY * -8 - scroll * 24}px`);
    hero.style.setProperty('--hero-badge-x', `${pointerX * -20}px`);
    hero.style.setProperty('--hero-badge-y', `${pointerY * -12 - scroll * 18}px`);
  };
  const queue = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };
  hero.addEventListener('pointermove', event => {
    const rect = hero.getBoundingClientRect();
    pointerX = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
    pointerY = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));
    queue();
  }, { passive: true });
  hero.addEventListener('pointerleave', () => {
    pointerX = 0;
    pointerY = 0;
    queue();
  });
  window.addEventListener('scroll', queue, { passive: true });
  update();
})();
