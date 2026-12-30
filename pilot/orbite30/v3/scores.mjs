// Synchronous local scoreboard over the Pico server's players table.
const GAMES = new Set(['orbite', 'puzzle', 'fusion', 'arcade', 'pico']);

// Canonical challenge codes emitted by ../Orbite-30.html and the creator-game
// frame. Creator tags are SHA-256-derived from each unmodified engine source.
const CODE_PATTERNS = Object.freeze({
  orbite: /^O30-1-1-A4C9D231-[0-9A-F]{8}$/,
  puzzle: /^PUZZLE-1-69F1CADD-[123]-[0-9A-F]{8}$/,
  fusion: /^FUSION-1-446294B4-[123]-[0-9A-F]{8}$/,
  arcade: /^ARCADE-1-8CD652CF-[123]-[0-9A-F]{8}$/,
});

// Game scores beyond this are not plausible human attempts.
const MAX_SCORE = 1_000_000;

export function scoreboard(db) {
  if (!db || typeof db.exec !== 'function' || typeof db.prepare !== 'function') {
    throw new TypeError('scoreboard requires a synchronous SQLite database');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS scores (
      uid TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
      game TEXT NOT NULL CHECK (game IN ('orbite', 'puzzle', 'fusion', 'arcade')),
      score INTEGER NOT NULL CHECK (score >= 0),
      code TEXT NOT NULL,
      at INTEGER NOT NULL,
      PRIMARY KEY (uid, game)
    );
    CREATE INDEX IF NOT EXISTS scores_ranking ON scores(game, score);
  `);

  function save(uid, game, score, code) {
    if (!GAMES.has(game)) throw new Error('Unknown game.');
    if (game === 'pico') throw new Error('pico scores are derived from saved progress.');
    if (typeof uid !== 'string' || uid.length === 0) throw new Error('Invalid player.');
    if (!Number.isSafeInteger(score) || score > MAX_SCORE) throw new Error('Invalid score.');
    if (game === 'puzzle' ? score <= 0 : score < 0) throw new Error('Invalid score.');
    if (typeof code !== 'string' || !CODE_PATTERNS[game].test(code)) throw new Error('Invalid challenge code.');

    const player = db.prepare('SELECT id FROM players WHERE id = ?').get(uid);
    if (!player) throw new Error('Unknown player.');

    // Keep the single best result per player and game. An equal score does not
    // replace the existing record (nor its challenge code).
    const better = game === 'puzzle' ? 'excluded.score < scores.score' : 'excluded.score > scores.score';
    db.prepare(`
      INSERT INTO scores (uid, game, score, code, at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (uid, game) DO UPDATE SET
        score = excluded.score,
        code = excluded.code,
        at = excluded.at
      WHERE ${better}
    `).run(uid, game, score, code, Date.now());
  }

  function list(game) {
    if (!GAMES.has(game)) throw new Error('Unknown game.');

    if (game === 'pico') {
      const ranked = [];
      for (const row of db.prepare('SELECT name, skin, progress FROM players').all()) {
        let progress;
        try { progress = JSON.parse(row.progress); } catch { continue; }
        if (!progress || !Array.isArray(progress.won)) continue;
        ranked.push({ name: row.name, skin: row.skin, score: progress.won.length, code: '' });
      }
      ranked.sort((a, b) => b.score - a.score
        || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0)
        || (a.skin - b.skin));
      return ranked.slice(0, 10);
    }

    const direction = game === 'puzzle' ? 'ASC' : 'DESC';
    const valid = game === 'puzzle' ? 's.score > 0' : 's.score >= 0';
    return db.prepare(`
      SELECT p.name, p.skin, s.score, s.code
      FROM scores s
      JOIN players p ON p.id = s.uid
      WHERE s.game = ? AND ${valid}
      ORDER BY s.score ${direction}, s.at ASC, p.name COLLATE NOCASE ASC, s.uid ASC
      LIMIT 10
    `).all(game).map((row) => ({
      name: row.name,
      skin: row.skin,
      score: row.score,
      code: row.code,
    }));
  }

  return { save, list };
}
