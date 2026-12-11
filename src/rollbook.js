import { rollbookSections } from './rollbook-content.js';

const dialog = document.getElementById('rollbook-dialog');
const open = document.getElementById('rollbook-open');
const close = document.getElementById('rollbook-close');
const nav = document.getElementById('rollbook-nav-items');
const article = document.getElementById('rollbook-content');
const scroll = document.getElementById('rollbook-scroll');

const make = (tag, className, text) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text != null) element.textContent = text;
  return element;
};
let lastFocus;
let built = false;
const imageSize = src => {
  if (src.endsWith('bell-anatomy.png')) return [1199, 1312];
  if (src.endsWith('classroom-cover.png') || src.endsWith('classroom-preparation.png')) return [1672, 941];
  if (src.endsWith('focus-05.webp')) return [990, 510];
  return [960, 720];
};
function build() {
  if (built) return;
  built = true;
  for (const [index, section] of rollbookSections.entries()) {
    const link = make('button', 'rollbook-nav-link', section.title);
    link.type = 'button';
    link.dataset.rollbookTarget = section.id;
    if (!index) link.setAttribute('aria-current', 'location');
    nav.append(link);

    const panel = make('section', 'rollbook-section');
    panel.id = 'rollbook-' + section.id;
    const intro = make('div', 'rollbook-section-intro');
    intro.append(make('p', 'rollbook-section-eyebrow', section.eyebrow || String(index + 1).padStart(2, '0')));
    intro.append(make('h3', 'rollbook-section-title', section.title));
    if (section.intro) intro.append(make('p', 'rollbook-section-summary', section.intro));
    panel.append(intro);
    const blocks = make('div', 'rollbook-blocks');
    for (const block of section.blocks || []) {
      if (block.type === 'image') {
        const figure = make('figure', 'rollbook-figure');
        const image = make('img', 'rollbook-image');
        image.src = block.src;
        image.alt = block.alt || '';
        // Reserve the picture's correct aspect ratio before lazy images load,
        // so jumping to a section doesn't move while earlier artwork arrives.
        [image.width, image.height] = imageSize(block.src);
        image.loading = index === 0 ? 'eager' : 'lazy';
        image.decoding = 'async';
        image.addEventListener('error', () => { figure.hidden = true; });
        figure.append(image);
        if (block.caption) figure.append(make('figcaption', '', block.caption));
        blocks.append(figure);
      } else if (block.type === 'text' || block.type === 'list') {
        const card = make('div', 'rollbook-text');
        if (block.title) card.append(make('h4', '', block.title));
        if (block.body) card.append(make('p', '', block.body));
        if (block.type === 'list' && block.items?.length) {
          const list = make('ul');
          for (const item of block.items) list.append(make('li', '', item));
          card.append(list);
        }
        blocks.append(card);
      }
    }
    panel.append(blocks);
    article.append(panel);
  }
}

open.addEventListener('click', () => {
  if (dialog.open) return;
  build();
  lastFocus = document.activeElement;
  document.dispatchEvent(new CustomEvent('rollbook:open'));
  dialog.showModal();
  close.focus();
});
close.addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  document.dispatchEvent(new CustomEvent('rollbook:close'));
});
nav.addEventListener('click', event => {
  const link = event.target.closest('[data-rollbook-target]');
  if (!link) return;
  const section = document.getElementById('rollbook-' + link.dataset.rollbookTarget);
  if (!section) return;
  nav.querySelectorAll('[aria-current]').forEach(item => item.removeAttribute('aria-current'));
  link.setAttribute('aria-current', 'location');
  // Keep scrolling within the dialog, including when the app is in fullscreen.
  const top = scroll.scrollTop + section.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 12;
  scroll.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
});
