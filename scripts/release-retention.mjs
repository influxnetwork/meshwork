// Decides which stored release files have aged out, so the update storage holds only the newest
// few versions instead of every version ever published.

/** Orders two versions such as 1.2.3 and 1.2.10 by their numeric parts, oldest first. */
export function compareVersions(a, b) {
  const [x, y] = [a.split('.').map(Number), b.split('.').map(Number)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}

/**
 * The stored keys that belong to versions older than the newest `keep` versions.
 *
 * Only keys named <prefix><productName>-<version>-... count as release files; anything else in
 * the storage (update manifests, current.json) is never returned. Files listed in `protect` are
 * kept whatever their version, and so is every other file of the same version: a one-platform
 * publish can leave the download page offering an older installer for the other platform.
 */
export function staleKeys(keys, { prefix, productName, keep, protect = [] }) {
  const versionOf = (name) => (name.startsWith(`${productName}-`) ? /^(\d+\.\d+\.\d+)-/.exec(name.slice(productName.length + 1))?.[1] : undefined);
  const releases = keys
    .filter((key) => key.startsWith(prefix))
    .map((key) => ({ key, version: versionOf(key.slice(prefix.length)) }))
    .filter((r) => r.version);
  const versions = [...new Set(releases.map((r) => r.version))].sort(compareVersions);
  const kept = new Set([...versions.slice(-keep), ...protect.map(versionOf).filter(Boolean)]);
  return releases.filter((r) => !kept.has(r.version)).map((r) => r.key);
}
