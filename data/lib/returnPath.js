/* A `?return=` value from a link, accepted only as a path on this site, so a
   crafted link cannot bounce the user to another host after a save or Back.
   Returns the path, or "" when it is missing or not same-site. */
export function safeReturnPath(value) {
  const path = String(value || "");
  if (!path.startsWith("/")) return "";
  /* "//host" and "/\host" are protocol-relative: browsers treat them as
     another site. */
  if (path.startsWith("//") || path.startsWith("/\\")) return "";
  return path;
}
