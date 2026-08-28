
(() => {
  const header = document.querySelector('.site-header');

  const updateHeader = () => {
    if (!header) return;
    header.classList.toggle('is-scrolled', window.scrollY > 18);
  };

  updateHeader();
  window.addEventListener('scroll', updateHeader, { passive: true });

  const targets = [
    '.hero .eyebrow',
    '.hero-logo',
    '.hero-copy',
    '.hero .actions',
    '.signal-strip',
    '.section-head',
    '.episode-feature',
    '.manifesto > *',
    '.cards .card',
    '.archive-card',
    '.episode-page-hero .container > *',
    '.article > *',
    '.sidebar-box'
  ];

  const nodes = [...document.querySelectorAll(targets.join(','))];

  nodes.forEach((node, index) => {
    node.classList.add('reveal');
    if (node.matches('.cards .card')) {
      const pos = [...node.parentElement.children].indexOf(node);
      if (pos === 1) node.classList.add('reveal-delay-1');
      if (pos === 2) node.classList.add('reveal-delay-2');
    }
  });

  if (!('IntersectionObserver' in window)) {
    nodes.forEach(node => node.classList.add('is-visible'));
    return;
  }

  const observer = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        obs.unobserve(entry.target);
      }
    });
  }, {
    rootMargin: '0px 0px -8% 0px',
    threshold: 0.08
  });

  nodes.forEach(node => observer.observe(node));
})();
