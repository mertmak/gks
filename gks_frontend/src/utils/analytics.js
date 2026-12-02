// Optional self-hosted Umami statistics. Nothing is loaded unless both build settings are given.
export const analyticsEnabled = Boolean(import.meta.env.VITE_UMAMI_URL && import.meta.env.VITE_UMAMI_WEBSITE_ID);

export function loadAnalytics() {
  if (!analyticsEnabled) return;
  const script = document.createElement('script');
  script.defer = true;
  script.src = `${import.meta.env.VITE_UMAMI_URL.replace(/\/$/, '')}/script.js`;
  script.dataset.websiteId = import.meta.env.VITE_UMAMI_WEBSITE_ID;
  script.dataset.excludeSearch = 'true';
  document.head.append(script);
}
