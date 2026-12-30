-- Structure de la base de données (PostgreSQL).
-- Ce fichier est rejoué à chaque démarrage : chaque instruction doit pouvoir
-- être exécutée plusieurs fois sans rien casser (« if not exists »).

create table if not exists reglages (
  cle text primary key,
  valeur text not null
);

-- Textes du site modifiés par les responsables. Tant qu'un fichier n'a pas été
-- modifié en ligne, c'est la version du dossier content/ qui s'affiche.
create table if not exists contenus (
  nom text primary key,
  donnees text not null,
  modifie_le timestamptz not null default now()
);

create table if not exists membres (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  courriel text unique,
  telephone text not null default '',
  langue text not null default 'fr' check (langue in ('fr', 'en')),
  role text not null default 'membre' check (role in ('membre', 'responsable')),
  statut text not null default 'a_confirmer' check (statut in ('a_confirmer', 'confirme')),
  mot_de_passe text,
  cree_le timestamptz not null default now()
);

-- Seule l'empreinte des jetons est gardée : une copie de la base ne permet pas de se connecter.
create table if not exists sessions (
  empreinte text primary key,
  membre_id uuid not null references membres (id) on delete cascade,
  expire_le timestamptz not null
);

create table if not exists activations (
  empreinte text primary key,
  membre_id uuid not null references membres (id) on delete cascade,
  expire_le timestamptz not null
);

-- Les dates sont au format AAAA-MM-JJ et les heures au format HH:MM.
create table if not exists evenements (
  id uuid primary key default gen_random_uuid(),
  titre_fr text not null,
  titre_en text not null default '',
  date text not null,
  heure_debut text not null default '',
  heure_fin text not null default '',
  lieu text not null default '',
  description_fr text not null default '',
  description_en text not null default ''
);

create table if not exists predications (
  id uuid primary key default gen_random_uuid(),
  titre_fr text not null,
  titre_en text not null default '',
  orateur text not null,
  date text not null,
  passage_fr text not null default '',
  passage_en text not null default '',
  resume_fr text not null default '',
  resume_en text not null default '',
  audio text not null default '',
  video text not null default ''
);

create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  nom text not null,
  email text not null,
  message text not null,
  traite boolean not null default false,
  recu_le timestamptz not null default now()
);

create table if not exists prieres (
  id uuid primary key default gen_random_uuid(),
  nom text not null default '',
  contact text not null default '',
  sujet text not null,
  traite boolean not null default false,
  recu_le timestamptz not null default now()
);

-- Compteur anti-abus (formulaires et connexion).
create table if not exists tentatives (
  cle text not null,
  le timestamptz not null default now()
);
create index if not exists tentatives_cle on tentatives (cle, le);
