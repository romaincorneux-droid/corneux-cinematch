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
        poster_path TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (soiree_id) REFERENCES soirees(id) ON DELETE CASCADE,
        FOREIGN KEY (membre_id) REFERENCES membres(id) ON DELETE CASCADE,
        UNIQUE (soiree_id, tmdb_id)
    );
    CREATE TABLE IF NOT EXISTS votes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        proposition_id INTEGER NOT NULL,
        membre_id INTEGER NOT NULL,
        choix TEXT NOT NULL CHECK (choix IN ('oui', 'non', 'deja_vu')),
        FOREIGN KEY (proposition_id) REFERENCES propositions(id) ON DELETE CASCADE,
        FOREIGN KEY (membre_id) REFERENCES membres(id) ON DELETE CASCADE,
        UNIQUE (proposition_id, membre_id)
    );
    CREATE TABLE IF NOT EXISTS questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        soiree_id INTEGER NOT NULL,
        auteur_id INTEGER NOT NULL,
        destinataire_id INTEGER NOT NULL,
        question TEXT NOT NULL CHECK (length(trim(question)) > 0),
        reponse TEXT,
        FOREIGN KEY (soiree_id) REFERENCES soirees(id) ON DELETE CASCADE,
        FOREIGN KEY (auteur_id) REFERENCES membres(id) ON DELETE CASCADE,
        FOREIGN KEY (destinataire_id) REFERENCES membres(id) ON DELETE CASCADE,
        CHECK (auteur_id <> destinataire_id),
        UNIQUE (soiree_id, auteur_id, destinataire_id)
    );
`);

const colonnesPropositions = await db.execute('PRAGMA table_info(propositions);');
if (!colonnesPropositions.rows.some((row) => row.name === 'poster_path')) {
    await db.execute("ALTER TABLE propositions ADD COLUMN poster_path TEXT NOT NULL DEFAULT '';");
}

