/**
 * Starbucks At Home — comportamento da página.
 *
 * Responsabilidades:
 *  - tema claro/escuro (preferência do sistema + escolha salva);
 *  - seletor de sabor (radiogroup acessível, com link direto por hash);
 *  - menu ativo conforme a seção visível;
 *  - progresso de rolagem, sombra do cabeçalho e botão de topo.
 *
 * Os sabores já existem no HTML; aqui só se alterna o estado.
 */
(() => {
  'use strict';

  /* ---------- Configuração ---------- */

  const THEME_STORAGE_KEY = 'starbucks-at-home-theme';

  const CUP_SWAP_DELAY_MS = 160;
  const THEME_TIP_RESET_MS = 1800;
  const THEME_REVEAL_MS = 650;
  const THEME_REVEAL_EASING = 'cubic-bezier(.22,1,.36,1)';
  const PRELOAD_FALLBACK_DELAY_MS = 800;

  const HEADER_SHADOW_OFFSET_PX = 8;
  const TO_TOP_VISIBLE_OFFSET_PX = 600;
  const ACTIVE_SECTION_MARGIN = '-40% 0px -55% 0px';

  const ARROW_STEPS = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

  /* ---------- Elementos e estado ---------- */

  const root = document.documentElement;
  const query = (selector) => document.querySelector(selector);

  const cup = query('#cup');
  const cupCaption = query('#cup-name');
  const liveRegion = query('#live');
  const themeToggle = query('#theme-toggle');
  const themeColorMeta = query('meta[name="theme-color"]');
  const header = query('.header');
  const toTopButton = query('.to-top');
  const footer = query('.footer');
  const flavorGroup = query('.picks');
  const flavorButtons = [...document.querySelectorAll('.pick')];
  const navLinks = [...document.querySelectorAll('.nav a')];

  const flavorOrder = flavorButtons.map((button) => button.dataset.flavor);
  const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');

  let activeFlavor = null;
  let cupSwapTimer;
  let themeTipTimer;

  /* ---------- Utilitários ---------- */

  const themeStorage = {
    read() {
      try {
        return localStorage.getItem(THEME_STORAGE_KEY);
      } catch {
        return null;
      }
    },
    write(theme) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch {
        // Armazenamento indisponível (modo privado, por exemplo): o tema só não é lembrado.
      }
    },
  };

  /** Reinicia uma animação CSS: remove a classe, força o reflow e a adiciona de novo. */
  function restartAnimation(element, className) {
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  }

  const announce = (message) => {
    liveRegion.textContent = message;
  };

  const getFlavorCardImage = (flavor) => query(`.card[data-tone="${flavor}"] img`);

  /** Mantém a cor da barra do navegador igual ao fundo atual da página. */
  function syncThemeColorMeta() {
    if (!themeColorMeta) return;
    themeColorMeta.content = getComputedStyle(root).getPropertyValue('--bg').trim();
  }

  /* ---------- Tema claro/escuro ---------- */

  function applyTheme(theme, { save = false, announceChange = false } = {}) {
    const isDark = theme === 'dark';
    const nextActionLabel = isDark ? 'Mudar para modo claro' : 'Mudar para modo escuro';

    root.dataset.theme = isDark ? 'dark' : 'light';
    themeToggle.setAttribute('aria-pressed', String(isDark));
    themeToggle.dataset.tip = nextActionLabel;

    if (save) themeStorage.write(root.dataset.theme);
    if (announceChange) announceThemeChange(isDark, nextActionLabel);

    syncThemeColorMeta();
  }

  /** Confirma a troca por voz e por dica visual, e depois volta a dica para a próxima ação. */
  function announceThemeChange(isDark, nextActionLabel) {
    const confirmation = isDark ? 'Modo escuro ativado' : 'Modo claro ativado';

    announce(confirmation);
    themeToggle.dataset.tip = confirmation;
    restartAnimation(themeToggle, 'pulse');

    clearTimeout(themeTipTimer);
    themeTipTimer = setTimeout(() => {
      themeToggle.dataset.tip = nextActionLabel;
    }, THEME_TIP_RESET_MS);
  }

  /** Alterna o tema com revelação circular a partir do botão; sem suporte, troca direto. */
  function toggleTheme() {
    const nextTheme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    const change = () => applyTheme(nextTheme, { save: true, announceChange: true });

    if (!document.startViewTransition || prefersReducedMotion.matches) {
      change();
      return;
    }

    const rect = themeToggle.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));

    document.startViewTransition(change).ready.then(() => {
      root.animate(
        { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        {
          duration: THEME_REVEAL_MS,
          easing: THEME_REVEAL_EASING,
          pseudoElement: '::view-transition-new(root)',
        },
      );
    });
  }

  function initTheme() {
    const initialTheme = themeStorage.read() || (prefersDark.matches ? 'dark' : 'light');
    applyTheme(initialTheme);

    themeToggle.addEventListener('click', toggleTheme);

    // Sem escolha salva, acompanha a mudança de preferência do sistema.
    prefersDark.addEventListener('change', (event) => {
      if (!themeStorage.read()) applyTheme(event.matches ? 'dark' : 'light');
    });
  }

  /* ---------- Seletor de sabor ---------- */

  function updateFlavorButtons(flavor) {
    flavorButtons.forEach((button) => {
      const isSelected = button.dataset.flavor === flavor;
      button.setAttribute('aria-checked', String(isSelected));
      button.tabIndex = isSelected ? 0 : -1;
    });
  }

  /** Troca imagem, texto alternativo e legenda do copo de uma só vez. */
  function renderCup(flavor, flavorName, animate) {
    const cardImage = getFlavorCardImage(flavor);

    // Em link direto o copo fica escondido (.flavor-pending) até a imagem do sabor carregar.
    if (root.classList.contains('flavor-pending')) {
      cup.addEventListener('load', () => root.classList.remove('flavor-pending'), { once: true });
    }

    cup.srcset = cardImage.srcset;
    cup.src = cardImage.getAttribute('src');
    cup.alt = cardImage.alt;
    cupCaption.textContent = flavorName;

    cup.classList.remove('out');
    if (animate) restartAnimation(cup, 'enter');
  }

  function selectFlavor(
    flavor,
    { animate = false, updateHash = false, announceChange = false } = {},
  ) {
    const button = flavorButtons.find((item) => item.dataset.flavor === flavor);
    if (!button || flavor === activeFlavor) return;

    activeFlavor = flavor;
    root.dataset.flavor = flavor;
    updateFlavorButtons(flavor);
    syncThemeColorMeta();

    clearTimeout(cupSwapTimer);
    const shouldAnimate = animate && !prefersReducedMotion.matches;

    if (shouldAnimate) {
      cup.classList.add('out');
      cupSwapTimer = setTimeout(
        () => renderCup(flavor, button.dataset.name, true),
        CUP_SWAP_DELAY_MS,
      );
    } else {
      renderCup(flavor, button.dataset.name, false);
    }

    if (announceChange) announce(`${button.dataset.name} selecionado`);
    if (updateHash) history.replaceState(null, '', `#${flavor}`);
  }

  /** Índice do sabor alvo para a tecla pressionada (setas, Home, End), ou null para outras teclas. */
  function getTargetFlavorIndex(key) {
    if (key in ARROW_STEPS) {
      const currentIndex = flavorOrder.indexOf(activeFlavor);
      return (currentIndex + ARROW_STEPS[key] + flavorOrder.length) % flavorOrder.length;
    }
    if (key === 'Home') return 0;
    if (key === 'End') return flavorOrder.length - 1;
    return null;
  }

  /** Navegação por teclado do padrão radiogroup. */
  function handleFlavorKeydown(event) {
    const targetIndex = getTargetFlavorIndex(event.key);
    if (targetIndex === null) return;

    event.preventDefault();
    selectFlavor(flavorOrder[targetIndex], {
      animate: true,
      updateHash: true,
      announceChange: true,
    });
    flavorButtons[targetIndex].focus();
  }

  function initFlavorPicker() {
    flavorButtons.forEach((button) => {
      button.addEventListener('click', () => {
        selectFlavor(button.dataset.flavor, {
          animate: true,
          updateHash: true,
          announceChange: true,
        });
      });
    });

    flavorGroup.addEventListener('keydown', handleFlavorKeydown);

    addEventListener('hashchange', () => {
      const flavor = location.hash.slice(1);
      if (flavorOrder.includes(flavor)) selectFlavor(flavor, { animate: true });
    });

    const flavorFromHash = location.hash.slice(1);
    selectFlavor(flavorOrder.includes(flavorFromHash) ? flavorFromHash : flavorOrder[0]);
  }

  /**
   * Baixa as imagens dos outros sabores só depois que a página terminou de carregar.
   * Usa o mesmo srcset/sizes do copo para pedir exatamente o arquivo que ele vai usar.
   */
  function preloadFlavorImages() {
    flavorOrder.forEach((flavor) => {
      const cardImage = getFlavorCardImage(flavor);
      const image = new Image();
      image.sizes = cup.sizes;
      image.srcset = cardImage.srcset;
      image.src = cardImage.getAttribute('src');
    });
  }

  function schedulePreload() {
    addEventListener('load', () => {
      if ('requestIdleCallback' in window) requestIdleCallback(preloadFlavorImages);
      else setTimeout(preloadFlavorImages, PRELOAD_FALLBACK_DELAY_MS);
    });
  }

  /* ---------- Menu ativo conforme a seção visível ---------- */

  function setActiveNavLink(sectionId) {
    navLinks.forEach((link) => {
      const isActive = link.getAttribute('href') === `#${sectionId}`;
      link.classList.toggle('active', isActive);

      if (isActive) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }

  function initActiveNav() {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveNavLink(entry.target.id);
        });
      },
      { rootMargin: ACTIVE_SECTION_MARGIN },
    );

    navLinks.forEach((link) => {
      const section = query(link.getAttribute('href'));
      if (section) observer.observe(section);
    });
  }

  /* ---------- Efeitos de rolagem ---------- */

  function updateScrollEffects() {
    const maxScroll = document.documentElement.scrollHeight - innerHeight;
    const progress = maxScroll > 0 ? (scrollY / maxScroll).toFixed(3) : 0;

    header.style.setProperty('--p', progress);
    header.classList.toggle('scrolled', scrollY > HEADER_SHADOW_OFFSET_PX);
    toTopButton.classList.toggle('visible', scrollY > TO_TOP_VISIBLE_OFFSET_PX);

    // O botão de topo sobe junto com o rodapé e nunca cobre o texto dele.
    const footerOverlap = Math.max(0, innerHeight - footer.getBoundingClientRect().top);
    toTopButton.style.setProperty('--lift', `${footerOverlap}px`);
  }

  function initScrollEffects() {
    let frameRequested = false;

    // Agrupa os eventos de rolagem em no máximo uma atualização por quadro.
    addEventListener(
      'scroll',
      () => {
        if (frameRequested) return;
        frameRequested = true;
        requestAnimationFrame(() => {
          updateScrollEffects();
          frameRequested = false;
        });
      },
      { passive: true },
    );

    updateScrollEffects();
  }

  /* ---------- Inicialização ---------- */

  initActiveNav();
  initScrollEffects();
  initTheme();
  initFlavorPicker();
  schedulePreload();
})();
