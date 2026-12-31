/** The extension of a file, without the dot, from its path on Stash's server (which may be a Windows one) */
export function getFileExtension(path: string): string | null {
  return path.match(/[^./\\][^/\\]*\.([^./\\]+)$/)?.[1] ?? null;
}
