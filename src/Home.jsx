import {useEffect, useMemo, useRef, useState} from 'react';
import {API_BASE_URL, imageUrl} from './config.js';
import {track} from './lib/analytics.js';
import {linkIsLive} from './lib/posts.js';
import {hueSortKey} from './lib/color.js';
import {ABOUT, FEATURED, GITHUB_URL, LINKEDIN_URL, NAME, RESUME_URL, TAGLINE} from './profile.js';
import {photoAlt, photoTitle} from './lib/photoTitle.js';

const STRIP_SIZE = 10;

/** Evenly spaced picks across the hue-sorted gallery, so the strip reads as a gradient. */
function photoStrip(images) {
  const sorted = [...images].sort((a, b) => hueSortKey(a.color) - hueSortKey(b.color));
  if (sorted.length <= STRIP_SIZE) return sorted;
  const step = sorted.length / STRIP_SIZE;
  return Array.from({length: STRIP_SIZE}, (_, i) => sorted[Math.floor(i * step)]);
}

function FeaturedCard({project}) {
  const live = linkIsLive(project.url);
  const media = project.image ? (
    <img src={project.image} alt={`${project.title} screenshot`} loading="lazy" />
  ) : (
    <div className="feature-placeholder" aria-hidden="true">
      <span>passkey → SSO → apps</span>
    </div>
  );
  return (
    <article className="feature-card">
      {live ? (
        <a className="feature-media" href={project.url}>{media}</a>
      ) : (
        <div className="feature-media">{media}</div>
      )}
      <div className="feature-body">
        <h3>{live ? <a href={project.url}>{project.title}</a> : project.title}</h3>
        <p>{project.blurb}</p>
        {project.source && (
          <a className="feature-source" href={project.source} target="_blank" rel="noreferrer">
            Source on GitHub ↗
          </a>
        )}
      </div>
    </article>
  );
}

/** Contact form; messages land in the admin's Messages tab (no address shown here). */
function ContactForm() {
  const [state, setState] = useState('idle');
  const [error, setError] = useState(null);
  const openedAt = useRef(Date.now());

  const submit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    setState('sending');
    setError(null);
    try {
      const res = await fetch(`${API_BASE_URL}/api/contact`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          name: form.get('name'),
          email: form.get('email'),
          message: form.get('message'),
          website: form.get('website'),
          elapsedMs: Date.now() - openedAt.current
        })
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? 'Something went wrong — please try again.');
      track('generate_lead', {method: 'contact_form'});
      setState('sent');
    } catch (err) {
      setError(err.message);
      setState('idle');
    }
  };

  if (state === 'sent') {
    return <p className="contact-sent">Thanks — your message is on its way. I'll reply by email.</p>;
  }
  return (
    <form className="contact-form" onSubmit={submit}>
      <div className="contact-row">
        <label>
          Name
          <input name="name" autoComplete="name" maxLength={120} />
        </label>
        <label>
          Your email <span className="req">(required, only used to reply)</span>
          <input name="email" type="email" autoComplete="email" required maxLength={200} />
        </label>
      </div>
      <label>
        Message
        <textarea name="message" rows={5} required maxLength={5000} />
      </label>
      {/* Honeypot: hidden from people, tempting to bots. */}
      <input className="hp" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      {error && <p className="contact-error">{error}</p>}
      <button className="pill primary" type="submit" disabled={state === 'sending'}>
        {state === 'sending' ? 'Sending…' : 'Send message'}
      </button>
    </form>
  );
}

/** Landing page: who Gino is first, then featured work, then the photography. */
export default function Home({images, showBlog}) {
  const strip = useMemo(() => photoStrip(images ?? []), [images]);
  // Only offer the form when the Worker has the contact endpoint deployed.
  const [contact, setContact] = useState(false);
  useEffect(() => {
    if (!API_BASE_URL) return;
    fetch(`${API_BASE_URL}/api/contact`)
      .then((r) => (r.ok ? r.json() : {}))
      .then((json) => setContact(json.enabled === true))
      .catch(() => {});
  }, []);
  return (
    <main className="home">
      <section className="about" aria-labelledby="about-name">
        <h1 id="about-name">{NAME}</h1>
        {/* Non-breaking hyphen keeps "self-hosting" on one line. */}
        <p className="tagline">{TAGLINE.replace('self-hosting', 'self\u2011hosting')}</p>
        <div className="about-text">
          {ABOUT.map((para) => (
            <p key={para.slice(0, 24)}>{para}</p>
          ))}
        </div>
        <div className="about-links">
          <a className="pill primary" href={LINKEDIN_URL} target="_blank" rel="noreferrer">
            LinkedIn
          </a>
          <a className="pill" href={GITHUB_URL} target="_blank" rel="noreferrer">
            GitHub
          </a>
          {contact && (
            <a className="pill" href="#contact">
              Contact
            </a>
          )}
          {RESUME_URL && (
            <a className="pill" href={RESUME_URL} download>
              Resume (PDF)
            </a>
          )}
        </div>
      </section>

      <section className="featured" aria-labelledby="featured-title">
        <div className="section-head">
          <h2 id="featured-title">Featured projects</h2>
          <a href="/projects/">All projects →</a>
        </div>
        <div className="feature-grid">
          {FEATURED.map((project) => (
            <FeaturedCard key={project.title} project={project} />
          ))}
        </div>
      </section>

      {strip.length > 0 && (
        <section className="photo-teaser" aria-labelledby="photos-title">
          <div className="section-head">
            <h2 id="photos-title">Photography</h2>
            <a href="/photography/">See the gallery →</a>
          </div>
          <a className="photo-strip" href="/photography/" aria-label="Open the photography gallery">
            {strip.map((img) => (
              <img
                key={img.name}
                src={imageUrl(img.name, {thumb: true, v: img.v})}
                alt={photoAlt(img)}
                loading="lazy"
                style={{background: `rgb(${img.color.join(',')})`}}
              />
            ))}
          </a>
        </section>
      )}

      {contact && (
        <section className="contact" id="contact" aria-labelledby="contact-title">
          <div className="section-head">
            <h2 id="contact-title">Contact</h2>
          </div>
          <p className="contact-intro">
            Want to talk identity architecture, a role, or homebrew? Send a note, or reach me on{' '}
            <a href={LINKEDIN_URL} target="_blank" rel="noreferrer">LinkedIn</a>.
          </p>
          <ContactForm />
        </section>
      )}

      <footer className="home-footer">
        <a href="/projects/">Projects</a>
        <a href="/photography/">Photography</a>
        {showBlog && <a href="/blog/">Blog</a>}
        {contact && <a href="#contact">Contact</a>}
        <a href={LINKEDIN_URL} target="_blank" rel="noreferrer">LinkedIn</a>
        <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </main>
  );
}
