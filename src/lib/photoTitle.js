// Visitor-facing names for photos. A title set in the admin wins; otherwise
// one is derived from the file name ("Blue_Glacier_4_Merged.jpg" → "Blue
// Glacier", "DowntownPikePlace.jpg" → "Downtown Pike Place"), dropping camera
// counters and processing suffixes. Bare camera names ("DSC_0113.jpg") fall
// back to the capture date.

const NOISE =
  /^(?:img|dsc[nf]?\d*|gopr\d+|dji|pxl|scene\d+|p\d+|merged|pano|pan|hdr|fused|edit(?:ed)?|final|copy|v\d+|\d+)$/i;

function takenLabel(img) {
  const t = img.exif?.takenAt;
  if (!t) return '';
  const d = new Date(typeof t === 'number' && t < 1e12 ? t * 1000 : t);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {month: 'long', year: 'numeric'});
}

/** The readable part of the file name, or '' when it's only camera noise. */
function nameWords(img) {
  const base = img.name.split('/').pop().replace(/\.[^.]+$/, '');
  return base
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[\s_\-()]+/)
    .filter((w) => w && !NOISE.test(w))
    .join(' ');
}

export function photoTitle(img) {
  if (img.title?.trim()) return img.title.trim();
  const words = nameWords(img);
  if (words) return words.charAt(0).toUpperCase() + words.slice(1);
  const when = takenLabel(img);
  return when ? `Photo from ${when}` : 'Photo';
}

/** Alt text: the title plus when it was taken, when known. */
export function photoAlt(img) {
  const title = photoTitle(img);
  const when = takenLabel(img);
  return when && !title.includes(when) ? `${title}, ${when}` : title;
}
