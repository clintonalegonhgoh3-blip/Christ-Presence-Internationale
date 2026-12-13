// Tests des données du site : coordonnées, événements et annonces.
// Responsable : BACKEND (src/services/schema-contenu.js), tests ajoutés avec le code.
const { chargerContenu, annoncesActives } = require('../src/services/contenu');
const { verifierContenu, verifierContenusPrincipaux } = require('../src/services/schema-contenu');
const { donneesPage } = require('../src/rendu');

const chemins = (erreurs) => erreurs.map((e) => e.chemin);

describe('les vrais fichiers de content/ respectent la structure attendue', () => {
  test('site.json et activites.json n’ont aucune erreur', () => {
    // En cas d'échec, le message affiche la liste des erreurs à corriger.
    expect(verifierContenusPrincipaux()).toEqual([]);
  });
});

describe('coordonnées (site.json)', () => {
  const site = () => chargerContenu('site');

  test('des coordonnées réelles sont acceptées', () => {
    const reel = {
      ...site(),
      telephone: '+225 01 02 03 04 05',
      courriel: 'contact@cpi-eglise.org',
      adresse: { rue: '12 rue de la Paix', codePostal: '75002', ville: 'Paris', complement: '' },
      carte: {
        urlIntegration: 'https://www.openstreetmap.org/export/embed.html?bbox=2.3%2C48.8%2C2.4%2C48.9&marker=48.86%2C2.34',
        lienItineraire: 'https://www.openstreetmap.org/?mlat=48.86&mlon=2.34',
      },
      reseaux: [{ nom: 'Facebook', url: 'https://www.facebook.com/exemple' }],
    };
    expect(verifierContenu('site', reel)).toEqual([]);
  });

  test('refuse un courriel, un téléphone ou un code postal mal écrit', () => {
    const erreurs = verifierContenu('site', {
      ...site(),
      courriel: 'contact@',
      telephone: 'appelez-nous',
      adresse: { rue: 'x', codePostal: '!!', ville: 'x', complement: '' },
    });
    expect(chemins(erreurs).sort()).toEqual(['adresse.codePostal', 'courriel', 'telephone']);
  });

  test('refuse une carte qui n’est pas OpenStreetMap (elle serait bloquée par la politique de sécurité)', () => {
    const erreurs = verifierContenu('site', {
      ...site(),
      carte: { urlIntegration: 'https://www.google.com/maps/embed?pb=123', lienItineraire: '' },
    });
    expect(chemins(erreurs)).toEqual(['carte.urlIntegration']);
  });

  test('refuse un lien qui n’est pas en https (dont javascript:)', () => {
    const erreurs = verifierContenu('site', {
      ...site(),
      carte: { urlIntegration: '', lienItineraire: 'javascript:alert(1)' },
      reseaux: [{ nom: 'Facebook', url: 'http://facebook.com/x' }],
    });
    expect(chemins(erreurs).sort()).toEqual(['carte.lienItineraire', 'reseaux[0].url']);
  });

  test('signale une rubrique manquante ou du mauvais type', () => {
    const { adresse, ...sansAdresse } = site();
    expect(chemins(verifierContenu('site', sansAdresse))).toContain('adresse');
    expect(chemins(verifierContenu('site', { ...site(), reseaux: 'Facebook' }))).toEqual(['reseaux']);
    expect(chemins(verifierContenu('site', { ...site(), telephone: 12345 }))).toEqual(['telephone']);
  });
});

describe('événements et annonces (activites.json)', () => {
  const activites = () => chargerContenu('activites');

  test('refuse une date d’événement impossible ou mal écrite', () => {
    const base = activites();
    const evenements = [
      { ...base.evenements[0], date: '24/12/2026' },
      { ...base.evenements[0], date: '2026-02-31' },
      { ...base.evenements[0], date: '2026-12-24' },
      { ...base.evenements[0], date: '' },
    ];
    expect(chemins(verifierContenu('activites', { ...base, evenements }))).toEqual(['evenements[0].date', 'evenements[1].date']);
  });

  test('refuse une annonce sans titre ou dont la fin précède le début', () => {
    const base = activites();
    const annonces = [
      { titre: '', texte: 'Bonjour', dateDebut: '', dateFin: '' },
      { titre: 'Collecte', texte: 'Bonjour', dateDebut: '2026-12-20', dateFin: '2026-12-10' },
    ];
    expect(chemins(verifierContenu('activites', { ...base, annonces })).sort()).toEqual(['annonces[0].titre']);
    expect(chemins(verifierContenu('activites', { ...base, annonces: [annonces[1]] }))).toEqual(['annonces[0].dateFin']);
  });

  test('les annonces sont facultatives', () => {
    const { annonces, ...sansAnnonces } = activites();
    expect(verifierContenu('activites', sansAnnonces)).toEqual([]);
  });
});

describe('annoncesActives', () => {
  const aujourdhui = new Date('2026-12-13T10:00:00Z');

  test('masque les annonces expirées ou pas encore commencées, la plus récente d’abord', () => {
    const resultat = annoncesActives(
      [
        { titre: 'Expirée', dateDebut: '2026-11-01', dateFin: '2026-12-12' },
        { titre: 'Dernier jour', dateDebut: '2026-12-01', dateFin: '2026-12-13' },
        { titre: 'À venir', dateDebut: '2026-12-14', dateFin: '' },
        { titre: 'Sans dates', dateDebut: '', dateFin: '' },
        { titre: 'Récente', dateDebut: '2026-12-10', dateFin: '' },
      ],
      aujourdhui
    );
    expect(resultat.map((a) => a.titre)).toEqual(['Récente', 'Dernier jour', 'Sans dates']);
  });

  test('accepte une liste absente', () => {
    expect(annoncesActives(undefined, aujourdhui)).toEqual([]);
  });
});

describe('données envoyées aux pages (donneesPage)', () => {
  test('contiennent les annonces et le prochain événement pour les vues', () => {
    const donnees = donneesPage('horaires-activites');
    expect(Array.isArray(donnees.annonces)).toBe(true);
    expect(donnees.annonces.length).toBeGreaterThan(0);
    expect(donnees).toHaveProperty('prochainEvenement');
    expect(donnees.site.nom).toBeTruthy();
  });
});
