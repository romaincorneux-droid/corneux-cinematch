// Express 
import express from 'express';
import { db, typeBase } from './base.ts';

const jetonTmdb = process.env.TMDB_TOKEN?.trim() ? 'présent' : 'absent';
const app = express();
app.use(express.json());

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
    if (!jetonTmdb) {
        res.status(500).json({ error: 'Jeton TMDB manquant sur le serveur.' });
        return;
    }
    const query = req.query.q as string;
    if (!query) {
        res.status(400).json({ error: 'Paramètre de recherche manquant.' });
        return;
    }

    try {
        const response = await fetch(`https://api.themoviedb.org/3/search/movie?query=${encodeURIComponent(query)}`, {
            headers: {
                'Authorization': `Bearer ${process.env.TMDB_TOKEN}`,
                'Content-Type': 'application/json;charset=utf-8'
            }
        });
        const data = await response.json();
        res.json(data);
    } catch (error) {
        res.status(500).json({ error: 'Erreur lors de la recherche de films.' });
    }
});



export default app;

if (!process.env.VERCEL) {
  app.listen(3000, () => console.log('http://localhost:3000'));
}



