// Express 
import express from 'express';
import { db, typeBase } from './base.ts';

const tmdbToken = process.env.TMDB_TOKEN?.trim();
const jetonTmdb = tmdbToken ? 'présent' : 'absent';
const app = express();
app.use(express.json());

function estObjet(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

type DetailsFilm = {
    id: number;
    titre: string;
    resume: string;
    dateSortie: string;
};

async function recupererDetailsFilm(tmdbId: number): Promise<DetailsFilm> {
    if (!tmdbToken) {
        throw new Error('Jeton TMDB manquant sur le serveur.');
    }

    const response = await fetch(`https://api.themoviedb.org/3/movie/${tmdbId}`, {
        headers: { Authorization: `Bearer ${tmdbToken}` },
    });
    if (!response.ok) {
        throw new Error(`TMDB a répondu avec le statut HTTP ${response.status}.`);
    }

    const data: unknown = await response.json();
    if (!estObjet(data) || typeof data.id !== 'number' || typeof data.title !== 'string') {
        throw new Error('Réponse de détails TMDB invalide.');
    }

    return {
        id: data.id,
        titre: data.title,
        resume: typeof data.overview === 'string' ? data.overview : '',
        dateSortie: typeof data.release_date === 'string' ? data.release_date : '',
    };
}

// Vérification serveur et token TMDB
app.get('/api/sante', (_req, res) => {
  res.status(200).json({
    serveur: 'ok',
    jetonTmdb,
    base: typeBase,
  });
});

// Récupérer toutes les soirées
app.get('/api/soirees', async (_req, res) => {
    const resultat = await db.execute(
        'SELECT id, nom, date FROM soirees ORDER BY date DESC;');
    res.json(resultat.rows.map((row) => ({
        id: row.id,
        nom: row.nom,
        date: row.date,
    })));
});

// Récupérer une soirée par son identifiant, avec ses membres et propositions
app.get('/api/soirees/:id', async (req, res) => {
    const soireeId = Number(req.params.id);
    if (!Number.isSafeInteger(soireeId) || soireeId < 1) {
        res.status(400).json({ error: 'Identifiant de soirée invalide.' });
        return;
    }

    try {
        const resultatSoiree = await db.execute({
            sql: 'SELECT id, nom, date FROM soirees WHERE id = ?;',
            args: [soireeId],
        });
        const soiree = resultatSoiree.rows[0];
        if (!soiree) {
            res.status(404).json({ error: 'Soirée introuvable.' });
            return;
        }

        const [resultatMembres, resultatPropositions] = await Promise.all([
            db.execute({
                sql: 'SELECT id, prenom FROM membres WHERE soiree_id = ? ORDER BY id;',
                args: [soireeId],
            }),
            db.execute({
                sql: `SELECT p.id, p.tmdb_id, p.titre, p.resume, p.date_sortie, p.membre_id, m.prenom AS membre_prenom
                      FROM propositions p
                      JOIN membres m ON m.id = p.membre_id
                      WHERE p.soiree_id = ?
                      ORDER BY p.id;`,
                args: [soireeId],
            }),
        ]);

        res.json({
            soiree: {
                id: Number(soiree.id),
                nom: String(soiree.nom),
                date: String(soiree.date),
            },
            membres: resultatMembres.rows.map((row) => ({
                id: Number(row.id),
                prenom: String(row.prenom),
            })),
            propositions: resultatPropositions.rows.map((row) => ({
                id: Number(row.id),
                tmdbId: Number(row.tmdb_id),
                titre: String(row.titre),
                resume: String(row.resume),
                dateSortie: String(row.date_sortie),
                membreId: Number(row.membre_id),
                membrePrenom: String(row.membre_prenom),
            })),
        });
    } catch (error) {
        console.error('Erreur lors du chargement de la soirée :', error);
        res.status(500).json({ error: 'Erreur lors du chargement de la soirée.' });
    }
});

// Ajouter une proposition de film à une soirée
app.post('/api/soirees/:id/propositions', async (req, res) => {
    const soireeId = Number(req.params.id);
    if (!Number.isSafeInteger(soireeId) || soireeId < 1) {
        res.status(400).json({ error: 'Identifiant de soirée invalide.' });
        return;
    }

    const body: unknown = req.body;
    if (!estObjet(body)
        || typeof body.membreId !== 'number'
        || !Number.isSafeInteger(body.membreId)
        || body.membreId < 1
        || typeof body.tmdbId !== 'number'
        || !Number.isSafeInteger(body.tmdbId)
        || body.tmdbId < 1) {
        res.status(400).json({ error: 'Un membre et un film TMDB valides sont requis.' });
        return;
    }
    const membreId = body.membreId;
    const tmdbId = body.tmdbId;

    try {
        const resultatMembre = await db.execute({
            sql: 'SELECT id FROM membres WHERE id = ? AND soiree_id = ?;',
            args: [membreId, soireeId],
        });
        if (resultatMembre.rows.length === 0) {
            res.status(404).json({ error: 'Ce membre ne fait pas partie de cette soirée.' });
            return;
        }
    } catch (error) {
        console.error('Erreur lors de la vérification du membre :', error);
        res.status(500).json({ error: 'Erreur lors de la vérification du membre.' });
        return;
    }

    let film: DetailsFilm;
    try {
        film = await recupererDetailsFilm(tmdbId);
    } catch (error) {
        console.error('Erreur lors de la récupération du film TMDB :', error);
        res.status(502).json({ error: 'Impossible de vérifier ce film auprès de TMDB.' });
        return;
    }

    try {
        const resultat = await db.execute({
            sql: `INSERT INTO propositions (soiree_id, membre_id, tmdb_id, titre, resume, date_sortie)
                  VALUES (?, ?, ?, ?, ?, ?)
                  ON CONFLICT (soiree_id, tmdb_id) DO NOTHING;`,
            args: [soireeId, membreId, film.id, film.titre, film.resume, film.dateSortie],
        });
        if (resultat.rowsAffected === 0) {
            res.status(409).json({ error: 'Ce film est déjà proposé pour cette soirée.' });
            return;
        }
        if (resultat.lastInsertRowid === undefined) {
            throw new Error('La base de données n’a pas renvoyé l’identifiant de la proposition.');
        }

        res.status(201).json({
            proposition: {
                id: Number(resultat.lastInsertRowid),
                tmdbId: film.id,
                titre: film.titre,
                resume: film.resume,
                dateSortie: film.dateSortie,
                membreId,
            },
        });
    } catch (error) {
        console.error('Erreur lors de la création de la proposition :', error);
        res.status(500).json({ error: 'Erreur lors de la création de la proposition.' });
    }
});

//Créer une soirée
app.post('/api/soirees', async (req, res) => {
    let tx: Awaited<ReturnType<typeof db.transaction>> | undefined;
    let transactionCommitted = false;

    try {
        tx = await db.transaction('write');
        const { lastInsertRowid } = await tx.execute({
            sql: 'INSERT INTO soirees (nom, date) VALUES (?, ?);',
            args: [req.body.nom, req.body.date]
        });
        for (const prenom of req.body.membres)
            await tx.execute({
                sql: 'INSERT INTO membres (prenom, soiree_id) VALUES (?, ?);',
                args: [prenom, lastInsertRowid]
            });

        if (lastInsertRowid === undefined) {
            throw new Error('La base de données n’a pas renvoyé l’identifiant de la soirée.');
        }

        await tx.commit();
        transactionCommitted = true;
        res.status(201).json({ id: lastInsertRowid.toString() });
    } catch (error) {
        console.error('Erreur lors de la création de la soirée :', error);
        if (tx && !transactionCommitted) {
            try {
                await tx.rollback();
            } catch (rollbackError) {
                console.error('Erreur lors de l’annulation de la transaction :', rollbackError);
            }
        }
        res.status(500).json({ error: 'Erreur lors de la création de la soirée.' });
    }

});

// Chercher un film sur TMDB, à travers votre serveur : le jeton reste sur le serveur. La page dit quand aucun
// film n'est trouvé, et affiche les erreurs.
app.get('/api/films', async (req, res) => {
    if (!tmdbToken) {
        res.status(500).json({ error: 'Jeton TMDB manquant sur le serveur.' });
        return;
    }
    const query = req.query.q;
    if (typeof query !== 'string' || !query.trim() || query.trim().length > 200) {
        res.status(400).json({ error: 'La recherche doit contenir entre 1 et 200 caractères.' });
        return;
    }

    try {
        const params = new URLSearchParams({ query: query.trim() });
        const response = await fetch(`https://api.themoviedb.org/3/search/movie?${params}`, {
            headers: {
                Authorization: `Bearer ${tmdbToken}`,
            }
        });
        if (!response.ok) {
            console.error(`Erreur TMDB lors de la recherche (HTTP ${response.status}).`);
            res.status(502).json({ error: 'Le service TMDB n’a pas pu effectuer la recherche.' });
            return;
        }

        const data: unknown = await response.json();
        if (!estObjet(data) || !Array.isArray(data.results)) {
            console.error('Réponse de recherche TMDB invalide.');
            res.status(502).json({ error: 'Réponse invalide du service TMDB.' });
            return;
        }

        const results: { id: number; title: string; overview: string; release_date: string }[] = [];
        for (const result of data.results) {
            if (!estObjet(result) || typeof result.id !== 'number' || typeof result.title !== 'string') {
                continue;
            }
            results.push({
                id: result.id,
                title: result.title,
                overview: typeof result.overview === 'string' ? result.overview : '',
                release_date: typeof result.release_date === 'string' ? result.release_date : '',
            });
        }
        res.json({ results });
    } catch (error) {
        console.error('Erreur lors de la recherche auprès de TMDB :', error);
        res.status(502).json({ error: 'Impossible de joindre le service TMDB.' });
    }
});


// Exporter l'application Express pour Vercel
export default app;
// Démarrer le serveur localement si on n'est pas sur Vercel
if (!process.env.VERCEL) {
  app.listen(3000, () => console.log('http://localhost:3000'));
}



