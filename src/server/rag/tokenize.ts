const STOPWORDS = new Set(
  "a an and are as at be but by for from has have in is it its of on or that the this to was were will with you your our we they their them can do does not no up".split(" "),
);

/** Lowercase, split on non-alphanumerics (keeps "ip57", "5.3" -> "5", "3"), drop stopwords. */
export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9$]+/)
    .filter((t) => t.length > 0 && !STOPWORDS.has(t));
}

export const estimateTokens = (text: string) => Math.ceil(text.split(/\s+/).filter(Boolean).length * 1.3);

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
