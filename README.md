# Assistant de candidature automatisé

Automatisation personnelle qui compare une offre d'emploi à mon CV avec une IA générative. Pour chaque offre, elle produit un score de correspondance, les points forts et faibles, les ajustements à faire sur le CV, un brouillon de lettre de motivation et un message pour le recruteur. Les résultats reviennent dans la ligne de l'offre, dans Google Sheets.

> Projet personnel, construit avec des outils gratuits (plan gratuit de Make, API Gemini, Google Sheets). L'IA prépare les textes, **je relis et j'envoie moi-même** : aucune action n'est automatisée sur LinkedIn.

<!-- Ajouter ici une capture d'écran du Sheet (données personnelles floutées) -->
<!-- ![Aperçu](docs/apercu.png) -->

## Fonctionnement

1. Je colle une offre dans le Google Sheet (titre, entreprise, lien, description) et je tape `oui` dans la colonne **Analyser**.
2. Un script Google Apps Script détecte la modification et envoie la ligne à un webhook Make.
3. Make appelle l'API Gemini avec l'offre, mon CV et mes critères.
4. Gemini répond en JSON structuré. Make le découpe et écrit chaque champ dans la bonne colonne.
5. La colonne **Analyser** passe à `fait`. En cas d'échec, elle passe à `erreur` et la colonne **Erreur** donne la cause.

## Architecture

```
Google Sheet (saisie de "oui")
        │  déclencheur "lors de la modification"
        ▼
Google Apps Script ──────────────► Webhook Make
                                      │
                                      ▼
                              HTTP : API Gemini (sortie JSON imposée par un schéma)
                                      │
                                      ▼
                                 Parse JSON
                                      │
                                      ▼
                         Google Sheets : Update a Row
                                      │
              (en cas d'erreur du HTTP) └──► Update a Row : "erreur" + message ──► Ignore
```

Le webhook n'est appelé que lorsque je valide une offre. Le scénario ne consomme donc aucun crédit Make tant que je n'ajoute rien, contrairement à un déclencheur qui interroge le Sheet toutes les 15 minutes.

## Fonctionnalités

- Score de correspondance offre / CV
- Points forts et points faibles propres à chaque offre
- Mots-clés de l'offre absents du CV
- Ajustements concrets à apporter au CV pour cette offre
- Recommandation : postuler, adapter le CV ou passer
- Brouillon de lettre de motivation et message court pour le recruteur
- Suivi de candidature dans le même Sheet (envoyée, réponse, date de relance)
- Gestion d'erreur explicite : code et explication en français dans le Sheet
- Utilisable depuis mon téléphone (application Google Sheets)
- Interface web optionnelle (application web Apps Script) pour ajouter une offre et consulter les résultats

## Stack

| Rôle | Outil |
|---|---|
| Orchestration | Make (plan gratuit) |
| IA générative | API Gemini, modèle Flash-Lite (offre gratuite) |
| Interface et données | Google Sheets |
| Déclenchement et interface web | Google Apps Script (JavaScript) |
| Échanges | Webhook, API REST, JSON |

## Structure du dépôt

```
.
├── README.md
├── apps-script/
│   ├── Code.gs          # déclencheur, envoi vers Make, API de la page web
│   └── Index.html       # interface web (optionnelle)
├── make/
│   └── scenario.blueprint.json   # scénario exporté, SANS clé API
└── docs/
    └── apercu.png       # capture d'écran sans donnée personnelle
```

## Installation

### 1. Google Sheet

Créer une feuille avec ces en-têtes en ligne 1, dans cet ordre :

```
Date, Titre, Entreprise, Lien, Description, Analyser, Score, Points forts, Points faibles,
Mots-cles manquants, Ajustements CV, Recommandation, Lettre, Message recruteur,
Candidature envoyee, Reponse, Date relance, Erreur
```

Créer un second onglet nommé **CV** et coller le texte du CV dans la cellule A1.

Le script retrouve les colonnes par leur nom : ne pas renommer `Analyser`, `Titre`, `Entreprise`, `Lien` et `Description`.

### 2. Clé Gemini

Créer une clé sur Google AI Studio. Elle sera saisie uniquement dans le module HTTP de Make (en-tête `x-goog-api-key`), jamais dans le code ni dans le dépôt.

### 3. Scénario Make

Modules, dans l'ordre :

1. **Webhooks → Custom webhook** : copier l'URL générée.
2. **HTTP → Make a request** : `POST https://generativelanguage.googleapis.com/v1beta/interactions`, authentification « No authentication », en-tête `x-goog-api-key`, corps JSON (voir ci-dessous), *Parse response* = Yes.
3. **JSON → Parse JSON** : structure de données à 8 champs (voir ci-dessous), champ *JSON string* = le `text` de l'étape `model_output` de la réponse.
4. **Google Sheets → Update a Row** : *Row number* = `ligne` envoyé par le webhook, une variable du Parse JSON par colonne, `fait` dans Analyser.
5. Gestionnaire d'erreur sur le module HTTP : *Update a Row* (Analyser = `erreur`, Erreur = code et message), puis *Ignore*.

