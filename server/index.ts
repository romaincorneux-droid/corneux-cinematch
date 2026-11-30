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

async function sontTousLesVotesEnregistres(soireeId: number): Promise<boolean> {
    const resultat = await db.execute({
        sql: `SELECT
                  (SELECT COUNT(*) FROM membres WHERE soiree_id = ?) AS nombre_membres,
                  (SELECT COUNT(*) FROM propositions WHERE soiree_id = ?) AS nombre_films,
                  (SELECT COUNT(*) FROM votes v
                   JOIN propositions p ON p.id = v.proposition_id
                   WHERE p.soiree_id = ?) AS nombre_votes;`,
        args: [soireeId, soireeId, soireeId],
    });
    const row = resultat.rows[0];
    if (!row) {
        return false;
    }

    const nombreMembres = Number(row.nombre_membres);
    const nombreFilms = Number(row.nombre_films);
    const nombreVotes = Number(row.nombre_votes);
    return nombreMembres > 0 && nombreFilms > 0 && nombreVotes === nombreMembres * nombreFilms;
}

type DetailsFilm = {
    id: number;
    titre: string;
    resume: string;
    dateSortie: string;
    posterPath: string;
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
        posterPath: typeof data.poster_path === 'string' ? data.poster_path : '',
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

        const [resultatMembres, resultatPropositions, resultatVotes] = await Promise.all([
            db.execute({
                sql: 'SELECT id, prenom FROM membres WHERE soiree_id = ? ORDER BY id;',
                args: [soireeId],
            }),
            db.execute({
                sql: `SELECT p.id, p.tmdb_id, p.titre, p.resume, p.date_sortie, p.poster_path, p.membre_id, m.prenom AS membre_prenom
                      FROM propositions p
                      JOIN membres m ON m.id = p.membre_id
                      WHERE p.soiree_id = ?
                      ORDER BY p.id;`,
                args: [soireeId],
            }),
            db.execute({
                sql: `SELECT v.proposition_id, v.membre_id, v.choix
                      FROM votes v
                      JOIN propositions p ON p.id = v.proposition_id
                      WHERE p.soiree_id = ?;`,
                args: [soireeId],
            }),
        ]);

        const votesParProposition = new Map<number, { membreId: number; choix: string }[]>();
        for (const row of resultatVotes.rows) {
            const propositionId = Number(row.proposition_id);
            const votes = votesParProposition.get(propositionId) ?? [];
            votes.push({ membreId: Number(row.membre_id), choix: String(row.choix) });
            votesParProposition.set(propositionId, votes);
        }

        const membres = resultatMembres.rows.map((row) => ({
            id: Number(row.id),
            prenom: String(row.prenom),
        }));
        const propositions = resultatPropositions.rows.map((row) => {
            const votes = votesParProposition.get(Number(row.id)) ?? [];
            const oui = votes.filter((vote) => vote.choix === 'oui').length;
            const non = votes.filter((vote) => vote.choix === 'non').length;
            const dejaVu = votes.filter((vote) => vote.choix === 'deja_vu').length;
            return {
                id: Number(row.id),
                tmdbId: Number(row.tmdb_id),
                titre: String(row.titre),
                resume: String(row.resume),
                dateSortie: String(row.date_sortie),
                posterPath: String(row.poster_path ?? ''),
                membreId: Number(row.membre_id),
                membrePrenom: String(row.membre_prenom),
                votes,
                oui,
                non,
                dejaVu,
                score: oui - non,
            };
        }).sort((a, b) => b.score - a.score || a.id - b.id);
        const membresAyantChoisi = new Set(propositions.map((proposition) => proposition.membreId));
        const phase = membres.length > 0 && membres.every((membre) => membresAyantChoisi.has(membre.id))
            ? 'vote'
            : 'selection';
        const nombreVotes = propositions.reduce((total, proposition) => total + proposition.votes.length, 0);
        const nombreVotesAttendus = membres.length * propositions.length;
        const votesTermines = phase === 'vote' && nombreVotes === nombreVotesAttendus;
        const resultatQuestions = votesTermines
            ? await db.execute({
                sql: `SELECT q.id, q.auteur_id, auteur.prenom AS auteur_prenom,
                             q.destinataire_id, destinataire.prenom AS destinataire_prenom,
                             q.question, q.reponse
                      FROM questions q
                      JOIN membres auteur ON auteur.id = q.auteur_id
                      JOIN membres destinataire ON destinataire.id = q.destinataire_id
                      WHERE q.soiree_id = ?
                      ORDER BY q.id;`,
                args: [soireeId],
            })
            : { rows: [] };

        res.json({
            phase,
            votesTermines,
            soiree: {
                id: Number(soiree.id),
                nom: String(soiree.nom),
                date: String(soiree.date),
            },
            membres,
            propositions,
            questions: resultatQuestions.rows.map((row) => ({
                id: Number(row.id),
                auteurId: Number(row.auteur_id),
                auteurPrenom: String(row.auteur_prenom),
                destinataireId: Number(row.destinataire_id),
                destinatairePrenom: String(row.destinataire_prenom),
                question: String(row.question),
                reponse: row.reponse === null ? null : String(row.reponse),
            })),
        });
    } catch (error) {
        console.error('Erreur lors du chargement de la soirée :', error);
        res.status(500).json({ error: 'Erreur lors du chargement de la soirée.' });
    }
});

