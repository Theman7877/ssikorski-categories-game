// Shared between the Worker (scoring) and the browsers (live hints).
export const ROUNDS = 3;
export const CATS_PER_ROUND = 8;
export const MAX_PLAYERS = 12;

export function norm(s) {
  return String(s || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripArticle(n) {
  return n.replace(/^(the|a|an) (?=\S)/, "");
}

// An answer is fine if it starts with the letter, with or without a leading "the/a/an".
export function startsOk(s, letter) {
  const n = norm(s);
  if (!n) return false;
  const l = letter.toLowerCase();
  return n[0] === l || stripArticle(n)[0] === l;
}

// Key used to decide whether two answers are "the same".
export function dupKey(s) {
  let n = stripArticle(norm(s)).replace(/ /g, "");
  if (n.length > 3 && n.endsWith("s")) n = n.slice(0, -1);
  return n;
}
