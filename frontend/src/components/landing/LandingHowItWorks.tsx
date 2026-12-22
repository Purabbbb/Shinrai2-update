import { useState } from 'react';

const STEPS = [
  {
    num: '01',
    title: "Tell us what's wrong",
    description:
      'Pick your block, describe the problem, add a photo if it helps. Relevant help articles appear while you type.',
  },
  {
    num: '02',
    title: 'We check it first',
    description:
      'Anything urgent or sensitive, like safety, ragging, harassment or mental health, is flagged straight away and handled privately.',
  },
  {
    num: '03',
    title: 'The right person picks it up',
    description:
      'Your mentor reviews it, then the responsible department takes over with a deadline. Confidential cases go straight to the welfare or security heads.',
  },
  {
    num: '04',
    title: 'Fixed, and you confirm',
    description:
      "Staff add notes and evidence. You confirm it worked, or reopen it if it didn't.",
  },
];

export function LandingHowItWorks() {
  const [activeIdx, setActiveIdx] = useState(0);

  return (
    <section id="how-it-works" className="lp-navy-band" aria-labelledby="lp-how-heading">
      <div className="lp-container">
        <div className="lp-how-head">
          <h2 id="lp-how-heading" className="lp-h2 lp-h2-white">
            From report to <em>resolution</em>
          </h2>
          <p className="lp-how-sub">
            Every ticket follows a clear path with real ownership, deadlines and confirmation from you.
          </p>
        </div>

        <div className="lp-how-grid">
          {STEPS.map((step, idx) => (
            <article
              key={step.num}
              className={`lp-how-step${idx === activeIdx ? ' is-active' : ''}`}
              onMouseEnter={() => setActiveIdx(idx)}
              onClick={() => setActiveIdx(idx)}
            >
              <div className="lp-how-num" aria-hidden="true">
                {step.num}
              </div>
              <h3 className="lp-how-title">{step.title}</h3>
              <p className="lp-how-desc">{step.description}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
