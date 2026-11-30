import { type FormEvent, useEffect, useState } from 'react';

// Forme des objets reçus de l’API pour les soirées et leurs participants.
type Soiree = {
    id: number;
    nom: string;
    date: string;
};

type Membre = {
    id: number;
    prenom: string;
};

// Film tel que renvoyé par la recherche TMDB; certaines affiches sont absentes.
type Film = {
    id: number;
    title: string;
    overview: string;
    release_date: string;
    poster_path: string | null;
};

type ChoixVote = 'oui' | 'non' | 'deja_vu';

// Une question est dirigée d’un membre vers un autre; la réponse reste vide jusqu’à sa réception.
type Question = {
    id: number;
    auteurId: number;
    auteurPrenom: string;
    destinataireId: number;
    destinatairePrenom: string;
    question: string;
    reponse: string | null;
};

type Proposition = {
    id: number;
    tmdbId: number;
    titre: string;
    resume: string;
    dateSortie: string;
    posterPath: string;
    membreId: number;
    membrePrenom: string;
    votes: { membreId: number; choix: ChoixVote }[];
    oui: number;
    non: number;
    dejaVu: number;
    score: number;
};

// Vue complète d’une soirée, dont la phase détermine l’écran à présenter.
type DetailsSoiree = {
    phase: 'selection' | 'vote';
    votesTermines: boolean;
    soiree: Soiree;
    membres: Membre[];
    propositions: Proposition[];
    questions: Question[];
};

// Distingue les brouillons de questions envoyées à une même personne par des auteurs différents.
function cleBrouillonQuestion(auteurId: number, destinataireId: number): string {
    return `${auteurId}-${destinataireId}`;
}

// Affiche l’image TMDB, ou un remplacement accessible si elle manque ou ne charge pas.
function AfficheFilm({ posterPath, titre }: { posterPath: string | null; titre: string }) {
    const [imageEnErreur, setImageEnErreur] = useState(false);
    if (!posterPath || imageEnErreur) {
        return <div className="affiche-indisponible" role="img" aria-label={`Affiche non disponible pour ${titre}`}>
            Affiche non disponible
        </div>;
    }

    const chemin = posterPath.startsWith('/') ? posterPath : `/${posterPath}`;
    return (
        <img
            className="affiche-film"
            src={`https://image.tmdb.org/t/p/w342${chemin}`}
            alt={`Affiche de ${titre}`}
            loading="lazy"
            onError={() => setImageEnErreur(true)}
        />
    );
}