// Ajouter une proposition de film à une soirée
app.post('/api/soirees/:id/questions', async (req, res) => {
    const soireeId = Number(req.params.id);
    if (!Number.isSafeInteger(soireeId) || soireeId < 1) {
        res.status(400).json({ error: 'Identifiant de soirée invalide.' });
        return;
    }

    const body: unknown = req.body;
    if (!estObjet(body)
        || typeof body.auteurId !== 'number'
        || !Number.isSafeInteger(body.auteurId)
        || body.auteurId < 1
        || typeof body.destinataireId !== 'number'
        || !Number.isSafeInteger(body.destinataireId)
        || body.destinataireId < 1
        || typeof body.question !== 'string'
        || !body.question.trim()
        || body.question.trim().length > 1000) {
        res.status(400).json({ error: 'Une question de 1 à 1000 caractères et deux membres valides sont requis.' });
        return;
    }

    const auteurId = body.auteurId;
    const destinataireId = body.destinataireId;
    if (auteurId === destinataireId) {
        res.status(400).json({ error: 'Un membre ne peut pas se poser une question à lui-même.' });
        return;
    }

    try {
        if (!await sontTousLesVotesEnregistres(soireeId)) {
            res.status(409).json({ error: 'Les questions seront ouvertes après la fin des votes.' });
            return;
        }

        const resultatMembres = await db.execute({
            sql: 'SELECT id FROM membres WHERE soiree_id = ? AND id IN (?, ?);',
            args: [soireeId, auteurId, destinataireId],
        });
        if (resultatMembres.rows.length !== 2) {
            res.status(404).json({ error: 'Les deux membres doivent appartenir à cette soirée.' });
            return;
        }

        const resultat = await db.execute({
            sql: `INSERT INTO questions (soiree_id, auteur_id, destinataire_id, question)
                  VALUES (?, ?, ?, ?)
                  ON CONFLICT (soiree_id, auteur_id, destinataire_id) DO NOTHING;`,
            args: [soireeId, auteurId, destinataireId, body.question.trim()],
        });
        if (resultat.rowsAffected === 0) {
            res.status(409).json({ error: 'Tu as déjà posé une question à ce membre.' });
            return;
        }
        if (resultat.lastInsertRowid === undefined) {
            throw new Error('La base de données n’a pas renvoyé l’identifiant de la question.');
        }

        res.status(201).json({ id: Number(resultat.lastInsertRowid) });
    } catch (error) {
        console.error('Erreur lors de l’enregistrement de la question :', error);
        res.status(500).json({ error: 'Erreur lors de l’enregistrement de la question.' });
    }
});

