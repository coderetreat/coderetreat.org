#!/usr/bin/env node
// Prints the moderators of events as deduplicated, alphabetically sorted <li> items.
//
// Usage:
//   node scripts/print_moderators_html.js                 # all of _data/events/*.json
//   node scripts/print_moderators_html.js _data/events/2012-*.json   # only some files
//   node scripts/print_moderators_html.js some/dir        # every *.json in a directory
//
// Names are compared after removing accents, punctuation and extra spaces and
// lowercasing, so "José  Pérez", "jose perez" and "José Pérez." count as one person.
// When the same person appears both with and without a url, the entry with a url wins.
const { readFileSync, readdirSync, statSync } = require("fs");
const path = require("path");

const defaultDir = path.join(__dirname, "..", "_data", "events");

const collectFiles = (args) => {
  const targets = args.length ? args : [defaultDir];
  return targets.flatMap((target) =>
    statSync(target).isDirectory()
      ? readdirSync(target)
          .filter((f) => f.endsWith(".json"))
          .map((f) => path.join(target, f))
      : [target]
  );
};

const tidy = (s) => String(s || "").replace(/\s+/g, " ").trim();

const comparisonKey = (name) =>
  tidy(
    name
      .normalize("NFKD")
      .replace(/\p{M}/gu, "") // accents
      .replace(/[^\p{L}\p{N}\s]/gu, " ") // punctuation
  ).toLowerCase();

const escapeHtml = (s) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const run = () => {
  // key -> Map("name\u0000url" -> { name, url, count, firstSeen })
  const people = new Map();
  let seen = 0;

  for (const file of collectFiles(process.argv.slice(2))) {
    let event;
    try {
      event = JSON.parse(readFileSync(file, "utf8"));
    } catch (e) {
      console.error(`Skipping ${file}: ${e.message}`);
      continue;
    }
    for (const moderator of event.moderators || []) {
      const name = tidy(moderator && moderator.name);
      if (!name) continue;
      const key = comparisonKey(name);
      if (!key) continue;
      const url = tidy(moderator.url);
      if (!people.has(key)) people.set(key, new Map());
      const variants = people.get(key);
      const variantKey = `${name}\u0000${url}`;
      if (!variants.has(variantKey))
        variants.set(variantKey, { name, url, count: 0, firstSeen: seen++ });
      variants.get(variantKey).count++;
    }
  }

  // Pick one variant per person: has a url > used most often > seen first.
  const chosen = [...people.entries()].map(([key, variants]) => {
    const best = [...variants.values()].sort(
      (a, b) =>
        Boolean(b.url) - Boolean(a.url) ||
        b.count - a.count ||
        a.firstSeen - b.firstSeen
    )[0];
    return { key, ...best };
  });

  chosen.sort((a, b) => a.key.localeCompare(b.key));

  for (const { name, url } of chosen) {
    const label = escapeHtml(name);
    console.log(
      url ? `<li><a href="${escapeHtml(url)}">${label}</a></li>` : `<li>${label}</li>`
    );
  }
  console.error(`${chosen.length} unique moderators`);
};

run();