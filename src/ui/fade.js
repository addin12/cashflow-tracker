// A row of chips that scrolls sideways fades out at its edge while more is hidden, so a cut-off chip reads as "more this way".
const mark = (el) => el.classList.toggle('more', el.scrollWidth - el.clientWidth - el.scrollLeft > 2);

/** Marks every sideways-scrolling row (class "hscroll") under `root` that has more to show. */
export const markScrollRows = (root = document) => root.querySelectorAll('.hscroll').forEach(mark);

export function initScrollRows() {
  document.addEventListener('scroll', (e) => { if (e.target.classList && e.target.classList.contains('hscroll')) mark(e.target); }, true);
  window.addEventListener('resize', () => markScrollRows());
}
