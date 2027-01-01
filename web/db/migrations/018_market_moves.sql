-- What consulting and CRM firms changed: the "Market moves" part of the Radar page. Each one is our own sentence with a link to its source.
set search_path = tracker;

create table market_move (
  id bigint generated always as identity primary key,
  side text not null check (side in ('services', 'crm')), -- professional services, or Salesforce and its rivals
  company text not null check (has_text(company)),
  what text not null check (has_text(what)),
  why text not null check (has_text(why)),
  publisher text not null check (has_text(publisher)),
  date_words text not null check (has_text(date_words)),
  url text not null check (url ~ '^https://'),
  rank smallint not null default 1,
  hidden boolean not null default false,
  unique (url)
);
create view pilot.market_moves as select id, side, company, what, why, publisher, date_words, url, rank from market_move where not hidden;

grant select on market_move to owner, pipeline;
grant insert, update on market_move to owner, pipeline;
grant select on pilot.market_moves to reader, owner, pipeline, desk;