app.put('/api/soirees/:id/questions/:questionId/reponse', async (req, res) => {
    const soireeId = Number(req.params.id);
    const questionId = Number(req.params.questionId);
    if (!Number.isSafeInteger(soireeId) || soireeId < 1
        || !Number.isSafeInteger(questionId) || questionId < 1) {
        res.status(400).json({ error: 'Identifiant de soirée ou de question invalide.' });
        return;
    }

    const body: unknown = req.body;
    if (!estObjet(body)
        || typeof body.membreId !== 'number'
        || !Number.isSafeInteger(body.membreId)
        || body.membreId < 1
        || typeof body.reponse !== 'string'
        || !body.reponse.trim()
        || body.reponse.trim().length > 1000) {
        res.status(400).json({ error: 'Une réponse de 1 à 1000 caractères et un membre valide sont requis.' });
        return;
    }

    try {
        if (!await sontTousLesVotesEnregistres(soireeId)) {
            res.status(409).json({ error: 'Les réponses seront ouvertes après la fin des votes.' });
            return;
        }

        const resultat = await db.execute({
            sql: 'SELECT destinataire_id FROM questions WHERE id = ? AND soiree_id = ?;',
            args: [questionId, soireeId],
        });
        const question = resultat.rows[0];
        if (!question) {
            res.status(404).json({ error: 'Question introuvable pour cette soirée.' });
            return;
        }
        if (Number(question.destinataire_id) !== body.membreId) {
            res.status(403).json({ error: 'Seul le destinataire peut répondre à cette question.' });
            return;
        }

        await db.execute({
            sql: 'UPDATE questions SET reponse = ? WHERE id = ? AND soiree_id = ? AND destinataire_id = ?;',
            args: [body.reponse.trim(), questionId, soireeId, body.membreId],
        });
        res.status(200).json({ success: true });
    } catch (error) {
        console.error('Erreur lors de l’enregistrement de la réponse :', error);
        res.status(500).json({ error: 'Erreur lors de l’enregistrement de la réponse.' });
    }
});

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
        const resultatPropositionExistante = await db.execute({
            sql: 'SELECT id FROM propositions WHERE soiree_id = ? AND membre_id = ?;',
            args: [soireeId, membreId],
        });
        if (resultatPropositionExistante.rows.length > 0) {
            res.status(409).json({ error: 'Ce membre a déjà choisi son film.' });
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

    let tx: Awaited<ReturnType<typeof db.transaction>> | undefined;
    let transactionCommitted = false;
    try {
        tx = await db.transaction('write');
        const resultatPropositionExistante = await tx.execute({
            sql: 'SELECT id FROM propositions WHERE soiree_id = ? AND membre_id = ?;',
            args: [soireeId, membreId],
        });
        if (resultatPropositionExistante.rows.length > 0) {
            await tx.rollback();
            res.status(409).json({ error: 'Ce membre a déjà choisi son film.' });
            return;
        }

        const resultat = await tx.execute({
            sql: `INSERT INTO propositions (soiree_id, membre_id, tmdb_id, titre, resume, date_sortie, poster_path)
                  VALUES (?, ?, ?, ?, ?, ?, ?)
                  ON CONFLICT (soiree_id, tmdb_id) DO NOTHING;`,
            args: [soireeId, membreId, film.id, film.titre, film.resume, film.dateSortie, film.posterPath],
        });
        if (resultat.rowsAffected === 0) {
            await tx.rollback();
            res.status(409).json({ error: 'Ce film est déjà proposé pour cette soirée.' });
            return;
        }
        if (resultat.lastInsertRowid === undefined) {
            throw new Error('La base de données n’a pas renvoyé l’identifiant de la proposition.');
        }

        await tx.commit();
        transactionCommitted = true;
        res.status(201).json({
            proposition: {
                id: Number(resultat.lastInsertRowid),
                tmdbId: film.id,
                titre: film.titre,
                resume: film.resume,
                dateSortie: film.dateSortie,
                posterPath: film.posterPath,
                membreId,
            },
        });
    } catch (error) {
        console.error('Erreur lors de la création de la proposition :', error);
        if (tx && !transactionCommitted) {
            try {
                await tx.rollback();
            } catch (rollbackError) {
                console.error('Erreur lors de l’annulation de la transaction :', rollbackError);
            }
        }
        res.status(500).json({ error: 'Erreur lors de la création de la proposition.' });
    }
});

