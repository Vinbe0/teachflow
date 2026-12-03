// Present mode: clean slide, change slides by swipe or voice.
// Owner: Nurassyl Mauletkali.
import { renderSlide } from '../core/slides.js';

export default {
  id: 'present',
  label: 'Present',
  render: state => renderSlide(state),
  commands: [
    { phrase: /^go to slide (-?\d+(?:\.\d+)?)$/, example: 'go to slide 5', run: (m, ctx) => ctx.goToSlide(Number(m[1])) },
    { phrase: 'next slide', example: 'next slide', run: (m, ctx) => ctx.go(1) },
    { phrase: /^(go back|previous slide)$/, example: 'go back', run: (m, ctx) => ctx.go(-1) },
  ],
};
