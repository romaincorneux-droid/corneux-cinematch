import { createClient } from '@libsql/client';

const tursoUrl = process.env.TURSO_DATABASE_URL?.trim();
export const typeBase = tursoUrl ? 'Turso' : 'fichier local';

export const db = createClient({
    url: tursoUrl || 'file:server/cinematch.db',
    authToken: process.env.TURSO_AUTH_TOKEN || undefined,
});

await db.executeMultiple(`
    CREATE TABLE IF NOT EXISTS soirees (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        nom TEXT NOT NULL,
        date DATE NOT NULL
    );
    CREATE TABLE IF NOT EXISTS membres (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        prenom TEXT NOT NULL,
        soiree_id INTEGER NOT NULL,
        FOREIGN KEY (soiree_id) REFERENCES soirees(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS propositions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        soiree_id INTEGER NOT NULL,
        membre_id INTEGER NOT NULL,
        tmdb_id INTEGER NOT NULL,
        titre TEXT NOT NULL,
        resume TEXT NOT NULL,
        date_sortie TEXT NOT NULL,
        FOREIGN KEY (soiree_id) REFERENCES soirees(id) ON DELETE CASCADE,
        FOREIGN KEY (membre_id) REFERENCES membres(id) ON DELETE CASCADE,
        UNIQUE (soiree_id, tmdb_id)
    );
`);


