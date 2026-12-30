import { logoUrlFor } from "./brands.js";

const modules = import.meta.glob("./assets/logos/*", {
  eager: true,
  query: "?inline",
  import: "default",
});

const byFile = Object.fromEntries(
  Object.entries(modules).map(([path, url]) => [path.split("/").pop(), url]),
);

export function logoSrc(item) {
  const url = logoUrlFor(item);
  if (!url) return null;
  const file = url.split("/").pop();
  return byFile[file] || null;
}

export const logoDataMap = byFile;
