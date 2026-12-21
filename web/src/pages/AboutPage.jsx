import React from 'react';

export default function AboutPage() {
  return (
    <main className="page-wrap about-page">
      <section className="page-intro">
        <h1>About Emmy-Bet</h1>
        <p>Emmy-Bet publishes predictions for Bet9ja's 49ja draws, real football and virtual football, and keeps the result of each one.</p>
      </section>
      <article className="content-card plain-article">
        <h2>What we do</h2>
        <p>Before each 49ja draw we work out a pick for every market from past draws. When the draw comes out, the pick is marked won, lost or skipped. Football predictions cover six competitions.</p>
        <h2>What you can check</h2>
        <p>Recorded picks sit beside the actual numbers on the <a href="history.html">results page</a>, losing runs included. <a href="record.html">Our record</a> compares them with what random picks would have won.</p>
        <h2>What we do not promise</h2>
        <p>No prediction can guarantee a win. You decide whether to play, how much to stake and when to stop.</p>
        <div className="home-actions">
          <a className="btn btn-primary" href="free-trial.html">Try the free market</a>
          <a className="btn btn-secondary" href="guide.html">Read the prediction guide</a>
        </div>
      </article>
    </main>
  );
}