Les variables ne se tapent pas à la main : elles se choisissent dans le panneau de Make pour que les numéros de modules soient corrects.

<details>
<summary>Corps de la requête HTTP et schéma de sortie</summary>

```json
{
  "model": "gemini-3.5-flash-lite",
  "input": "Tu es un recruteur expert et honnete. Compare mon CV a cette offre.\n\nMES CRITERES: [VILLE, TELETRAVAIL, LANGUES, SALAIRE]\n\nMON CV:\n{{webhook.cv_json}}\n\nOFFRE:\nTitre: {{webhook.titre_json}}\nEntreprise: {{webhook.entreprise_json}}\n{{webhook.description_json}}\n\nCONSIGNES: base-toi uniquement sur mon CV reel, n'invente aucune competence ni experience. Un tiret par ligne dans les champs texte. La lettre fait 150 a 200 mots, ton direct et sincere, en francais, en 3 paragraphes. Le message recruteur fait 3 a 4 lignes.",
  "response_format": {
    "type": "text",
    "mime_type": "application/json",
    "schema": {
      "type": "object",
      "properties": {
        "score": { "type": "string" },
        "points_forts": { "type": "string" },
        "points_faibles": { "type": "string" },
        "mots_cles_manquants": { "type": "string" },
        "ajustements_cv": { "type": "string" },
        "recommandation": { "type": "string" },
        "lettre": { "type": "string" },
        "message_recruteur": { "type": "string" }
      }
    }
  }
}
```

`{{webhook.…}}` représente les variables du module Webhook, à insérer depuis le panneau de Make.

</details>

### 4. Apps Script

1. Dans le Sheet : *Extensions → Apps Script*, puis coller `Code.gs` (et `Index.html` pour l'interface web).
2. Remplacer `URL_WEBHOOK` par l'URL du webhook Make.
3. Créer un déclencheur : fonction `envoyerOffre`, source « À partir d'une feuille de calcul », événement « Lors de la modification ».
4. Pour l'interface web : *Déployer → Application web*, exécution « Moi », accès « Moi uniquement ».

### 5. Activation

Passer le scénario Make sur **ON**. Sans cela, le webhook ne reçoit rien (ni depuis l'ordinateur, ni depuis le téléphone).

## Utilisation

1. Remplir Titre, Entreprise, Lien et Description.
2. Taper `oui` dans **Analyser**, en dernier.
3. Attendre 10 à 30 secondes : les colonnes de résultat se remplissent.
4. Relire, corriger, puis envoyer la candidature moi-même.

Pour relancer une ligne en erreur : vider les cellules Analyser et Erreur, puis retaper `oui`.

## Coût et limites

- Environ 4 crédits Make par offre analysée (webhook, HTTP, Parse JSON, mise à jour). Avec les 1 000 crédits du plan gratuit, cela représente de l'ordre de 250 offres par mois. Les quotas de Make et de Gemini changent : à vérifier sur leurs sites.
- Le plan gratuit de Make limite le nombre de scénarios actifs.
- La qualité de l'analyse dépend du contenu du CV : un CV peu détaillé donne un score bas et des conseils génériques.
- L'IA peut se tromper sur un détail de l'offre. Les textes générés sont des **brouillons** à relire.
- Les offres sont saisies à la main : le scraping de LinkedIn est contraire à ses conditions d'utilisation et n'est pas utilisé.

## Sécurité

- La clé API n'est stockée que dans Make. Elle ne figure ni dans le code, ni dans le blueprint publié.
- L'URL du webhook est un secret : quiconque la connaît peut déclencher le scénario et consommer des crédits. Elle n'est pas publiée, et le script indique `COLLEZ_ICI_L_URL` dans ce dépôt.
- L'interface web est restreinte à mon compte Google.
- Le CV et les offres contiennent des données personnelles : le dépôt ne contient que des exemples fictifs.

## Ce que ce projet m'a appris

- Assembler une chaîne d'automatisation (webhook, API, JSON) avec Make
- Appeler une API d'IA générative et imposer une sortie JSON structurée
- Rédiger un prompt avec contraintes (pas d'invention, format de sortie, ton)
- Écrire un script Google Apps Script en JavaScript (déclencheur, lecture des en-têtes, échappement du JSON)
- Déboguer une chaîne de services (autorisations, variables, formats de réponse)
- Concevoir sous contrainte de coût (crédits, quotas, déclenchement sans interrogation régulière)

## Pistes d'amélioration

- Préparation d'entretien générée à partir de l'offre et des points faibles identifiés
- Rappels de relance par email (script Apps Script déclenché chaque jour)
- Analyse des mots-clés manquants les plus fréquents sur l'ensemble des offres
- Mesure de l'efficacité : le score prédit-il les entretiens obtenus ?

## Auteur

[Safidy nom] · [www.linkedin.com/in/rakotoarimanana-safidy-andriantsoa-28845225b LinkedIn]
