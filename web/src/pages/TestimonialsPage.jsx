import React from 'react';

const principles = [
  { title: 'Clarity first', text: 'Signals are presented with their market and status so you can understand what is being suggested.' },
  { title: 'Room to decide', text: 'A prediction is information, not an instruction. You choose whether it fits your own limits.' },
  { title: 'Honest outcomes', text: 'Results should be reviewed over time, including losing runs and skipped markets.' },
];

export default function TestimonialsPage() {
  return (
    <main className="page-wrap principles-page">
      <section className="page-intro">
        <h1>How we work</h1>
        <p>We focus on readable signals, useful context, and a clear view of uncertainty, not promises about future results.</p>
      </section>
      <section className="testimonial-grid principles-grid" aria-label="Platform principles">
        {principles.map((item) => (
          <article className="testimonial-card principle-card" key={item.title}>
            <h2>{item.title}</h2>
            <p>{item.text}</p>
          </article>
        ))}
      </section>
      <section className="principles-note">
        <div><strong>Predictions are uncertain.</strong><p>Review the public history, set limits that work for you, and never stake money you cannot afford to lose.</p></div>
        <a className="cinematic-text-link" href="history.html">View the track record</a>
      </section>
    </main>
  );
}
