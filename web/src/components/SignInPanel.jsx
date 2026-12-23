import React from 'react';
import '../pages/member-pages.css';

// What a private page shows before you sign in: what is inside, and the way in.
export default function SignInPanel({ title, text, points, owner }) {
  return <section className="signin-panel">
    <div><h2>{title}</h2><p>{text}</p>
      <div className="cp-call-actions">{owner ? <a className="btn cp-btn-main" href="predictions.html">Open owner sign-in</a>
        : <><a className="btn cp-btn-main" href="login.html">Log in</a><a className="btn cp-btn-line" href="signup.html">Create an account</a></>}</div></div>
    <ul>{points.map(point => <li key={point}>{point}</li>)}</ul>
  </section>;
}
