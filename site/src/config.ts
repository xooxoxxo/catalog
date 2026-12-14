export const REPO_OWNER = "xooxoxxo";
export const REPO_NAME = "catalog";
export const REPO_URL = `https://github.com/${REPO_OWNER}/${REPO_NAME}`;
// Set only after verifying the public, signed artifact and its digest.
export function installTarget(asset?: string) {
  const published =
    asset?.startsWith(REPO_URL + "/releases/download/") &&
    /^v\d+\.\d+\.\d+\/[A-Za-z0-9._%+-]+\.dmg$/.test(asset.slice((REPO_URL + "/releases/download/").length));
  return published
    ? { url: asset!, label: "Download for macOS", nav: "Download", metadata: { downloadUrl: asset } }
    : {
        url: REPO_URL + "#install",
        label: "Build from source",
        nav: "Build guide",
        metadata: { installUrl: REPO_URL + "#install" },
      };
}
export const INSTALL = installTarget(import.meta.env.PUBLIC_CATALOG_VERIFIED_DMG);
export const INSTALL_URL = INSTALL.url;
export const SITE_URL = "https://getcatalog.app";
export const STAR_FLOOR = 0;
export const XO_URL = "https://xo.vision";
export const JOVIAN_URL = "https://jovian.company";
