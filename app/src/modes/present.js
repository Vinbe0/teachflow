// Present mode: clean slide, change slides by swipe or voice.
// Owner: Achmatylla Nassimi.
// TODO(Achmatylla): "go to slide 5", smooth slide transition, keep the last slide when switching back.
import { deck, renderSlide } from '../core/slides.js';

export default {
  id: 'present',
  label: 'Present',
  render: state => renderSlide(state),
  commands: [
    { phrase: 'next slide', example: 'next slide', run: (m, ctx) => ctx.go(1) },
    { phrase: /^(go back|previous slide)$/, example: 'go back', run: (m, ctx) => ctx.go(-1) },
  ],
  deckLength: deck.length,
};
