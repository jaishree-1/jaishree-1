(() => {
  const hero = document.querySelector('[data-operations]');
  const crystal = document.querySelector('[data-crystal]');
  const motionButton = document.querySelector('[data-motion-toggle]');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const root = document.documentElement;
  const hasGsap = Boolean(window.gsap && window.MotionPathPlugin);
  if (hasGsap) window.gsap.registerPlugin(window.MotionPathPlugin);

  const portrait = hero.querySelector('.portrait-foreground');
  const portraitReveal = !reducedMotion.matches && portrait.animate?.([
    { opacity: 0, clipPath: 'inset(12% 7% 0)' },
    { opacity: 1, clipPath: 'inset(0)' },
  ], { duration: 1050, delay: 140, easing: 'cubic-bezier(.2,.75,.3,1)', fill: 'backwards' });

  function finishEntrance() {
    root.classList.remove('entrance-active');
  }

  if (portraitReveal) portraitReveal.finished.then(finishEntrance, finishEntrance);
  else if (reducedMotion.matches) finishEntrance();
  else hero.querySelector('.operations-scene').addEventListener('animationend', finishEntrance, { once: true });

  function stopEntrance() {
    if (portraitReveal) portraitReveal.cancel();
    finishEntrance();
  }

  const panels = [hero, crystal].map((panel) => {
    const signals = [...panel.querySelectorAll('[data-orbit]')];
    const tweens = hasGsap ? signals.map((signal, index) => {
      const tween = window.gsap.to(signal, {
        motionPath: { path: signal.dataset.orbit, autoRotate: false },
        duration: index === 0 ? 15 : 21,
        ease: 'none', repeat: -1, paused: true,
      });
      tween.progress(index === 0 ? 0.15 : 0.56);
      return tween;
    }) : [];
    if (tweens.length) panel.classList.add('gsap-motion');
    return { panel, tweens, visible: false };
  });

  function motionAllowed() {
    return !reducedMotion.matches && !document.hidden && !root.classList.contains('motion-paused');
  }

  function sync() {
    const enabled = motionAllowed();
    panels.forEach(({ panel, visible, tweens }) => {
      const active = visible && enabled;
      panel.classList.toggle('orbit-paused', !active);
      tweens.forEach((tween) => tween.paused(!active));
    });
  }

  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const state = panels.find(({ panel }) => panel === entry.target);
        state.visible = entry.isIntersecting;
      }
      sync();
    });
    panels.forEach(({ panel }) => observer.observe(panel));
  } else {
    panels.forEach((state) => { state.visible = true; });
  }

  const properties = ['--ops-x', '--ops-y', '--ops-shift-x', '--ops-shift-y', '--ops-yaw', '--ops-pitch'];
  const reset = () => properties.forEach((name) => hero.style.removeProperty(name));
  hero.addEventListener('pointermove', (event) => {
    if (!motionAllowed() || !finePointer.matches || event.pointerType !== 'mouse') return;
    const bounds = hero.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    const values = [`${x * 100}%`, `${y * 100}%`, `${(x - .5) * 15}px`, `${(y - .5) * 10}px`, `${(x - .5) * 11}deg`, `${(.5 - y) * 8}deg`];
    properties.forEach((name, index) => hero.style.setProperty(name, values[index]));
  }, { passive: true });
  hero.addEventListener('pointerleave', reset);
  finePointer.addEventListener('change', reset);
  reducedMotion.addEventListener('change', () => {
    if (reducedMotion.matches) stopEntrance();
    reset();
    sync();
  });
  motionButton.addEventListener('click', () => { stopEntrance(); reset(); sync(); });
  document.addEventListener('visibilitychange', sync);
  sync();
})();
