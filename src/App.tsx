import { type FormEvent, useEffect, useState } from 'react';

type Soiree = {
    id: number;
    nom: string;
    date: string;
};

function dateDuJour(): string {
    const date = new Date();
    const mois = String(date.getMonth() + 1).padStart(2, '0');
    const jour = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${mois}-${jour}`;
}

export function App() {
    const [soirees, setSoirees] = useState<Soiree[]>([]);
    const [nom, setNom] = useState('');
    const [date, setDate] = useState(dateDuJour);
    const [membres, setMembres] = useState('');
    const [erreur, setErreur] = useState('');
    const [envoiEnCours, setEnvoiEnCours] = useState(false);

    const chargerSoirees = async () => {
        try {
            const response = await fetch('/api/soirees');
            if (!response.ok) {
                throw new Error(`Impossible de charger les soirées (HTTP ${response.status}).`);
            }
            const data: Soiree[] = await response.json();
            setSoirees(data);
        } catch (error) {
            setErreur(error instanceof Error ? error.message : 'Erreur lors du chargement des soirées.');
        }
    };

    useEffect(() => {
        void chargerSoirees();
    }, []);

    const creerSoiree = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        setErreur('');
        setEnvoiEnCours(true);

        try {
            const response = await fetch('/api/soirees', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    nom: nom.trim(),
                    date,
                    membres: membres
                        .split('\n')
                        .map((membre) => membre.trim())
                        .filter(Boolean),
                }),
            });

            if (!response.ok) {
                throw new Error(`Impossible de créer la soirée (HTTP ${response.status}).`);
            }

            setNom('');
            setDate(dateDuJour());
            setMembres('');
            await chargerSoirees();
        } catch (error) {
            setErreur(error instanceof Error ? error.message : 'Erreur lors de la création de la soirée.');
        } finally {
            setEnvoiEnCours(false);
        }
    };

    return (
        <main className="App">
            <h1>Bienvenue sur Cinematch</h1>

            <section aria-labelledby="creation-titre">
                <h2 id="creation-titre">Créer une soirée</h2>
                <form className="form-soiree" onSubmit={creerSoiree}>
                    <label>
                        Nom de la soirée
                        <input
                            type="text"
                            value={nom}
                            onChange={(event) => setNom(event.target.value)}
                            required
                        />
                    </label>
                    <label>
                        Date
                        <input
                            type="date"
                            value={date}
                            onChange={(event) => setDate(event.target.value)}
                            required
                        />
                    </label>
                    <label>
                        Membres (un prénom par ligne)
                        <textarea
                            value={membres}
                            onChange={(event) => setMembres(event.target.value)}
                            rows={3}
                        />
                    </label>
                    <button type="submit" disabled={envoiEnCours}>
                        {envoiEnCours ? 'Création…' : 'Créer la soirée'}
                    </button>
                </form>
            </section>

            {erreur && <p className="message-erreur" role="alert">{erreur}</p>}

            <section aria-labelledby="liste-titre">
                <h2 id="liste-titre">Liste des soirées</h2>
                {soirees.length === 0 ? (
                    <p>Aucune soirée pour le moment.</p>
                ) : (
                    <ul className="liste-soirees">
                        {soirees.map((soiree) => (
                            <li key={soiree.id}>
                                <h3>{soiree.nom}</h3>
                                <p>{new Date(`${soiree.date}T00:00:00`).toLocaleDateString('fr-FR')}</p>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </main>
    );
}
