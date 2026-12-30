-- Espace des responsables : code à 6 chiffres, connexion plus courte, journal des actions.

-- code_secret : clé partagée avec l'application de codes du responsable. Elle doit rester
-- lisible par le serveur pour vérifier les codes.
-- code_dernier_pas : dernier code accepté (un code ne sert qu'une fois).
alter table membres add column if not exists code_secret text;
alter table membres add column if not exists code_dernier_pas integer not null default 0;

-- code_valide : la personne a aussi donné son code à 6 chiffres.
-- code_propose : clé montrée pendant l'installation, pas encore confirmée.
alter table sessions add column if not exists cree_le timestamptz not null default now();
alter table sessions add column if not exists vu_le timestamptz not null default now();
alter table sessions add column if not exists code_valide boolean not null default false;
alter table sessions add column if not exists code_propose text;

create table if not exists codes_secours (
  empreinte text not null,
  membre_id uuid not null references membres (id) on delete cascade,
  primary key (membre_id, empreinte)
);

-- « auteur » garde le nom du responsable. La personne concernée n'est qu'un lien : si son
-- compte est supprimé, son nom disparaît aussi du journal.
create table if not exists journal (
  id uuid primary key default gen_random_uuid(),
  le timestamptz not null default now(),
  auteur text not null,
  action text not null,
  detail text not null default '',
  cible_id uuid references membres (id) on delete set null
);
create index if not exists journal_le on journal (le desc);
