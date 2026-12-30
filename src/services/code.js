// Code à 6 chiffres des responsables (norme TOTP, RFC 6238), codes de secours et QR code.
const crypto = require('crypto');
const qrcode = require('qrcode-generator');

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const SECONDES = 30;
const NOMBRE_SECOURS = 10;

const nouveauTexte = (longueur) => Array.from({ length: longueur }, () => ALPHABET[crypto.randomInt(32)]).join('');
const nouvelleCle = () => nouveauTexte(32);

function decoder(cle) {
  let bits = '';
  for (const lettre of cle) bits += ALPHABET.indexOf(lettre).toString(2).padStart(5, '0');
  return Buffer.from((bits.match(/.{8}/g) || []).map((octet) => parseInt(octet, 2)));
}

const pasActuel = (maintenant = Date.now()) => Math.floor(maintenant / 1000 / SECONDES);

function codePour(cle, pas) {
  const compteur = Buffer.alloc(8);
  compteur.writeBigUInt64BE(BigInt(pas));
  const h = crypto.createHmac('sha1', decoder(cle)).update(compteur).digest();
  const nombre = h.readUInt32BE(h[19] & 15) & 0x7fffffff;
  return String(nombre % 1_000_000).padStart(6, '0');
}

// Renvoie le numéro du pas accepté, ou null. Tolère 30 secondes d'écart d'horloge.
function verifierCode(cle, saisie, maintenant = Date.now()) {
  if (!/^\d{6}$/.test(saisie)) return null;
  const pas = pasActuel(maintenant);
  let trouve = null;
  for (const p of [pas - 1, pas, pas + 1]) {
    if (crypto.timingSafeEqual(Buffer.from(codePour(cle, p)), Buffer.from(saisie))) trouve = p;
  }
  return trouve;
}

const nettoyer = (saisie) => String(saisie ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const nouveauxSecours = () => Array.from({ length: NOMBRE_SECOURS }, () => nouveauTexte(10).replace(/^(.{5})/, '$1-'));

const adresseCle = (cle, courriel) => {
  const emetteur = encodeURIComponent('Christ Présence Internationale');
  return `otpauth://totp/${emetteur}:${encodeURIComponent(courriel)}?secret=${cle}&issuer=${emetteur}`;
};

function qrPour(texte) {
  const qr = qrcode(0, 'M');
  qr.addData(texte);
  qr.make();
  return `data:image/svg+xml;base64,${Buffer.from(qr.createSvgTag({ cellSize: 4, margin: 16, scalable: true })).toString('base64')}`;
}

module.exports = { nouvelleCle, codePour, pasActuel, verifierCode, nettoyer, nouveauxSecours, adresseCle, qrPour };
