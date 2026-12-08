(() => {
  const root = document.documentElement;
  const header = document.querySelector('.header');
  const nav = document.querySelector('#site-nav');
  const menu = document.querySelector('.menu-toggle');
  const motionToggle = document.querySelector('[data-motion-toggle]');
  const hero = document.querySelector('.hero');
  const navLinks = [...nav.querySelectorAll('a')];
  const mobile = matchMedia('(max-width: 54rem)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(pointer: fine) and (hover: hover)');
  const pendingReveals = [...document.querySelectorAll('[data-reveal]')];
  const cards = [...document.querySelectorAll('.project-card')];
  const filters = document.querySelector('.filters');
  const filterButtons = [...filters.querySelectorAll('[data-filter]')];
  const dialog = document.querySelector('.project-dialog');
  const quickMenu = document.querySelector('.quick-dialog');
  const quickButton = document.querySelector('[data-quick-open]');
  const cursor = document.querySelector('.cursor');
  const fullScreen = document.querySelector('[data-fullscreen]');
  let motionPaused = false;
  let activeTrigger;

  if (document.fullscreenEnabled && root.requestFullscreen) {
    fullScreen.hidden = false;
    const status = document.querySelector('[data-fullscreen-status]');
    const updateFullScreen = () => {
      const active = Boolean(document.fullscreenElement);
      const label = active ? 'Exit full screen' : 'Enter full screen';
      fullScreen.setAttribute('aria-label', label);
      fullScreen.title = label;
      fullScreen.querySelector('use').setAttribute('href', active ? '#icon-collapse' : '#icon-expand');
    };
    document.addEventListener('fullscreenchange', updateFullScreen);
    fullScreen.addEventListener('click', async () => {
      status.textContent = '';
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await root.requestFullscreen();
      } catch {
        status.textContent = 'Full screen is unavailable in this browser.';
      }
    });
  }

  function menuOpen(open) {
    nav.classList.toggle('open', open);
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
    menu.querySelector('use').setAttribute('href', open ? '#icon-close' : '#icon-menu');
  }

  function syncMenu() {
    menu.hidden = !mobile.matches;
    menuOpen(false);
  }

  header.classList.add('menu-ready');
  menu.addEventListener('click', () => menuOpen(!nav.classList.contains('open')));
  mobile.addEventListener('change', syncMenu);
  navLinks.forEach((link) => link.addEventListener('click', () => menuOpen(false)));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && nav.classList.contains('open')) {
      menuOpen(false);
      menu.focus();
    }
  });
  syncMenu();

  if (typeof quickMenu.showModal === 'function') {
    quickButton.hidden = false;
    quickButton.addEventListener('click', () => quickMenu.showModal());
    quickMenu.querySelectorAll('a').forEach((link) => link.addEventListener('click', () => quickMenu.close()));
    document.addEventListener('keydown', (event) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k' || dialog.open || event.repeat) return;
      event.preventDefault();
      if (quickMenu.open) quickMenu.close();
      else quickMenu.showModal();
    });
  }

  const navTargets = navLinks.map((link) => document.getElementById(link.hash.slice(1)));
  let scrollFrame = 0;
  function trackScroll() {
    scrollFrame = 0;
    const limit = document.documentElement.scrollHeight - innerHeight;
    root.style.setProperty('--page-progress', limit > 0 ? Math.min(1, scrollY / limit) : 0);
    const offset = header.offsetHeight + 35;
    let selected;
    navTargets.forEach((section, index) => {
      if (section.getBoundingClientRect().top > offset) return;
      if (!selected || section.offsetTop > selected.section.offsetTop) selected = { section, index };
    });
    navLinks.forEach((link, index) => {
      if (selected?.index === index) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function requestScroll() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(trackScroll);
  }

  addEventListener('scroll', requestScroll, { passive: true });
  addEventListener('resize', requestScroll);
  trackScroll();

  function toggleEffects() {
    motionToggle.hidden = reduce.matches;
    root.classList.toggle('motion-paused', motionPaused || reduce.matches);
    root.classList.toggle('motion-ready', !motionPaused && !reduce.matches);
    if (motionPaused || reduce.matches) cursor.classList.remove('active');
  }

  motionToggle.addEventListener('click', () => {
    motionPaused = !motionPaused;
    motionToggle.setAttribute('aria-pressed', String(motionPaused));
    motionToggle.setAttribute('aria-label', motionPaused ? 'Resume motion' : 'Pause motion');
    motionToggle.title = motionPaused ? 'Resume motion' : 'Pause motion';
    motionToggle.querySelector('use').setAttribute('href', motionPaused ? '#icon-play' : '#icon-pause');
    toggleEffects();
  });
  reduce.addEventListener('change', toggleEffects);
  toggleEffects();

  if ('IntersectionObserver' in window) {
    const show = new IntersectionObserver((entries) => {
      entries.forEach(({ target, isIntersecting }) => {
        if (!isIntersecting) return;
        target.classList.remove('awaiting');
        show.unobserve(target);
        if (reduce.matches || motionPaused) return;
        target.querySelectorAll('[data-count]').forEach((number) => {
          const total = Number(number.dataset.count);
          const start = performance.now();
          function update(now) {
            const progress = motionPaused || reduce.matches ? 1 : Math.min(1, (now - start) / 520);
            number.textContent = String(Math.round(total * (1 - (1 - progress) ** 3)));
            if (progress < 1) requestAnimationFrame(update);
          }
          requestAnimationFrame(update);
        });
      });
    }, { threshold: 0.10 });
    pendingReveals.forEach((panel) => {
      if (panel.getBoundingClientRect().top < innerHeight) return;
      panel.classList.add('awaiting');
      show.observe(panel);
      panel.addEventListener('focusin', () => panel.classList.remove('awaiting'));
    });
    cards.forEach((card, index) => card.style.setProperty('--reveal-delay', `${(index % 3) * 55}ms`));
    new IntersectionObserver(([entry]) => {
      root.classList.toggle('scene-idle', !entry.isIntersecting);
    }).observe(hero);
  }

  filters.hidden = false;
  filterButtons.forEach((button) => button.addEventListener('click', () => {
    const category = button.dataset.filter;
    filterButtons.forEach((candidate) => candidate.setAttribute('aria-pressed', String(candidate === button)));
    let count = 0;
    cards.forEach((card) => {
      card.hidden = category !== 'all' && card.dataset.category !== category;
      if (!card.hidden) count++;
    });
    document.querySelector('#filter-status').textContent = `${count} ${count === 1 ? 'project' : 'projects'} shown`;
    requestScroll();
  }));

  if (typeof dialog.showModal === 'function') {
    cards.forEach((card) => {
      const button = card.querySelector('[data-details]');
      const name = card.querySelector('h3').textContent;
      button.hidden = false;
      button.setAttribute('aria-label', `View details for ${name}`);
      button.addEventListener('click', () => {
        activeTrigger = button;
        dialog.querySelector('#detail-title').textContent = name;
        dialog.querySelector('#detail-category').textContent = card.querySelector('.project-category').textContent;
        dialog.querySelector('#detail-description').textContent = card.querySelector('.project-copy > p:nth-of-type(2)').textContent;
        const stack = card.querySelector('.project-tags');
        dialog.querySelector('.dialog-stack').replaceChildren(...(stack ? [stack.cloneNode(true)] : []));
        const notes = card.querySelector('template');
        const extras = dialog.querySelector('.dialog-extras');
        extras.replaceChildren(...(notes ? [notes.content.cloneNode(true)] : []));
        const gallery = extras.querySelector('.project-gallery');
        if (gallery) {
          const slides = [...gallery.querySelectorAll('figure')];
          const count = gallery.querySelector('[aria-live]');
          let current = 0;
          gallery.querySelectorAll('[data-gallery-step]').forEach((control) => control.addEventListener('click', () => {
            slides[current].hidden = true;
            current = (current + Number(control.dataset.galleryStep) + slides.length) % slides.length;
            slides[current].hidden = false;
            count.textContent = `${current + 1} of ${slides.length}`;
          }));
        }
        dialog.showModal();
      });
    });
    dialog.addEventListener('click', (event) => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => activeTrigger?.focus());
  }

  let cursorFrame = 0;
  let targetX = 0;
  let targetY = 0;
  let cursorX = 0;
  let cursorY = 0;
  const allowPointerEffects = () => fine.matches && !reduce.matches && !motionPaused;
  function moveCursor() {
    cursorX += (targetX - cursorX) * 0.23;
    cursorY += (targetY - cursorY) * 0.23;
    cursor.style.transform = `translate3d(${cursorX}px, ${cursorY}px, 0)`;
    cursorFrame = Math.abs(targetX - cursorX) + Math.abs(targetY - cursorY) > 0.6 ? requestAnimationFrame(moveCursor) : 0;
  }

  document.addEventListener('pointermove', (event) => {
    if (!allowPointerEffects() || event.pointerType !== 'mouse') return;
    targetX = event.clientX;
    targetY = event.clientY;
    if (!cursor.classList.contains('active')) {
      cursorX = targetX;
      cursorY = targetY;
      cursor.classList.add('active');
    }
    cursor.classList.toggle('over-control', Boolean(event.target.closest('a, button, summary')));
    if (!cursorFrame) cursorFrame = requestAnimationFrame(moveCursor);
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => cursor.classList.remove('active'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cursor.classList.remove('active');
  });

  function trackPointer(element, update, properties) {
    const reset = () => properties.forEach((property) => element.style.removeProperty(property));
    element.addEventListener('pointermove', (event) => {
      if (!allowPointerEffects() || event.pointerType !== 'mouse') return;
      const bounds = element.getBoundingClientRect();
      update((event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height);
    }, { passive: true });
    element.addEventListener('pointerleave', reset);
    element.addEventListener('blur', reset);
    motionToggle.addEventListener('click', reset);
    reduce.addEventListener('change', reset);
    fine.addEventListener('change', reset);
  }

  cards.forEach((card) => trackPointer(card, (x, y) => {
    card.style.setProperty('--light-x', `${x * 100}%`);
    card.style.setProperty('--light-y', `${y * 100}%`);
    card.style.setProperty('--tilt-x', `${(0.5 - y) * 6}deg`);
    card.style.setProperty('--tilt-y', `${(x - 0.5) * 6}deg`);
  }, ['--light-x', '--light-y', '--tilt-x', '--tilt-y']));

  document.querySelectorAll('.magnetic, .header nav a').forEach((element) => {
    element.classList.add('magnetic');
    trackPointer(element, (x, y) => {
      element.style.setProperty('--magnet-x', `${(x - 0.5) * 5}px`);
      element.style.setProperty('--magnet-y', `${(y - 0.5) * 4}px`);
    }, ['--magnet-x', '--magnet-y']);
  });

  document.addEventListener('click', (event) => {
    const button = event.target.closest('.button');
    if (!allowPointerEffects() || !button || event.detail === 0) return;
    const rect = button.getBoundingClientRect();
    const ripple = document.createElement('span');
    ripple.className = 'ripple';
    ripple.setAttribute('aria-hidden', 'true');
    ripple.style.left = `${event.clientX - rect.left}px`;
    ripple.style.top = `${event.clientY - rect.top}px`;
    button.append(ripple);
    ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    setTimeout(() => ripple.remove(), 450);
  });
})();
