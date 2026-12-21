import { BASE, LATEST_RELEASE, REPO } from "./pages.ts";

export interface NavLink {
  label: string;
  href: string;
}

/** The header's links, on the home page and on every docs page. */
export const navLinks: NavLink[] = [
  { label: "Download", href: `${BASE}download/` },
  { label: "Features", href: `${BASE}features/` },
  { label: "Command line", href: `${BASE}cli/` },
  { label: "Themes", href: `${BASE}creating-a-theme/` },
  { label: "What's new", href: `${BASE}whats-new/` },
];

export const footerLinks: NavLink[] = [
  { label: "GitHub", href: REPO },
  { label: "Releases", href: LATEST_RELEASE },
  { label: "Report a problem", href: `${REPO}/issues` },
  { label: "Security", href: `${REPO}/security/policy` },
  { label: "Contributing", href: `${REPO}/blob/main/CONTRIBUTING.md` },
  { label: "Design", href: `${BASE}design/` },
  { label: "Privacy", href: `${BASE}privacy/` },
];
