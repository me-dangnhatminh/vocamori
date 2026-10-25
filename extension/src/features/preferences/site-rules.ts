export type SiteMode = "blacklist" | "whitelist";
export type SiteRules = { blacklist?: string[]; whitelist?: string[] };

export function normalizeDomain(value: string): string {
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.hostname.toLowerCase() : "";
  } catch {
    return "";
  }
}

export function siteAllowed(domain: string, siteMode: string, siteRules: SiteRules): boolean {
  if (!domain) return false;
  const mode: SiteMode = siteMode === "whitelist" ? "whitelist" : "blacklist";
  const rules = Array.isArray(siteRules?.[mode]) ? siteRules[mode] || [] : [];
  const listed = rules.some(rule => domain === rule || domain.endsWith(`.${rule}`));
  return mode === "whitelist" ? listed : !listed;
}
