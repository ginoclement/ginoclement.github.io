import {useMemo} from 'react';
import {imageUrl} from './config.js';
import {hueSortKey} from './lib/color.js';
import {ABOUT, FEATURED, GITHUB_URL, LINKEDIN_URL, NAME, RESUME_URL, TAGLINE} from './profile.js';

const STRIP_SIZE = 10;

/** Evenly spaced picks across the hue-sorted gallery, so the strip reads as a gradient. */
function photoStrip(images) {
  const sorted = [...images].sort((a, b) => hueSortKey(a.color) - hueSortKey(b.color));
  if (sorted.length <= STRIP_SIZE) return sorted;
  const step = sorted.length / STRIP_SIZE;
  return Array.from({length: STRIP_SIZE}, (_, i) => sorted[Math.floor(i * step)]);
}

function FeaturedCard({project}) {
  return (
    <article className="feature-card">
      <a className="feature-media" href={project.url}>
        {project.image ? (
          <img src={project.image} alt={`${project.title} screenshot`} loading="lazy" />
        ) : (
          <div className="feature-placeholder" aria-hidden="true">
            <span>passkey → SSO → apps</span>
          </div>
        )}
      </a>
      <div className="feature-body">
        <h3>
          <a href={project.url}>{project.title}</a>
        </h3>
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

/** Landing page: who Gino is first, then featured work, then the photography. */
export default function Home({images, showBlog}) {
  const strip = useMemo(() => photoStrip(images ?? []), [images]);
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
          {RESUME_URL ? (
            <a className="pill" href={RESUME_URL} download>
              Resume (PDF)
            </a>
          ) : (
            <span className="pill muted" title="Resume PDF coming soon">
              Resume (PDF) — coming soon
            </span>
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
                alt=""
                loading="lazy"
                style={{background: `rgb(${img.color.join(',')})`}}
              />
            ))}
          </a>
        </section>
      )}

      <footer className="home-footer">
        <a href="/projects/">Projects</a>
        <a href="/photography/">Photography</a>
        {showBlog && <a href="/blog/">Blog</a>}
        <a href={LINKEDIN_URL} target="_blank" rel="noreferrer">LinkedIn</a>
        <a href={GITHUB_URL} target="_blank" rel="noreferrer">GitHub</a>
      </footer>
    </main>
  );
}
