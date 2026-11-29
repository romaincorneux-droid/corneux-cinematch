import { type FormEvent, useEffect, useState } from 'react';

type Soiree = {
    id: number;
    nom: string;
    date: string;
};

type Membre = {
    id: number;
    prenom: string;
};

type Film = {
    id: number;
    title: string;
    overview: string;
    release_date: string;
};

type Proposition = {
    id: number;
    tmdbId: number;
    titre: string;
    resume: string;
    dateSortie: string;
    membreId: number;
    membrePrenom: string;
};

type DetailsSoiree = {
    soiree: Soiree;
    membres: Membre[];
    propositions: Proposition[];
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
    const [chargementSoirees, setChargementSoirees] = useState(true);
    const [soireeOuverteId, setSoireeOuverteId] = useState<number | null>(null);
    const [detailsSoiree, setDetailsSoiree] = useState<DetailsSoiree | null>(null);
    const [chargementDetails, setChargementDetails] = useState(false);
    const [erreurDetails, setErreurDetails] = useState('');
    const [membreSelectionne, setMembreSelectionne] = useState<number | null>(null);
    const [recherche, setRecherche] = useState('');
    const [films, setFilms] = useState<Film[] | null>(null);
    const [erreurRecherche, setErreurRecherche] = useState('');
    const [rechercheEnCours, setRechercheEnCours] = useState(false);
    const [propositionEnCours, setPropositionEnCours] = useState<number | null>(null);
    const [erreurProposition, setErreurProposition] = useState('');

    const chargerSoirees = async () => {
        setChargementSoirees(true);
        setErreur('');
        try {
            const response = await fetch('/api/soirees');
            if (!response.ok) {
                throw new Error(`Impossible de charger les soirées (HTTP ${response.status}).`);
            }
            const data: Soiree[] = await response.json();
            setSoirees(data);
        } catch (error) {
            setErreur(error instanceof Error ? error.message : 'Erreur lors du chargement des soirées.');
        } finally {
            setChargementSoirees(false);
        }
    };

    useEffect(() => {
        void chargerSoirees();
    }, []);

    const chargerDetailsSoiree = async (id: number): Promise<DetailsSoiree> => {
        const response = await fetch(`/api/soirees/${id}`);
        const data: {
            error?: string;
            soiree?: Soiree;
            membres?: Membre[];
            propositions?: Proposition[];
        } = await response.json();
        if (!response.ok) {
            throw new Error(data.error ?? `Impossible de charger cette soirée (HTTP ${response.status}).`);
        }
        if (!data.soiree || !data.membres || !data.propositions) {
            throw new Error('La réponse du serveur pour cette soirée est invalide.');
        }
        return {
            soiree: data.soiree,
            membres: data.membres,
            propositions: data.propositions,
        };
    };

    const ouvrirSoiree = async (id: number) => {
        setSoireeOuverteId(id);
        setDetailsSoiree(null);
        setChargementDetails(true);
        setErreurDetails('');
        setMembreSelectionne(null);
        setRecherche('');
        setFilms(null);
        setErreurRecherche('');
        setErreurProposition('');

        try {
            setDetailsSoiree(await chargerDetailsSoiree(id));
        } catch (error) {
            setErreurDetails(error instanceof Error ? error.message : 'Erreur lors du chargement de la soirée.');
        } finally {
            setChargementDetails(false);
        }
    };

    const fermerSoiree = () => {
        setSoireeOuverteId(null);
        setDetailsSoiree(null);
        setMembreSelectionne(null);
        setFilms(null);
        setErreurDetails('');
        setErreurRecherche('');
        setErreurProposition('');
    };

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
            const data: { id?: string | number; error?: string } = await response.json();
            if (!response.ok) {
                throw new Error(data.error ?? `Impossible de créer la soirée (HTTP ${response.status}).`);
            }

            setNom('');
            setDate(dateDuJour());
            setMembres('');
            await chargerSoirees();
            if (data.id !== undefined) {
                await ouvrirSoiree(Number(data.id));
            }
        } catch (error) {
            setErreur(error instanceof Error ? error.message : 'Erreur lors de la création de la soirée.');
        } finally {
            setEnvoiEnCours(false);
        }
    };

    const rechercherFilms = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const rechercheNettoyee = recherche.trim();
        if (!rechercheNettoyee) {
            setFilms(null);
            setErreurRecherche('Saisissez le titre d’un film à rechercher.');
            return;
        }

        setErreurRecherche('');
        setErreurProposition('');
        setFilms(null);
        setRechercheEnCours(true);

        try {
            const response = await fetch(`/api/films?q=${encodeURIComponent(rechercheNettoyee)}`);
            const data: { error?: string; results?: Film[] } = await response.json();
            if (!response.ok) {
                throw new Error(data.error ?? `La recherche a échoué (HTTP ${response.status}).`);
            }
            setFilms(data.results ?? []);
        } catch (error) {
            setErreurRecherche(error instanceof Error ? error.message : 'Erreur lors de la recherche de films.');
        } finally {
            setRechercheEnCours(false);
        }
    };

    const proposerFilm = async (film: Film) => {
        if (soireeOuverteId === null || membreSelectionne === null || !detailsSoiree) {
            return;
        }

        setPropositionEnCours(film.id);
        setErreurProposition('');
        try {
            const response = await fetch(`/api/soirees/${soireeOuverteId}/propositions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ membreId: membreSelectionne, tmdbId: film.id }),
            });
            const data: {
                error?: string;
                proposition?: Omit<Proposition, 'membrePrenom'>;
            } = await response.json();
            if (!response.ok) {
                throw new Error(data.error ?? `Impossible de proposer ce film (HTTP ${response.status}).`);
            }
            const proposition = data.proposition;
            if (!proposition) {
                throw new Error('Le serveur n’a pas confirmé la proposition du film.');
            }

            const membre = detailsSoiree.membres.find((element) => element.id === membreSelectionne);
            if (!membre) {
                throw new Error('Le membre sélectionné ne fait plus partie de cette soirée.');
            }
            setDetailsSoiree((details) => details && ({
                ...details,
                propositions: [...details.propositions, {
                    ...proposition,
                    membrePrenom: membre.prenom,
                }],
            }));
        } catch (error) {
            setErreurProposition(error instanceof Error ? error.message : 'Erreur lors de la proposition du film.');
        } finally {
            setPropositionEnCours(null);
        }
    };

    return (
        <main className="App">
            <h1>Bienvenue sur Cinematch</h1>

            {soireeOuverteId === null ? (
                <>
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
                        <h2 id="liste-titre">Sélectionner une soirée</h2>
                        {chargementSoirees ? (
                            <p role="status">Chargement des soirées…</p>
                        ) : soirees.length === 0 ? (
                            <p>Aucune soirée pour le moment.</p>
                        ) : (
                            <ul className="liste-soirees">
                                {soirees.map((soiree) => (
                                    <li key={soiree.id} className="carte-soiree">
                                        <div>
                                            <h3>{soiree.nom}</h3>
                                            <p>{new Date(`${soiree.date}T00:00:00`).toLocaleDateString('fr-FR')}</p>
                                        </div>
                                        <button type="button" onClick={() => void ouvrirSoiree(soiree.id)}>
                                            Ouvrir
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </>
            ) : (
                <section aria-labelledby="soiree-titre">
                    <button className="bouton-retour" type="button" onClick={fermerSoiree}>
                        ← Retour aux soirées
                    </button>
                    {chargementDetails && <p role="status">Chargement de la soirée…</p>}
                    {erreurDetails && <p className="message-erreur" role="alert">{erreurDetails}</p>}

                    {detailsSoiree && (
                        <>
                            <h2 id="soiree-titre">{detailsSoiree.soiree.nom}</h2>
                            <p>{new Date(`${detailsSoiree.soiree.date}T00:00:00`).toLocaleDateString('fr-FR')}</p>

                            <section aria-labelledby="identite-titre">
                                <h3 id="identite-titre">Qui es-tu ?</h3>
                                <label className="choix-membre">
                                    Choisis ton prénom parmi les membres
                                    <select
                                        value={membreSelectionne ?? ''}
                                        onChange={(event) => {
                                            setMembreSelectionne(event.target.value ? Number(event.target.value) : null);
                                            setRecherche('');
                                            setFilms(null);
                                            setErreurRecherche('');
                                            setErreurProposition('');
                                        }}
                                    >
                                        <option value="">Choisir un membre</option>
                                        {detailsSoiree.membres.map((membre) => (
                                            <option key={membre.id} value={membre.id}>{membre.prenom}</option>
                                        ))}
                                    </select>
                                </label>
                            </section>

                            <section aria-labelledby="propositions-titre">
                                <h3 id="propositions-titre">Films proposés</h3>
                                {detailsSoiree.propositions.length === 0 ? (
                                    <p>Aucun film proposé pour le moment.</p>
                                ) : (
                                    <ul className="liste-films">
                                        {detailsSoiree.propositions.map((proposition) => (
                                            <li key={proposition.id}>
                                                <h4>{proposition.titre}</h4>
                                                {proposition.dateSortie && <p>Sortie : {proposition.dateSortie}</p>}
                                                <p>{proposition.resume || 'Résumé non disponible.'}</p>
                                                <p>Proposé par {proposition.membrePrenom}</p>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </section>

                            {membreSelectionne === null ? (
                                <p>Choisis ton prénom pour pouvoir proposer un film.</p>
                            ) : (
                                <section aria-labelledby="recherche-titre">
                                    <h3 id="recherche-titre">Trouver un film sur TMDB</h3>
                                    <form className="form-soiree" onSubmit={rechercherFilms}>
                                        <label>
                                            Titre du film
                                            <input
                                                type="search"
                                                value={recherche}
                                                onChange={(event) => setRecherche(event.target.value)}
                                                required
                                            />
                                        </label>
                                        <button type="submit" disabled={rechercheEnCours}>
                                            {rechercheEnCours ? 'Recherche…' : 'Rechercher'}
                                        </button>
                                    </form>

                                    {erreurRecherche && <p className="message-erreur" role="alert">{erreurRecherche}</p>}
                                    {rechercheEnCours && <p role="status">Recherche des films en cours…</p>}
                                    {films !== null && films.length === 0 && <p>Aucun film trouvé.</p>}
                                    {films && films.length > 0 && (
                                        <ul className="liste-films">
                                            {films.map((film) => {
                                                const dejaPropose = detailsSoiree.propositions
                                                    .some((proposition) => proposition.tmdbId === film.id);
                                                return (
                                                    <li key={film.id}>
                                                        <h4>{film.title}</h4>
                                                        {film.release_date && <p>Sortie : {film.release_date}</p>}
                                                        <p>{film.overview || 'Résumé non disponible.'}</p>
                                                        <button
                                                            type="button"
                                                            disabled={dejaPropose || propositionEnCours !== null}
                                                            onClick={() => void proposerFilm(film)}
                                                        >
                                                            {dejaPropose
                                                                ? 'Déjà proposé'
                                                                : propositionEnCours === film.id
                                                                    ? 'Ajout en cours…'
                                                                    : 'Proposer à la soirée'}
                                                        </button>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                    )}
                                    {erreurProposition && <p className="message-erreur" role="alert">{erreurProposition}</p>}
                                </section>
                            )}
                        </>
                    )}
                </section>
            )}
        </main>
    );
}
