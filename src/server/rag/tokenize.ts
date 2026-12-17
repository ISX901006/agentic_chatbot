const STOPWORDS = new Set(
  "a an and are as at be but by for from has have in is it its of on or that the this to was were will with you your our we they their them can do does not no up".split(
    " ",
  ),
);

/** Minimal plural stemmer ("announcements" -> "announcement"); deliberately conservative. */
export function stem(token: string): string {
  if (token.length > 4 && token.endsWith("ies")) return `${token.slice(0, -3)}y`;
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss") && !token.endsWith("us"))
    return token.slice(0, -1);
  return token;
}

/** Lowercase, split on non-alphanumerics (keeps "ip57", "5.3" -> "5", "3"), drop stopwords, stem plurals. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9$]+/)
    .filter((t) => t.length > 0 && !STOPWORDS.has(t))
    .map(stem);
}

export const estimateTokens = (text: string) =>
  Math.ceil(text.split(/\s+/).filter(Boolean).length * 1.3);

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
