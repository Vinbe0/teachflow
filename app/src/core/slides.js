// Lesson deck and slide rendering, shared by every mode. Annotations are stored
// per slide so they stay when the teacher switches mode.
// Owner: Nurassyl Mauletkali (slide viewer).

export const deck = [
  { title: 'The market at a glance', sub: 'Buyers and sellers meet in a market', points: ['Demand describes buyers', 'Supply describes sellers', 'Price coordinates exchange'] },
  { title: 'Supply and demand', sub: 'Where the curves meet, the market clears', points: ['Supply rises with price', 'Demand falls with price', 'Crossing = equilibrium'] },
  { title: 'Shifts in demand', sub: 'When preferences change, demand moves', points: ['Demand can shift right', 'Equilibrium price changes', 'Quantity adjusts with it'] },
];

export const lessonSlides = state => state.lesson?.slides ?? deck;

// pages: slides plus board pages inserted after a slide (see modes/whiteboard.js)
export function pages(state) {
  const out = [];
  lessonSlides(state).forEach((_, i) => {
    out.push({ kind: 'slide', index: i });
    state.boards.filter(b => b.after === i).forEach(b => out.push({ kind: 'board', board: b }));
  });
  return out;
}

function marks(state, target) {
  return state.annotations.filter(a => a.slide === state.slide && a.target === target).map(a => `mark-${a.type}`).join(' ');
}

export function renderSlide(state) {
  const slides = lessonSlides(state);
  const s = slides[state.slide];
  if (state.lesson) {
    return `<article class="slide pdf-slide">
      <p class="kicker">Slide ${state.slide + 1} of ${slides.length}</p>
      <div data-pdf-slot></div>
    </article>`;
  }
  // Annotate mode can reorder the points ("put that there"); ids keep the original index so marks follow the text
  const order = state.pointOrder?.[state.slide] || s.points.map((_, i) => i);
  return `<article class="slide">
    <p class="kicker">Slide ${state.slide + 1} of ${slides.length}</p>
    <h1>${s.title}</h1><p class="sub">${s.sub}</p>
    <div class="slide-body">
      <svg class="chart ${marks(state, 'chart')}" data-target="chart" data-label="chart" viewBox="0 0 400 260" role="img" aria-label="Supply and demand chart">
        <line x1="40" y1="20" x2="40" y2="230" class="axis"/><line x1="40" y1="230" x2="380" y2="230" class="axis"/>
        <line x1="60" y1="40" x2="360" y2="210" class="demand"/><line x1="60" y1="210" x2="360" y2="40" class="supply"/>
        <circle cx="210" cy="125" r="6" class="point"/>
      </svg>
      <ul class="points">${order.map(i => `<li data-target="point-${i}" data-label="${s.points[i]}" class="${marks(state, `point-${i}`)}">${s.points[i]}</li>`).join('')}</ul>
    </div>
  </article>`;
}
