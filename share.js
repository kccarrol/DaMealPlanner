/* Meal Planner: share links (SHOP-8). Pure functions; no DOM.
   The list travels inside the link, so no server is needed: #list= then the list as compact
   JSON, UTF-8, base64url (letters, digits, - and _, so the link survives texting apps).

   encodeShare(data)  -> the text after "#list="
   decodeShare(text)  -> { t: title, g: [[aisle label, [[name, detail?], …]], …] }, or throws an
                         Error with a plain-language message */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MP = Object.assign(root.MP || {}, factory());
})(typeof self !== "undefined" ? self : this, function () {
"use strict";

const BAD = "This shared list link is incomplete or damaged. Ask for the link to be sent again.";

function toB64url(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromB64url(s) {
  const bin = atob(s.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
}

const encodeShare = data => toB64url(JSON.stringify({ v: 1, t: data.t, g: data.g }));

const str = (x, max) => typeof x === "string" && x.length <= max;
function decodeShare(text) {
  let d;
  try { d = JSON.parse(fromB64url(String(text || "").trim())); } catch (e) { throw new Error(BAD); }
  const ok = d && d.v === 1 && str(d.t, 120) && Array.isArray(d.g) && d.g.length <= 20 &&
    d.g.every(g => Array.isArray(g) && str(g[0], 60) && Array.isArray(g[1]) && g[1].length <= 300 &&
      g[1].every(l => Array.isArray(l) && l.length >= 1 && l.length <= 2 && str(l[0], 120) && (l.length === 1 || str(l[1], 300))));
  if (!ok) throw new Error(BAD);
  return { t: d.t, g: d.g };
}

return { encodeShare, decodeShare };
});
