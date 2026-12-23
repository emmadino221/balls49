import React from 'react';
import PageBand from './PageBand.jsx';
import '../pages/public-pages.css';

// Terms and privacy: the section headings become a contents list beside the text.
export default function LegalPage({ title, text, updated, children }) {
  const sections = React.Children.toArray(children).map((section, index) => ({
    id: `section-${index + 1}`, heading: React.Children.toArray(section.props.children)[0].props.children, section }));
  return <main className="cp-page legal-page">
    <PageBand title={title} text={text}><span>Last updated</span><strong>{updated}</strong></PageBand>
    <div className="cp-wrap cp-body legal-layout">
      <nav className="legal-contents" aria-label="On this page"><h2>On this page</h2>
        <ol>{sections.map(({ id, heading }) => <li key={id}><a href={`#${id}`}>{heading}</a></li>)}</ol></nav>
      <article className="cp-panel legal-text">{sections.map(({ id, section }) => React.cloneElement(section, { id, key: id }))}</article>
    </div>
  </main>;
}
