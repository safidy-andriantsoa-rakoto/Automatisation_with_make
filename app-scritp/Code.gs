const URL_WEBHOOK = 'MAKE_WEBHOOK_URL'; // url du webhook dans le Make
const NOM_ONGLET = 'SHEET_NAME'; // nom exact de l'onglet des offres

// En-têtes du Sheet (en minuscules) lus par la page
const COLONNES = {
  titre: 'titre', entreprise: 'entreprise', lien: 'lien', analyser: 'analyser',
  score: 'score', forts: 'points forts', faibles: 'points faibles',
  motscles: 'mots-cles manquants', ajustements: 'ajustements cv',
  recommandation: 'recommandation', lettre: 'lettre',
  message: 'message recruteur', erreur: 'erreur'
};

function doGet() {
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Assistant candidatures')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function echapper_(t) { return JSON.stringify(String(t)).slice(1, -1); }

function feuille_() {
  const f = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(NOM_ONGLET);
  if (!f) throw new Error('Onglet introuvable : ' + NOM_ONGLET);
  return f;
}

function entetes_(f) {
  return f.getRange(1, 1, 1, f.getLastColumn()).getValues()[0]
    .map(function (h) { return String(h).trim().toLowerCase(); });
}

function envoyerVersMake_(f, ligne) {
  if (URL_WEBHOOK.indexOf('http') !== 0) throw new Error('URL du webhook non renseignee dans le script.');
  const entetes = entetes_(f);
  const d = f.getRange(ligne, 1, 1, entetes.length).getValues()[0];
  function lire(nom) { const i = entetes.indexOf(nom); return i === -1 ? '' : d[i]; }
  const feuilleCV = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('CV');
  const cv = feuilleCV ? feuilleCV.getRange('A1').getValue() : '';

  const reponse = UrlFetchApp.fetch(URL_WEBHOOK, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify({
      ligne: ligne,
      titre: lire('titre'),
      entreprise: lire('entreprise'),
      lien: lire('lien'),
      titre_json: echapper_(lire('titre')),
      entreprise_json: echapper_(lire('entreprise')),
      description_json: echapper_(lire('description')),
      cv_json: echapper_(cv)
    }),
    muteHttpExceptions: true
  });
  return reponse.getResponseCode();
}

// Déclencheur « Lors de la modification » : saisie de "oui" dans le Sheet
function envoyerOffre(e) {
  const f = e.range.getSheet();
  const ligne = e.range.getRow();
  if (ligne < 2) return;
  const col = entetes_(f).indexOf('analyser') + 1;
  if (col === 0 || e.range.getColumn() !== col) return;
  const v = String(e.value).trim().toLowerCase();
  if (v !== 'oui' && v !== '1') return;
  Logger.log('Make: ' + envoyerVersMake_(f, ligne));
}

// Appelée par la page web
function ajouterOffre(o) {
  const description = String(o.description || '').trim().slice(0, 15000);
  if (!description) throw new Error('La description est vide.');
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const f = feuille_();
    const entetes = entetes_(f);
    const ligne = f.getLastRow() + 1;
    function ecrire(nom, val, texte) {
      const i = entetes.indexOf(nom);
      if (i === -1) return;
      const c = f.getRange(ligne, i + 1);
      if (texte) c.setNumberFormat('@');
      c.setValue(val);
    }
    ecrire('date', new Date(), false);
    ecrire('titre', String(o.titre || '').trim(), true);
    ecrire('entreprise', String(o.entreprise || '').trim(), true);
    ecrire('lien', String(o.lien || '').trim(), true);
    ecrire('description', description, true);
    ecrire('analyser', 'oui', false);
    SpreadsheetApp.flush();

    let code;
    try { code = envoyerVersMake_(f, ligne); }
    catch (err) { ecrire('analyser', 'erreur', false); ecrire('erreur', err.message, true); throw err; }
    if (code < 200 || code >= 300) {
      const msg = 'Make a refuse la requete (code ' + code + '). Le scenario est-il sur ON ?';
      ecrire('analyser', 'erreur', false);
      ecrire('erreur', msg, true);
      throw new Error(msg);
    }
    return ligne;
  } finally {
    lock.releaseLock();
  }
}

// Appelée par la page web : les 30 dernières offres, la plus récente en premier
function listerOffres() {
  const f = feuille_();
  const dernier = f.getLastRow();
  if (dernier < 2) return [];
  const entetes = entetes_(f);
  const debut = Math.max(2, dernier - 29);
  const vals = f.getRange(debut, 1, dernier - debut + 1, entetes.length).getDisplayValues();
  const res = vals.map(function (ligneVals, k) {
    const o = { ligne: debut + k };
    Object.keys(COLONNES).forEach(function (cle) {
      const i = entetes.indexOf(COLONNES[cle]);
      o[cle] = i === -1 ? '' : ligneVals[i];
    });
    return o;
  }).filter(function (o) { return o.titre || o.entreprise || o.analyser; });
  return res.reverse();
}


