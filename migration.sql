create table if not exists tenants(id text primary key, secret text not null, cursor_page int default 1);
create table if not exists permits(tenant text, at timestamptz default clock_timestamp());
create index if not exists permits_idx on permits(tenant,at);
create table if not exists cases(
 id uuid primary key default gen_random_uuid(), tenant text not null references tenants, awb text not null, ndr text not null,
 brand text not null, reason text not null, lang text not null, contact text not null, data text not null,
 status text default 'waiting', human boolean default false, stopped boolean default false,
 attempted timestamptz not null, started timestamptz default now(), finished timestamptz, due timestamptz, reminded boolean default false,
 unique(tenant,ndr), unique(tenant,awb,ndr,id));
create index if not exists due_idx on cases(due) where due is not null;
create index if not exists inbox_idx on cases(tenant,started);
create table if not exists suppression(tenant text references tenants,contact text,primary key(tenant,contact));
create table if not exists history(seq bigserial primary key, cid uuid not null references cases, at timestamptz default clock_timestamp(), actor text not null, event text not null, body text);
create index if not exists thread_idx on history(cid,seq);
create table if not exists actions(
 id uuid primary key default gen_random_uuid(),cid uuid not null,tenant text not null,awb text not null,ndr text not null,
 kind text not null, payload text not null, revision int default 1, token uuid unique not null default gen_random_uuid(),
 status text default 'queued', attempts int default 0, error text, evidence text,
 created timestamptz default now(), updated timestamptz default now(), unique(cid,kind,revision),
 foreign key(tenant,awb,ndr,cid) references cases(tenant,awb,ndr,id));
create index if not exists pending_idx on actions(status,updated);
create table if not exists usage_log(cid uuid references cases, at timestamptz default now(), prompt int, completion int, cost float);
create table if not exists evaluations(at timestamptz default now(), report jsonb);
create or replace function protect_ledger() returns trigger language plpgsql as $$
begin
 if (new.id,new.cid,new.tenant,new.awb,new.ndr,new.kind,new.payload,new.revision,new.token) is distinct from (old.id,old.cid,old.tenant,old.awb,old.ndr,old.kind,old.payload,old.revision,old.token) then raise exception 'immutable action'; end if;
 return new;
end $$;
create or replace trigger immutable before update on actions for each row execute function protect_ledger();
alter table permits drop constraint if exists permits_tenant_fkey;
create index if not exists usage_case_idx on usage_log(cid);