// Valeur initiale compatible avec un champ HTML <input type="date">.
function dateDuJour(): string {
    const date = new Date();
    const mois = String(date.getMonth() + 1).padStart(2, '0');
    const jour = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${mois}-${jour}`;
}

export function App() {
    // Données et champs du formulaire de création affichés sur la page d’accueil.
    const [soirees, setSoirees] = useState<Soiree[]>([]);
    const [nom, setNom] = useState('');
    const [date, setDate] = useState(dateDuJour);
    const [membres, setMembres] = useState('');
    const [erreur, setErreur] = useState('');
    const [envoiEnCours, setEnvoiEnCours] = useState(false);
    const [chargementSoirees, setChargementSoirees] = useState(true);

    // Soirée ouverte et états nécessaires à son chargement.
    const [soireeOuverteId, setSoireeOuverteId] = useState<number | null>(null);
    const [detailsSoiree, setDetailsSoiree] = useState<DetailsSoiree | null>(null);
    const [chargementDetails, setChargementDetails] = useState(false);
    const [erreurDetails, setErreurDetails] = useState('');

    // Identité choisie localement par cette personne dans la soirée.
    const [membreSelectionne, setMembreSelectionne] = useState<number | null>(null);

    // État de recherche TMDB et de proposition d’un résultat.
    const [recherche, setRecherche] = useState('');
    const [films, setFilms] = useState<Film[] | null>(null);
    const [erreurRecherche, setErreurRecherche] = useState('');
    const [rechercheEnCours, setRechercheEnCours] = useState(false);
    const [propositionEnCours, setPropositionEnCours] = useState<number | null>(null);
    const [erreurProposition, setErreurProposition] = useState('');

    // États d’envoi pour retirer un choix ou voter sans permettre les doubles clics.
    const [retraitEnCours, setRetraitEnCours] = useState<number | null>(null);
    const [erreurRetrait, setErreurRetrait] = useState('');
    const [voteEnCours, setVoteEnCours] = useState<number | null>(null);
    const [erreurVote, setErreurVote] = useState('');

    // Brouillons et état d’envoi de l’échange de questions après les votes.
    const [brouillonsQuestions, setBrouillonsQuestions] = useState<Record<string, string>>({});
    const [brouillonsReponses, setBrouillonsReponses] = useState<Record<number, string>>({});
    const [questionEnCours, setQuestionEnCours] = useState<string | null>(null);
    const [erreurQuestions, setErreurQuestions] = useState('');

    // Charge les soirées au montage et garde l’erreur visible si l’API ne répond pas.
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

    // Charge les données et vérifie leur forme avant de les utiliser dans l’interface.
    const chargerDetailsSoiree = async (id: number): Promise<DetailsSoiree> => {
        const response = await fetch(`/api/soirees/${id}`);
        const data: {
            error?: string;
            phase?: 'selection' | 'vote';
            votesTermines?: boolean;
            soiree?: Soiree;
            membres?: Membre[];
            propositions?: Proposition[];
            questions?: Question[];
        } = await response.json();
        if (!response.ok) {
            throw new Error(data.error ?? `Impossible de charger cette soirée (HTTP ${response.status}).`);
        }
        if (!data.phase || data.votesTermines === undefined
            || !data.soiree || !data.membres || !data.propositions || !data.questions) {
            throw new Error('La réponse du serveur pour cette soirée est invalide.');
        }
        return {
            phase: data.phase,
            votesTermines: data.votesTermines,
            soiree: data.soiree,
            membres: data.membres,
            propositions: data.propositions,
            questions: data.questions,
        };
    };

    // Actualise les participants : ils voient ainsi les choix, votes et réponses des autres.
    useEffect(() => {
        if (soireeOuverteId === null || !detailsSoiree) {
            return;
        }

        let actif = true;
        // Évite de lancer une seconde requête si la précédente n’est pas encore terminée.
        let chargementEnCours = false;
        const intervalle = window.setInterval(async () => {
            if (chargementEnCours) {
                return;
            }
            chargementEnCours = true;
            try {
                const details = await chargerDetailsSoiree(soireeOuverteId);
                if (actif) {
                    setDetailsSoiree(details);
                    setErreurDetails('');
                }
            } catch (error) {
                if (actif) {
                    setErreurDetails(error instanceof Error ? error.message : 'Erreur lors de l’actualisation.');
                }
            } finally {
                chargementEnCours = false;
            }
        }, 3000);

        return () => {
            // Empêche une réponse tardive de modifier l’écran après sa fermeture.
            actif = false;
            window.clearInterval(intervalle);
        };
    }, [soireeOuverteId, detailsSoiree !== null]);

    // Ouvre une soirée et réinitialise les états propres à la précédente.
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
        setErreurVote('');
        setBrouillonsQuestions({});
        setBrouillonsReponses({});
        setErreurQuestions('');

        try {
            setDetailsSoiree(await chargerDetailsSoiree(id));
        } catch (error) {
            setErreurDetails(error instanceof Error ? error.message : 'Erreur lors du chargement de la soirée.');
        } finally {
            setChargementDetails(false);
        }
    };

    // Ferme la soirée courante et revient à la liste d’accueil.
    const fermerSoiree = () => {
        setSoireeOuverteId(null);
        setDetailsSoiree(null);
        setMembreSelectionne(null);
        setFilms(null);
        setErreurDetails('');
        setErreurRecherche('');
        setErreurProposition('');
        setErreurVote('');
    };

    // Crée la soirée côté serveur, recharge la liste et ouvre la nouvelle soirée.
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

    // Recherche TMDB via le serveur; le jeton TMDB ne part jamais dans le navigateur.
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

    // Enregistre le film choisi par le membre et recharge la phase calculée par le serveur.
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
                proposition?: Pick<Proposition, 'id' | 'tmdbId' | 'titre' | 'resume' | 'dateSortie' | 'membreId'>;
            } = await response.json();
            if (!response.ok) {
                throw new Error(data.error ?? `Impossible de proposer ce film (HTTP ${response.status}).`);
            }
            const proposition = data.proposition;
            if (!proposition) {
                throw new Error('Le serveur n’a pas confirmé la proposition du film.');
            }

            setDetailsSoiree(await chargerDetailsSoiree(soireeOuverteId));
        } catch (error) {
            setErreurProposition(error instanceof Error ? error.message : 'Erreur lors de la proposition du film.');
        } finally {
            setPropositionEnCours(null);
        }
    };

    // Retire le choix du membre; le serveur refuse cette opération une fois le vote ouvert.
    const retirerChoix = async (propositionId: number) => {
        if (soireeOuverteId === null || membreSelectionne === null) {
            return;
        }

        setRetraitEnCours(propositionId);
        setErreurRetrait('');
        try {
            const response = await fetch(
                `/api/soirees/${soireeOuverteId}/propositions/${propositionId}`,
                {
                    method: 'DELETE',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ membreId: membreSelectionne }),
                },
            );
            if (!response.ok) {
                const data: { error?: string } = await response.json();
                throw new Error(data.error ?? `Impossible de retirer ce choix (HTTP ${response.status}).`);
            }
            setDetailsSoiree(await chargerDetailsSoiree(soireeOuverteId));
        } catch (error) {
            setErreurRetrait(error instanceof Error ? error.message : 'Erreur lors du retrait du choix.');
        } finally {
            setRetraitEnCours(null);
        }
    };

    // Enregistre ou remplace le vote de ce membre pour un film.
    const voter = async (propositionId: number, choix: ChoixVote) => {
        if (soireeOuverteId === null || membreSelectionne === null) {
            return;
        }

        setVoteEnCours(propositionId);
        setErreurVote('');
        try {
            const response = await fetch(`/api/soirees/${soireeOuverteId}/votes`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ membreId: membreSelectionne, propositionId, choix }),
            });
            const data: { error?: string } = await response.json();
            if (!response.ok) {
                throw new Error(data.error ?? `Impossible d’enregistrer le vote (HTTP ${response.status}).`);
            }
            setDetailsSoiree(await chargerDetailsSoiree(soireeOuverteId));
        } catch (error) {
            setErreurVote(error instanceof Error ? error.message : 'Erreur lors de l’enregistrement du vote.');
        } finally {
            setVoteEnCours(null);
        }
    };

    // Envoie une question unique à un autre membre après la fin des votes.
    const poserQuestion = async (event: FormEvent<HTMLFormElement>, destinataireId: number) => {
        event.preventDefault();
        if (soireeOuverteId === null || membreSelectionne === null) {
            return;
        }

        const cleBrouillon = cleBrouillonQuestion(membreSelectionne, destinataireId);
        const texte = (brouillonsQuestions[cleBrouillon] ?? '').trim();
        if (!texte) {
            setErreurQuestions('Écris ta question avant de l’envoyer.');
            return;
        }

        setQuestionEnCours(`question-${destinataireId}`);
        setErreurQuestions('');
        try {
            const response = await fetch(`/api/soirees/${soireeOuverteId}/questions`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    auteurId: membreSelectionne,
                    destinataireId,
                    question: texte,
                }),
            });
            const data: { error?: string } = await response.json();
            if (!response.ok) {
                throw new Error(data.error ?? `Impossible d’envoyer la question (HTTP ${response.status}).`);
            }
            setDetailsSoiree(await chargerDetailsSoiree(soireeOuverteId));
            setBrouillonsQuestions((brouillons) => ({ ...brouillons, [cleBrouillon]: '' }));
        } catch (error) {
            setErreurQuestions(error instanceof Error ? error.message : 'Erreur lors de l’envoi de la question.');
        } finally {
            setQuestionEnCours(null);
        }
    };

    // Seul le destinataire peut enregistrer ou modifier la réponse.
    const repondreQuestion = async (event: FormEvent<HTMLFormElement>, questionId: number) => {
        event.preventDefault();
        if (soireeOuverteId === null || membreSelectionne === null) {
            return;
        }

        const texte = (brouillonsReponses[questionId] ?? '').trim();
        if (!texte) {
            setErreurQuestions('Écris ta réponse avant de l’envoyer.');
            return;
        }

        setQuestionEnCours(`reponse-${questionId}`);
        setErreurQuestions('');
        try {
            const response = await fetch(
                `/api/soirees/${soireeOuverteId}/questions/${questionId}/reponse`,
                {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ membreId: membreSelectionne, reponse: texte }),
                },
            );
            const data: { error?: string } = await response.json();
            if (!response.ok) {
                throw new Error(data.error ?? `Impossible d’envoyer la réponse (HTTP ${response.status}).`);
            }
            setDetailsSoiree(await chargerDetailsSoiree(soireeOuverteId));
            setBrouillonsReponses((brouillons) => ({ ...brouillons, [questionId]: texte }));
        } catch (error) {
            setErreurQuestions(error instanceof Error ? error.message : 'Erreur lors de l’envoi de la réponse.');
        } finally {
            setQuestionEnCours(null);
        }
    };

    // Valeurs dérivées des données reçues, pas des états dupliqués à maintenir.
    const membresAyantChoisi = detailsSoiree
        ? new Set(detailsSoiree.propositions.map((proposition) => proposition.membreId)).size
        : 0;
    const votesExprimes = detailsSoiree
        ? detailsSoiree.propositions.reduce((total, proposition) => total + proposition.votes.length, 0)
        : 0;

    // Toute l’interface dépend de la sélection courante : accueil ou détail de soirée.
    return (
        <main className="App">
            <h1>Bienvenue sur Cinematch</h1>

            {/* Sur l’accueil, on crée une soirée ou on en ouvre une existante. */}
            {soireeOuverteId === null ? (
                <>
                    <section aria-labelledby="creation-titre">
                        <h2 id="creation-titre">Créer une soirée</h2>
                        {/* Les champs sont contrôlés par les états React définis plus haut. */}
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

                    {/* Distingue le chargement, la liste vide et les soirées disponibles. */}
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
                /* Une soirée ouverte affiche son état courant et ses actions. */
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

                            {/* Chaque navigateur choisit le membre qu’il représente dans cette soirée. */}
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
                                            setErreurRetrait('');
                                            setErreurVote('');
                                        }}
                                    >
                                        <option value="">Choisir un membre</option>
                                        {detailsSoiree.membres.map((membre) => (
                                            <option key={membre.id} value={membre.id}>{membre.prenom}</option>
                                        ))}
                                    </select>
                                </label>
                            </section>

                            {/* Avant le vote, chaque membre doit enregistrer un film unique. */}
                            {detailsSoiree.phase === 'selection' ? (
                                <>
                                    <section aria-labelledby="propositions-titre">
                                        <h3 id="propositions-titre">Choix des films</h3>
                                        {/* Le nombre de personnes est distinct du nombre de propositions historiques. */}
                                        <p>
                                            {membresAyantChoisi} membre
                                            {membresAyantChoisi === 1 ? '' : 's'} sur {detailsSoiree.membres.length}
                                            {' '}ont choisi leur film. Les votes s’ouvriront automatiquement quand chacun aura choisi.
                                        </p>
                                        {detailsSoiree.propositions.length > 0 && (
                                            <ul className="liste-films">
                                                {detailsSoiree.propositions.map((proposition) => (
                                                    <li key={proposition.id}>
                                                        <div className="film-fiche">
                                                            <AfficheFilm posterPath={proposition.posterPath} titre={proposition.titre} />
                                                            <div className="film-contenu">
                                                                <h4>{proposition.titre}</h4>
                                                                {proposition.dateSortie && <p>Sortie : {proposition.dateSortie}</p>}
                                                                <p>{proposition.resume || 'Résumé non disponible.'}</p>
                                                                <p>Choisi par {proposition.membrePrenom}</p>
                                                                {proposition.membreId === membreSelectionne && (
                                                                    <button
                                                                        className="bouton-retrait"
                                                                        type="button"
                                                                        disabled={retraitEnCours !== null}
                                                                        onClick={() => void retirerChoix(proposition.id)}
                                                                    >
                                                                        {retraitEnCours === proposition.id
                                                                            ? 'Retrait…'
                                                                            : 'Retirer mon choix'}
                                                                    </button>
                                                                )}
                                                            </div>
                                                        </div>
                                                    </li>
                                                ))}
                                            </ul>
                                        )}
                                        {erreurRetrait && <p className="message-erreur" role="alert">{erreurRetrait}</p>}
                                    </section>

                                    {/* Seul le membre sans choix peut encore chercher et sélectionner un film. */}
                                    {membreSelectionne === null ? (
                                        <p>Choisis ton prénom pour sélectionner ton film.</p>
                                    ) : detailsSoiree.propositions.some((p) => p.membreId === membreSelectionne) ? (
                                        <p>Ton choix est enregistré. La page passera aux votes dès que tous les membres auront choisi.</p>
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
                                                    {/* Désactive les films déjà proposés pour éviter les doublons côté interface. */}
                                                    {films.map((film) => {
                                                        const dejaPropose = detailsSoiree.propositions
                                                            .some((proposition) => proposition.tmdbId === film.id);
                                                        return (
                                                            <li key={film.id}>
                                                                <div className="film-fiche">
                                                                    <AfficheFilm posterPath={film.poster_path} titre={film.title} />
                                                                    <div className="film-contenu">
                                                                        <h4>{film.title}</h4>
                                                                        {film.release_date && <p>Sortie : {film.release_date}</p>}
                                                                        <p>{film.overview || 'Résumé non disponible.'}</p>
                                                                        <button
                                                                            type="button"
                                                                            disabled={dejaPropose || propositionEnCours !== null}
                                                                            onClick={() => void proposerFilm(film)}
                                                                        >
                                                                            {dejaPropose
                                                                                ? 'Déjà choisi'
                                                                                : propositionEnCours === film.id
                                                                                    ? 'Enregistrement…'
                                                                                    : 'Choisir ce film'}
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            </li>
                                                        );
                                                    })}
                                                </ul>
                                            )}
                                            {erreurProposition && <p className="message-erreur" role="alert">{erreurProposition}</p>}
                                        </section>
                                    )}
                                </>
                            ) : (
                                /* Une fois les choix faits, afficher le classement provisoire puis le final. */
                                <>
                                    <section aria-labelledby="votes-titre">
                                        <h3 id="votes-titre">
                                            {detailsSoiree.votesTermines ? 'Classement final' : 'Page des votes'}
                                        </h3>
                                        {detailsSoiree.votesTermines
                                            ? <p className="message-succes">Tous les votes sont enregistrés.</p>
                                            : <p>
                                                Tous les membres ont choisi leur film. Vote : oui (+1), non (−1),
                                                déjà vu (0). Classement provisoire : {votesExprimes} /{' '}
                                                {detailsSoiree.membres.length * detailsSoiree.propositions.length} votes.
                                            </p>}
                                        {detailsSoiree.propositions.length > 0 && (
                                            <p className="film-du-soir">
                                                {detailsSoiree.votesTermines ? 'Film du soir' : 'En tête actuellement'} :{' '}
                                                <strong>{detailsSoiree.propositions[0].titre}</strong>
                                            </p>
                                        )}
                                        {!detailsSoiree.votesTermines && membreSelectionne === null
                                            && <p>Choisis ton prénom pour voter.</p>}
                                        <ol className="liste-classement">
                                            {detailsSoiree.propositions.map((proposition, index) => {
                                                const voteActuel = proposition.votes
                                                    .find((vote) => vote.membreId === membreSelectionne)?.choix;
                                                return (
                                                    <li key={proposition.id} className="carte-classement">
                                                        <div className="film-fiche">
                                                            <AfficheFilm posterPath={proposition.posterPath} titre={proposition.titre} />
                                                            <div className="film-contenu">
                                                                <h4>{index + 1}. {proposition.titre}</h4>
                                                                <p>Score : {proposition.score > 0 ? '+' : ''}{proposition.score}</p>
                                                                <p>
                                                                    Oui : {proposition.oui} · Non : {proposition.non}
                                                                    {' '}· Déjà vu : {proposition.dejaVu}
                                                                </p>
                                                            </div>
                                                        </div>
                                                        {!detailsSoiree.votesTermines && membreSelectionne !== null && (
                                                            <div className="boutons-vote" aria-label={`Voter pour ${proposition.titre}`}>
                                                                {([
                                                                    ['oui', 'Oui (+1)'],
                                                                    ['non', 'Non (−1)'],
                                                                    ['deja_vu', 'Déjà vu (0)'],
                                                                ] as const).map(([choix, libelle]) => (
                                                                    <button
                                                                        key={choix}
                                                                        type="button"
                                                                        className={voteActuel === choix ? 'vote-actif' : ''}
                                                                        disabled={voteEnCours === proposition.id}
                                                                        aria-pressed={voteActuel === choix}
                                                                        onClick={() => void voter(proposition.id, choix)}
                                                                    >
                                                                        {libelle}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </li>
                                                );
                                            })}
                                        </ol>
                                        {erreurVote && <p className="message-erreur" role="alert">{erreurVote}</p>}
                                        <p className="regle-egalite">
                                            En cas d’égalité, le film proposé en premier est classé devant.
                                        </p>
                                    </section>

                                    {/* La conversation n’apparaît qu’après le dernier vote. */}
                                    {detailsSoiree.votesTermines && (
                                        <section aria-labelledby="questions-titre">
                                            <h3 id="questions-titre">Questions entre membres</h3>
                                            <p>Chaque membre peut poser une question à chacun des autres et répondre aux questions reçues.</p>
                                            {membreSelectionne === null ? (
                                                <p>Choisis ton prénom pour poser et recevoir des questions.</p>
                                            ) : (
                                                <>
                                                    {/* Chaque destinataire reçoit un formulaire tant que le duo n’a pas échangé de question. */}
                                                    <h4>Poser une question</h4>
                                                    <ul className="liste-questions">
                                                        {detailsSoiree.membres
                                                            .filter((membre) => membre.id !== membreSelectionne)
                                                            .map((destinataire) => {
                                                                const cleBrouillon = cleBrouillonQuestion(
                                                                    membreSelectionne,
                                                                    destinataire.id,
                                                                );
                                                                const questionDejaPosee = detailsSoiree.questions.find(
                                                                    (question) => question.auteurId === membreSelectionne
                                                                        && question.destinataireId === destinataire.id,
                                                                );
                                                                return (
                                                                    <li key={destinataire.id}>
                                                                        <h5>À {destinataire.prenom}</h5>
                                                                        {questionDejaPosee ? (
                                                                            <>
                                                                                <p>Ta question : {questionDejaPosee.question}</p>
                                                                                <p>
                                                                                    {questionDejaPosee.reponse
                                                                                        ? `Réponse de ${destinataire.prenom} : ${questionDejaPosee.reponse}`
                                                                                        : `En attente de la réponse de ${destinataire.prenom}.`}
                                                                                </p>
                                                                            </>
                                                                        ) : (
                                                                            <form
                                                                                className="form-question"
                                                                                onSubmit={(event) => void poserQuestion(event, destinataire.id)}
                                                                            >
                                                                                <label>
                                                                                    Ta question
                                                                                    <textarea
                                                                                        value={brouillonsQuestions[cleBrouillon] ?? ''}
                                                                                        onChange={(event) => setBrouillonsQuestions(
                                                                                            (brouillons) => ({
                                                                                                ...brouillons,
                                                                                                [cleBrouillon]: event.target.value,
                                                                                            }),
                                                                                        )}
                                                                                        maxLength={1000}
                                                                                        rows={3}
                                                                                        required
                                                                                    />
                                                                                </label>
                                                                                <button
                                                                                    type="submit"
                                                                                    disabled={questionEnCours !== null}
                                                                                >
                                                                                    {questionEnCours === `question-${destinataire.id}`
                                                                                        ? 'Envoi…'
                                                                                        : 'Envoyer la question'}
                                                                                </button>
                                                                            </form>
                                                                        )}
                                                                    </li>
                                                                );
                                                            })}
                                                    </ul>

                                                    {/* Les questions reçues peuvent être répondues ou recevoir une réponse modifiée. */}
                                                    <h4>Questions reçues</h4>
                                                    {detailsSoiree.questions.filter(
                                                        (question) => question.destinataireId === membreSelectionne,
                                                    ).length === 0 ? (
                                                        <p>Tu n’as pas encore reçu de question.</p>
                                                    ) : (
                                                        <ul className="liste-questions">
                                                            {detailsSoiree.questions
                                                                .filter((question) => question.destinataireId === membreSelectionne)
                                                                .map((question) => (
                                                                    <li key={question.id}>
                                                                        <p>
                                                                            <strong>{question.auteurPrenom} te demande :</strong>
                                                                            {' '}{question.question}
                                                                        </p>
                                                                        {question.reponse && (
                                                                            <p>
                                                                                <strong>Ta réponse :</strong> {question.reponse}
                                                                            </p>
                                                                        )}
                                                                        <form
                                                                            className="form-question"
                                                                            onSubmit={(event) => void repondreQuestion(event, question.id)}
                                                                        >
                                                                            <label>
                                                                                {question.reponse ? 'Modifier ta réponse' : 'Ta réponse'}
                                                                                <textarea
                                                                                    value={brouillonsReponses[question.id]
                                                                                        ?? question.reponse
                                                                                        ?? ''}
                                                                                    onChange={(event) => setBrouillonsReponses(
                                                                                        (brouillons) => ({
                                                                                            ...brouillons,
                                                                                            [question.id]: event.target.value,
                                                                                        }),
                                                                                    )}
                                                                                    maxLength={1000}
                                                                                    rows={3}
                                                                                    required
                                                                                />
                                                                            </label>
                                                                            <button
                                                                                type="submit"
                                                                                disabled={questionEnCours !== null}
                                                                            >
                                                                                {questionEnCours === `reponse-${question.id}`
                                                                                    ? 'Envoi…'
                                                                                    : question.reponse
                                                                                        ? 'Enregistrer la réponse'
                                                                                        : 'Répondre'}
                                                                            </button>
                                                                        </form>
                                                                    </li>
                                                                ))}
                                                        </ul>
                                                    )}
                                                    {erreurQuestions && <p className="message-erreur" role="alert">{erreurQuestions}</p>}
                                                </>
                                            )}
                                        </section>
                                    )}
                                </>
                            )}
                        </>
                    )}
                </section>
            )}
        </main>
    );
}
