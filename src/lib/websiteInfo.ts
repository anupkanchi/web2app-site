// Utility for automatic website metadata derivation and protocol handling

export function cleanUrlDisplay(url: string): string {
  if (!url) return '';
  return url.replace(/^https?:\/\//i, '').replace(/^\/\//, '');
}

export function normalizeUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed.replace(/^\/\//, '')}`;
}

export function extractDomain(urlOrDomain: string): string {
  const clean = cleanUrlDisplay(urlOrDomain);
  const hostPart = clean.split(/[/?#:]/)[0].toLowerCase();
  return hostPart.replace(/^www\./i, '');
}

export function deriveWebsiteName(urlOrDomain: string): string {
  const domain = extractDomain(urlOrDomain);
  if (!domain) return '';

  const parts = domain.split('.');
  let mainName = parts[0] || '';

  // Handle two-part TLDs like co.uk, com.au, org.uk
  if (parts.length > 2 && ['co', 'com', 'org', 'net', 'edu', 'gov'].includes(parts[parts.length - 2])) {
    mainName = parts[parts.length - 3] || parts[0];
  } else if (parts.length > 1) {
    mainName = parts[parts.length - 2];
  }

  // Replace dashes, underscores, and dots with spaces
  const cleanTokens = mainName.replace(/[-_.]+/g, ' ').trim();
  if (!cleanTokens) return '';

  return cleanTokens
    .split(' ')
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

export function deriveWebsiteDescription(appName: string, urlOrDomain: string): string {
  const domain = extractDomain(urlOrDomain);
  const name = appName.trim() || deriveWebsiteName(urlOrDomain) || 'Application';
  if (!domain) return '';
  return `Official mobile application for ${name} (${domain}), packaged with high-speed WebView acceleration and responsive navigation.`;
}

export function cleanExtractedTitle(rawTitle: string): string {
  if (!rawTitle) return '';
  // Often titles are "Stripe | Financial Infrastructure" or "Hacker News - Tech & Science"
  const splitters = [' | ', ' - ', ' – ', ' — ', ' :: ', ' • '];
  for (const sp of splitters) {
    if (rawTitle.includes(sp)) {
      const segments = rawTitle.split(sp).map((s) => s.trim()).filter(Boolean);
      if (segments.length > 0) {
        // Return first or shortest meaningful segment (usually the brand/app name)
        const shortest = [...segments].sort((a, b) => a.length - b.length)[0];
        if (shortest.length >= 2 && shortest.length <= 30) {
          return shortest;
        }
        return segments[0];
      }
    }
  }
  return rawTitle.slice(0, 45).trim();
}
