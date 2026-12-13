import { createMachine, createPhoneMachine } from './machine.js';

const root = document.documentElement;
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- the machine ---------- */
const canvas = document.getElementById('machine');
const callouts = document.querySelector('.callouts');

async function start() {
  // Key legends and the screen are drawn with the page's fonts, so wait for them.
  await Promise.all([
    document.fonts.load('400 40px "Dela Gothic One"'),
    document.fonts.load('600 40px "IBM Plex Sans"'),
    document.fonts.load('600 40px "IBM Plex Sans Arabic"', 'ض'),
  ]).catch(() => {});
  const wide = matchMedia('(min-width: 60.01rem)');
  wide.addEventListener('change', () => location.reload()); // the two layouts are built differently
  const machine = wide.matches ? createMachine(canvas, { reducedMotion }) : createPhoneMachine({ reducedMotion });
  root.classList.add('has-machine');
  machine.measure();
  machine.warmUp?.();
  // The layout grows once the machine is in, so land again on any #section in the address.
  if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' });

  // Pin each callout beside the part it names.
  const items = [...callouts.children];
  const lines = [...document.querySelectorAll('.leaders path')], dots = [...document.querySelectorAll('.leaders circle')];
  machine.onframe = (place, active) => {
    callouts.classList.toggle('is-live', active);
    if (!active) return;
    // Labels stand in one column; spread them so none overlap, then draw a line to each part.
    const column = Math.min(innerWidth * 0.83, innerWidth / 2 + 520), gap = 70;
    const spots = items.map((li) => ({ li, at: place(li.dataset.part) })).sort((a, b) => a.at[1] - b.at[1]);
    const middle = spots.reduce((sum, s) => sum + s.at[1], 0) / spots.length;
    spots.forEach(({ li, at }, i) => {
      const y = middle + (i - (spots.length - 1) / 2) * gap;
      li.style.setProperty('--x', `${column.toFixed(1)}px`);
      li.style.setProperty('--y', `${y.toFixed(1)}px`);
      const bend = column - 36;
      lines[i].setAttribute('d', `M${column} ${y} H${bend} L${at[0]} ${at[1]}`);
      dots[i].setAttribute('cx', at[0]); dots[i].setAttribute('cy', at[1]);
    });
  };
}
start().catch((error) => {
  // No WebGL: the still image and all the content are already on the page.
  root.classList.remove('has-machine');
  console.warn('The 3D machine could not start.', error);
});

/* ---------- the lock chip ---------- */
// If you are reading the source for the answer: it is only here as a hash. Nice try, though.
const ANSWER = '069d10e3a19cdf4dc8756401ba3ab34a5c3e2df389b2991c6b08def69a7271f7';
const form = document.getElementById('puzzle');
const input = form.elements.flag;
const help = document.getElementById('flag-help');

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const guess = input.value.trim().toLowerCase();
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(guess));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const solved = hex === ANSWER;
  input.toggleAttribute('aria-invalid', !solved);
  form.classList.toggle('is-solved', solved);
  if (solved) {
    help.textContent = 'Correct. Put that flag in your email subject, so I know you got in.';
  } else {
    help.textContent = guess ? 'Not that one. Flags look like flag{words_here}.' : 'Type the decoded flag first.';
    input.focus();
  }
});
