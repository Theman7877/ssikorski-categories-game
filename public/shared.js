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

// Avatars are emoji, except "stocking" (no Christmas stocking emoji exists) which is drawn as SVG.
const STOCKING = `<svg class="stk" viewBox="0 0 24 28" width="1em" height="1em" aria-label="stocking" style="vertical-align:-.12em"><path d="M7 5h10v12.5c0 1.6 1.4 2.4 3 3.2 2.1 1 3 2.2 3 3.7 0 1.5-1.2 2.6-3 2.6H11c-2.5 0-4.4-1.6-4.4-4.6L7 5z" fill="#c8102e"/><path d="M17 19.5c1.6.8 3 1.5 3 1.5 2 1 3 2.2 3 3.7 0 1.5-1.2 2.6-3 2.6h-4.5c2.4-.4 3-2.3 3-4.5z" fill="#f6c945" opacity=".95"/><rect x="5.5" y="2" width="13" height="5" rx="2.2" fill="#fff8e7"/></svg>`;
const GRINCH = `<svg class="stk" viewBox="0 0 24 24" width="1em" height="1em" aria-label="grinch" style="vertical-align:-.12em"><ellipse cx="12" cy="15.5" rx="8" ry="7.5" fill="#6cc04a"/><path d="M3.5 9.5C4.5 3 9 1.5 12 1.5S19.5 3 20.5 9.5z" fill="#c8102e"/><rect x="3" y="8.2" width="18" height="2.6" rx="1.3" fill="#fff8e7"/><circle cx="12" cy="1.8" r="1.6" fill="#fff8e7"/><ellipse cx="8.7" cy="13.6" rx="2" ry="1.7" fill="#f6e04a"/><ellipse cx="15.3" cy="13.6" rx="2" ry="1.7" fill="#f6e04a"/><circle cx="9.1" cy="13.8" r=".8" fill="#7d0a1c"/><circle cx="14.9" cy="13.8" r=".8" fill="#7d0a1c"/><path d="M6.2 11.4l5 1.3M17.8 11.4l-5 1.3" stroke="#2b5d1c" stroke-width="1.1" stroke-linecap="round"/><path d="M7.5 18.3c2.5 2 6.5 2 9 -.3" stroke="#2b5d1c" stroke-width="1.2" fill="none" stroke-linecap="round"/></svg>`;
const SLEIGH = `<svg class="stk" viewBox="0 0 28 24" width="1.15em" height="1em" aria-label="sleigh" style="vertical-align:-.12em"><path d="M3 6c0 6 2 10 6 11h14c1-3 .5-7-1-11h-3c0 3-1 5-3 5H9C8 11 7 9 7 6z" fill="#c8102e"/><path d="M5 17h18" stroke="#7d0a1c" stroke-width="1.4"/><path d="M2 20.5h20c3 0 4.5-1.5 4.5-3.5" stroke="#f6c945" stroke-width="2" fill="none" stroke-linecap="round"/><path d="M7 17.5v3M17 17.5v3" stroke="#f6c945" stroke-width="1.6"/><circle cx="13" cy="7" r="3" fill="#fff8e7"/><path d="M10.5 5.5a2.7 2.7 0 0 1 5 0z" fill="#e8344f"/><rect x="2.5" y="4" width="2.5" height="3" rx="1" fill="#f6c945"/></svg>`;
export const avHtml = (a) => (a === "stocking" ? STOCKING : a === "grinch" ? GRINCH : a === "sleigh" ? SLEIGH : a);