app.delete('/api/soirees/:id/propositions/:propositionId', async (req, res) => {
    const soireeId = Number(req.params.id);
    const propositionId = Number(req.params.propositionId);
    if (!Number.isSafeInteger(soireeId) || soireeId < 1
        || !Number.isSafeInteger(propositionId) || propositionId < 1) {
        res.status(400).json({ error: 'Identifiant de soirée ou de proposition invalide.' });
        return;
    }

    const body: unknown = req.body;
    if (!estObjet(body) || typeof body.membreId !== 'number'
        || !Number.isSafeInteger(body.membreId) || body.membreId < 1) {
        res.status(400).json({ error: 'Un identifiant de membre valide est requis.' });
        return;
    }

    let tx: Awaited<ReturnType<typeof db.transaction>> | undefined;
    let transactionCommitted = false;
    try {
        tx = await db.transaction('write');
        const resultatProposition = await tx.execute({
            sql: 'SELECT id, membre_id FROM propositions WHERE id = ? AND soiree_id = ?;',
            args: [propositionId, soireeId],
        });
        const proposition = resultatProposition.rows[0];
        if (!proposition) {
            await tx.rollback();
            res.status(404).json({ error: 'Choix introuvable pour cette soirée.' });
            return;
        }
        if (Number(proposition.membre_id) !== body.membreId) {
            await tx.rollback();
            res.status(403).json({ error: 'Seul le membre ayant choisi ce film peut le retirer.' });
            return;
        }

        const resultatMembres = await tx.execute({
            sql: 'SELECT id FROM membres WHERE soiree_id = ?;',
            args: [soireeId],
        });
        const resultatChoix = await tx.execute({
            sql: 'SELECT DISTINCT membre_id FROM propositions WHERE soiree_id = ?;',
            args: [soireeId],
        });
        const membresAvecChoix = new Set(resultatChoix.rows.map((row) => Number(row.membre_id)));
        const voteOuvert = resultatMembres.rows.length > 0
            && resultatMembres.rows.every((row) => membresAvecChoix.has(Number(row.id)));
        if (voteOuvert) {
            await tx.rollback();
            res.status(409).json({ error: 'Un choix ne peut plus être retiré après l’ouverture des votes.' });
            return;
        }

        await tx.execute({
            sql: 'DELETE FROM propositions WHERE id = ? AND soiree_id = ? AND membre_id = ?;',
            args: [propositionId, soireeId, body.membreId],
        });
        await tx.commit();
        transactionCommitted = true;
        res.status(204).end();
    } catch (error) {
        console.error('Erreur lors du retrait du choix :', error);
        if (tx && !transactionCommitted) {
            try {
                await tx.rollback();
            } catch (rollbackError) {
                console.error('Erreur lors de l’annulation de la transaction :', rollbackError);
            }
        }
        res.status(500).json({ error: 'Erreur lors du retrait du choix.' });
    }
});

app.post('/api/soirees/:id/votes', async (req, res) => {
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
        || typeof body.propositionId !== 'number'
        || !Number.isSafeInteger(body.propositionId)
        || body.propositionId < 1
        || !['oui', 'non', 'deja_vu'].includes(String(body.choix))) {
        res.status(400).json({ error: 'Un membre, un film et un choix de vote valides sont requis.' });
        return;
    }

    const membreId = body.membreId;
    const propositionId = body.propositionId;
    const choix = body.choix as 'oui' | 'non' | 'deja_vu';

    try {
        const resultatMembre = await db.execute({
            sql: 'SELECT id FROM membres WHERE id = ? AND soiree_id = ?;',
            args: [membreId, soireeId],
        });
        if (resultatMembre.rows.length === 0) {
            res.status(404).json({ error: 'Ce membre ne fait pas partie de cette soirée.' });
            return;
        }

        const resultatProposition = await db.execute({
            sql: 'SELECT id FROM propositions WHERE id = ? AND soiree_id = ?;',
            args: [propositionId, soireeId],
        });
        if (resultatProposition.rows.length === 0) {
            res.status(404).json({ error: 'Ce film ne fait pas partie de cette soirée.' });
            return;
        }

        const resultatMembres = await db.execute({
            sql: 'SELECT id FROM membres WHERE soiree_id = ?;',
            args: [soireeId],
        });
        const resultatChoix = await db.execute({
            sql: 'SELECT DISTINCT membre_id FROM propositions WHERE soiree_id = ?;',
            args: [soireeId],
        });
        const membresAvecChoix = new Set(resultatChoix.rows.map((row) => Number(row.membre_id)));
        if (resultatMembres.rows.length === 0
            || !resultatMembres.rows.every((row) => membresAvecChoix.has(Number(row.id)))) {
            res.status(409).json({ error: 'Le vote sera ouvert quand tous les membres auront choisi leur film.' });
            return;
        }

        await db.execute({
            sql: `INSERT INTO votes (proposition_id, membre_id, choix)
                  VALUES (?, ?, ?)
                  ON CONFLICT (proposition_id, membre_id)
                  DO UPDATE SET choix = excluded.choix;`,
            args: [propositionId, membreId, choix],
        });
        res.status(200).json({ success: true });
    } catch (error) {
        console.error('Erreur lors de l’enregistrement du vote :', error);
        res.status(500).json({ error: 'Erreur lors de l’enregistrement du vote.' });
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

        const results: {
            id: number;
            title: string;
            overview: string;
            release_date: string;
            poster_path: string | null;
        }[] = [];
        for (const result of data.results) {
            if (!estObjet(result) || typeof result.id !== 'number' || typeof result.title !== 'string') {
                continue;
            }
            results.push({
                id: result.id,
                title: result.title,
                overview: typeof result.overview === 'string' ? result.overview : '',
                release_date: typeof result.release_date === 'string' ? result.release_date : '',
                poster_path: typeof result.poster_path === 'string' ? result.poster_path : null,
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



