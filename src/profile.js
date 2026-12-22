// Who the site is about: the homepage About section and featured projects.
// No email or phone here on purpose — contact goes through LinkedIn.

export const NAME = 'Gino Clement';

export const TAGLINE =
  'Identity architect in Seattle. By day I decide who gets access to what. ' +
  'After hours: self-hosting, small web apps, homebrewing, winemaking, D&D.';

export const ABOUT = [
  "I'm Gino, an identity architect in Seattle. For 11 years I've designed identity platforms for large organizations, from sign-in for " +
    'millions of customers to workforce access and governance, on Okta, Auth0, SailPoint and ' +
    "more. I lead teams but stay hands-on, and I'm a CISSP.",
  'After hours, the same instincts go into everything else. I run a self-hosted platform at ' +
    'home with passkey sign-in everywhere it\u2019s supported, keep a growing library of security and identity flow ' +
    'diagrams, and build small web apps that solve real problems for a few people: a free tap ' +
    'list for homebrew clubs, a multiplayer word game, and a tool for planning D&D sessions and ' +
    'tracking miniatures. I 3D print a lot, which is how I ended up building a map maker that ' +
    'turns any place on Earth into a printable terrain model.',
  'I also brew on a 20-gallon electric system with my own yeast propagation setup, crushed a ' +
    'literal ton of grapes (2,200 lbs) for wine this fall, and take a lot of photos. You’ll find those here too.'
];

export const LINKEDIN_URL = 'https://www.linkedin.com/in/ginoclement/';
export const GITHUB_URL = 'https://github.com/ginoclement';
// Set to '/resume.pdf' (and add public/resume.pdf) once the resume is ready.
export const RESUME_URL = null;

export const FEATURED = [
  {
    title: 'Security & Identity Diagrams',
    url: '/diagrams/',
    source: 'https://github.com/ginoclement/diagrams',
    image: '/previews/diagrams.jpg',
    blurb:
      'A growing library of security and identity flow diagrams: OIDC and SAML sign-in, ' +
      'passkeys, provisioning, token exchange and more.'
  },
  {
    title: 'Self-hosted platform',
    // Links to the write-up once it's published; until then the card has no link.
    url: '/blog/passkey-only-sso-homelab/',
    image: null,
    blurb:
      'Dozens of containers deployed from Gitea through Komodo, with passkey-only SSO for ' +
      'browser access via Pocket ID and Traefik forward auth.'
  },
  {
    title: 'Terrain → STL',
    url: '/terrain/',
    source: 'https://github.com/ginoclement/terrain',
    image: '/previews/terrain.jpg',
    blurb: 'Turns any place on Earth into a printable 3D terrain model.'
  }
];
