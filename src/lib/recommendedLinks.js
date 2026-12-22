// Recommended order and one-line descriptions for the Projects page. The
// admin's "Apply recommended" merges these into the editor (keeping each
// existing link's face image and motion); nothing is saved until Save. Until
// then, the Projects page applies the same merge for display (see
// ProjectsPortfolio), so the recommended order shows before it's saved.

export const RECOMMENDED = [
  {
    match: 'ginoclement.com/diagrams',
    title: 'Security & Identity Diagrams',
    url: 'https://ginoclement.com/diagrams/',
    description: 'A cross-referenced library of authentication, authorization and identity flows, drawn in Mermaid.',
    tag: 'identity'
  },
  {
    // The write-up lives in the blog (the old /homelab/ page was retired); the
    // Projects page hides this tile until that post is published.
    match: /ginoclement\.com\/(homelab|blog\/passkey-only-sso-homelab)/,
    title: 'Self-hosted platform',
    url: 'https://ginoclement.com/blog/passkey-only-sso-homelab/',
    description: 'Passkey-only SSO for browser access (Pocket ID, Traefik forward auth); GitOps deploys from Gitea through Komodo.',
    tag: 'infrastructure'
  },
  {
    match: 'ginoclement.com/terrain',
    title: 'Terrain → STL',
    url: 'https://ginoclement.com/terrain/',
    description: 'Turns any place on Earth into a printable 3D terrain model.',
    tag: '3D printing'
  },
  {
    match: 'draft.ginoclement.com',
    title: 'Draft',
    url: 'https://draft.ginoclement.com',
    description: 'A free public tap list for homebrew clubs and home kegerators.',
    tag: 'homebrewing'
  },
  {
    match: 'words.ginoclement.com',
    title: 'Words',
    url: 'https://words.ginoclement.com',
    description: 'An infinite multiplayer word game.',
    tag: 'game'
  },
  {
    match: 'ratcityhomebrewers.org',
    title: 'Rat City Homebrew Club',
    url: 'https://ratcityhomebrewers.org',
    description: 'Website for the Rat City Homebrew Club, a homebrewing club in Seattle.',
    tag: 'homebrewing'
  },
  {
    match: 'nutgames.ginoclement.com',
    title: 'Nut Games',
    url: 'https://nutgames.ginoclement.com',
    description: 'A free arcade of daily word puzzles.',
    tag: 'game'
  },
  {
    match: 'cribbage.ginoclement.com',
    title: 'Cribbage',
    url: 'https://cribbage.ginoclement.com',
    description: 'Counts and scores cribbage hands.',
    tag: 'game'
  },
  {
    match: 'beer.ginoclement.com',
    title: 'Beer Style Space',
    url: 'https://beer.ginoclement.com',
    description: 'Beer style guidelines explored with clustering and similarity maps.',
    tag: 'data viz'
  },
  {
    match: 'log.broker',
    title: 'log.broker',
    url: 'https://log.broker',
    description: 'Paste a log, get a report: error clusters, timelines and failing endpoints, in the browser.',
    tag: 'dev tools'
  },
  {
    match: 'seattle-graphs.vercel.app',
    title: 'Seattle Graphs',
    url: 'https://seattle-graphs.vercel.app',
    description: "A live dashboard of Seattle police reports and fire 911 calls from the city's open data.",
    tag: 'data viz'
  },
  {
    match: 'cryptoviz',
    title: 'Cryptoviz',
    url: 'https://cryptoviz-ten.vercel.app/',
    description: 'A bitcoin network explorer: live mempool, block history and network stats.',
    tag: 'data viz'
  }
];

// Descriptions for links that keep their saved position. Rifle Design stays
// where it is until Gino decides whether to remove or move it.
const DESCRIBE_IN_PLACE = [
  {
    match: 'rifle.design',
    description: 'Plan a rifle build part by part in 3D, with compatibility checks and price comparison.'
  }
];

function matches(link, match) {
  return match instanceof RegExp
    ? match.test(`${link.title} ${link.url}`)
    : link.url.replace(/^https?:\/\//, '').startsWith(match);
}

/** Recommended rows first (in order), then any other existing links. */
export function applyRecommended(links) {
  const remaining = [...links];
  const take = (match) => {
    const i = remaining.findIndex((l) => matches(l, match));
    return i === -1 ? null : remaining.splice(i, 1)[0];
  };
  const ordered = [];
  const hiddenAtEnd = [];
  for (const {match, hidden, ...fields} of RECOMMENDED) {
    const existing = take(match);
    if (hidden) {
      if (existing) hiddenAtEnd.push({...existing, hidden: true});
      continue;
    }
    if (!existing && !fields.url) continue;
    ordered.push({
      title: '',
      url: '',
      description: '',
      tag: '',
      ...existing,
      ...fields,
      hidden: existing?.hidden ?? false
    });
  }
  const described = remaining.map((link) => {
    const extra = DESCRIBE_IN_PLACE.find((d) => matches(link, d.match));
    return extra && !link.description ? {...link, description: extra.description} : link;
  });
  return [...ordered, ...described, ...hiddenAtEnd];
}
