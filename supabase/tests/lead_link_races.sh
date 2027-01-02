#!/usr/bin/env bash
# #4841: public.link_lead_to_client against what else writes the same lead and client at the same moment — two real sessions, called by
# run.sh on its database after core_rls.sql; the arguments are its psql. No race hangs on a pause: the first session stops where it holds
# its locks (tst.hold — in its text, or before its write of the lead when tst.hold_at is set) until the second IS waiting for a lock, and
# the second starts only when the first holds. Neither within 60 s — FAILED. A deadlock (40P01) in either session is a failure.
set -euo pipefail
[[ $# -gt 0 ]] || { echo "called by run.sh with its psql as the arguments" >&2; exit 1; }
P=("$@")
OUT="$(mktemp -d "${TMPDIR:-/tmp}/lead-races.XXXXXX")"; trap 'rm -rf "$OUT"' EXIT
CO=ca000000-0000-0000-0000-000000000000
OWNER=a0000000-0000-0000-0000-000000000001; SALES=a4842000-0000-4000-8000-000000000001; STRANGER=b0000000-0000-0000-0000-000000000001
cu() { echo "c4842000-0000-4000-8000-0000000000$1"; }; pr() { echo "d4842000-0000-4000-8000-0000000000$1"; }; le() { echo "1e484200-0000-4000-8000-0000000000$1"; }
vi() { echo "f4842000-0000-4000-8000-0000000000$1"; }
# T789: a client, his person, his place, a lead, a draft, a visit
mc() { echo "c7890000-0000-4000-8000-000000000$1"; }; mp() { echo "b7890000-0000-4000-8000-000000000$1"; }; ma() { echo "d7890000-0000-4000-8000-000000000$1"; }
ml() { echo "1e789000-0000-4000-8000-0000000000$1"; }; me() { echo "e7890000-0000-4000-8000-0000000000$1"; }; mv_id() { echo "f7890000-0000-4000-8000-0000000000$1"; }

{
  cat <<'SQL'
-- the first session: holds here until the second waits for a lock
create or replace function tst.hold(p_race text) returns void language plpgsql security definer set search_path = '' as $$
declare t0 timestamptz := clock_timestamp();
begin
  perform pg_advisory_xact_lock_shared(4841, hashtext(p_race));   -- «I hold»
  loop
    perform pg_stat_clear_snapshot();
    exit when exists (select 1 from pg_stat_activity where application_name = 'race2 ' || p_race and wait_event_type = 'Lock');
    if clock_timestamp() - t0 > interval '60 s' then raise exception 'the second session never waited for a lock'; end if;
    perform pg_sleep(0.02);
  end loop;
end $$;
-- …or, when the second must not wait at all: holds until it has come and gone (a pause of a second was missed on a busy machine)
create or replace function tst.hold_through(p_race text) returns void language plpgsql security definer set search_path = '' as $$
declare t0 timestamptz := clock_timestamp(); v_came boolean := false; v_here boolean;
begin
  perform pg_advisory_xact_lock_shared(4842, hashtext(p_race));   -- «do not start until I have seen you»: before «I hold»
  perform pg_advisory_xact_lock_shared(4841, hashtext(p_race));   -- «I hold»
  loop
    perform pg_stat_clear_snapshot();
    v_here := exists (select 1 from pg_stat_activity where application_name = 'race2 ' || p_race);
    exit when v_came and not v_here;
    if v_here and not v_came then
      v_came := true;
      perform pg_advisory_xact_lock_shared(4843, hashtext(p_race));   -- «seen»: it may come and go now, however fast
    end if;
    if clock_timestamp() - t0 > interval '60 s' then raise exception 'the second session never came, or waited'; end if;
    perform pg_sleep(0.02);
  end loop;
end $$;
-- the second session: starts when the first holds
create or replace function tst.after_hold(p_race text) returns void language plpgsql security definer set search_path = '' as $$
declare t0 timestamptz := clock_timestamp();
begin
  while not exists (select 1 from pg_locks where locktype = 'advisory' and classid = 4841 and objid = (hashtext(p_race)::bigint & 4294967295)::oid and granted)
        -- held by tst.hold_through: only once the first has seen this session (else it came and went between two looks)
        or (exists (select 1 from pg_locks where locktype = 'advisory' and classid = 4842 and objid = (hashtext(p_race)::bigint & 4294967295)::oid and granted)
            and not exists (select 1 from pg_locks where locktype = 'advisory' and classid = 4843 and objid = (hashtext(p_race)::bigint & 4294967295)::oid and granted)) loop
    if clock_timestamp() - t0 > interval '60 s' then raise exception 'the first session never held its locks'; end if;
    perform pg_sleep(0.02);
  end loop;
end $$;
create or replace function tst.hold_write() returns trigger language plpgsql as $$ begin
  if coalesce(current_setting('tst.hold_at', true), '') <> '' then perform tst.hold(current_setting('tst.hold_at')); end if;
  return new;
end $$;
create trigger t00_tst_hold before update on public.leads for each row execute function tst.hold_write();
SQL
  echo "insert into auth.users (id, email, raw_user_meta_data) values ('$SALES', 'sales4842@a.test', '{\"full_name\":\"T4841 Race Sales\"}');
    insert into public.memberships (company_id, user_id, role, status) values ('$CO', '$SALES', 'sales', 'active');"
  for k in 11 12 21 31 41 42 51 61 71 72 81; do   # the clients have no main person: a link writes into them (t87)
    echo "insert into public.customers (id, company_id, display_name, status) values ('$(cu $k)', '$CO', 'T4841 race $k', '$([[ $k == 4* ]] && echo prospect || echo active)');
      insert into public.properties (id, company_id, customer_id, address_line1, address_city, stories) values ('$(pr $k)', '$CO', '$(cu $k)', '$k Race St', 'Pasadena', 1);"
  done
  for k in 11 21 22 31 41 42 51 61 71 81; do
    echo "insert into public.leads (id, company_id, source_id, contact_name, phone) values ('$(le $k)', '$CO', '1a000000-0000-0000-0000-000000000001', 'T4841 race $k', '+132355842$k');"
  done
  # the merge writes this lead too (referred by the client that goes away)
  echo "update public.leads set referred_by_customer_id = '$(cu 12)' where id = '$(le 11)';"
  # signed by the client, waiting for the company's signature: countersign_estimate runs app.execute_estimate
  for k in 41 42; do
    echo "update public.leads set customer_id = '$(cu $k)', property_id = '$(pr $k)' where id = '$(le $k)';
      select set_config('request.jwt.claim.sub', '$OWNER', false);
      select tst.t37_estimate('$(cu $k)', '$(pr $k)', 'race$k', false) as e \gset
      set session_replication_role = replica; update public.estimates set lead_id = '$(le $k)' where id = :'e'; set session_replication_role = origin;"
  done
  # T798 (#5161): a note with refunds by payments of two invoices — each refund holds its own invoice only
  echo "reset role; reset request.jwt.claim.sub; select tst.co_fix('898', true, 200000);
    insert into public.invoices (id, company_id, customer_id, job_id, kind, status, subtotal_cents, total_cents, sent_at) values
      (tst.co_id('898', 'b1'), tst.co_id('898', '01'), tst.co_id('898', '21'), tst.co_id('898', '31'), 'progress', 'sent', 100000, 100000, now()),
      (tst.co_id('898', 'b2'), tst.co_id('898', '01'), tst.co_id('898', '21'), tst.co_id('898', '31'), 'final', 'sent', 100000, 100000, now());
    insert into public.payments (id, company_id, invoice_id, customer_id, method, amount_cents, status, idempotency_key) values
      (tst.co_id('898', 'd1'), tst.co_id('898', '01'), tst.co_id('898', 'b1'), tst.co_id('898', '21'), 'cash', 100000, 'succeeded', 'k-t898-1'),
      (tst.co_id('898', 'd2'), tst.co_id('898', '01'), tst.co_id('898', 'b2'), tst.co_id('898', '21'), 'cash', 100000, 'succeeded', 'k-t898-2');
    select tst.co_as('898', '11'); set role authenticated;
    select tst.cn_approve('898', 'a1', -30000);
    reset role; reset request.jwt.claim.sub;
    insert into public.refunds (id, company_id, payment_id, amount_cents, status, idempotency_key, credit_note_id)
    select tst.co_id('898', 'e1'), company_id, tst.co_id('898', 'd1'), 6000, 'pending', 'k-t898-3', id from public.credit_notes where job_id = tst.co_id('898', '31');"
  # T799 (#5161 part 4): a note of $500.00 and drafts of $800.00 — one is sent while the note is given back
  for k in 799 899; do
    echo "reset role; reset request.jwt.claim.sub; select tst.co_fix('$k', true, 300000); select tst.co_inv('$k', 'progress', 300000, 300000);
      select tst.co_as('$k', '11'); set role authenticated; select tst.cn_approve('$k', 'a1', -50000);
      insert into public.invoices (id, company_id, customer_id, job_id, kind, status, subtotal_cents, total_cents) values
        (tst.co_id('$k', 'b2'), tst.co_id('$k', '01'), tst.co_id('$k', '21'), tst.co_id('$k', '31'), 'standalone', 'draft', 80000, 80000);
      reset role; reset request.jwt.claim.sub;"
  done
  # …and a visit's money for an unpaid stage and the rest, while the office credits that stage by the note
  echo "select tst.co_fix('999', true, 300000); select tst.co_inv('999', 'progress', 300000, 300000);
    select tst.co_as('999', '11'); set role authenticated; select tst.cn_approve('999', 'a1', -50000); select tst.cn_approve('999', 'a2', 180000);
    reset role; reset request.jwt.claim.sub; set session_replication_role = replica;
    insert into public.invoices (id, company_id, number, customer_id, job_id, kind, status, subtotal_cents, total_cents, sent_at) values
      (tst.co_id('999', 'b2'), tst.co_id('999', '01'), 'T799-STAGE', tst.co_id('999', '21'), tst.co_id('999', '31'), 'progress', 'sent', 100000, 100000, now());
    set session_replication_role = origin;"
  # T800 (#5161): a job's money is one for its notes and its refunds. $3,000.00 paid, a note of $500.00, +$800.00 not billed; an open invoice of another job
  for k in 800 801 808 809; do
    echo "select tst.t800_fix('$k'); reset request.jwt.claim.sub; select tst.t800_inv('$k', 'b3', '32', 'standalone', 50000);"
  done
  # …a small one, another comes later
  echo "select tst.t800_fix('810'); reset request.jwt.claim.sub; select tst.t800_inv('810', 'b3', '32', 'standalone', 20000);"
  # …two notes: with $600.00 left; as they are
  echo "select tst.t800_two('804'); select tst.cn_approve('804', 'a4', 80000); select tst.t800_refund('804', 240000, 'r804'); select tst.t800_two('805'); reset request.jwt.claim.sub;"
  for k in 804 805; do echo "select tst.t800_inv('$k', 'b3', '32', 'standalone', 50000), tst.t800_inv('$k', 'b4', '33', 'standalone', 50000);"; done
  # …a stage paid by another job's note, and a note of its own
  for k in 806 807; do
    echo "select tst.t800_fix('$k'); select tst.t800_inv('$k', 'b5', '32', 'progress', 50000), tst.t800_inv('$k', 'b6', '33', 'progress', 40000);
      select tst.t800_apply('$k', 'b5', 50000); select tst.t800_note('$k', '9', '32', 40000); reset request.jwt.claim.sub;"
  done
  # T5118: leads with an inspection planned at another place — the link moves the visit to the client's
  for k in 91 92 93 94 96 97 98; do
    echo "insert into public.customers (id, company_id, display_name, status) values ('$(cu $k)', '$CO', 'T5118 race $k', 'active');
      insert into public.properties (id, company_id, customer_id, address_line1, address_city, stories) values ('$(pr $k)', '$CO', '$(cu $k)', '$k Race St', 'Pasadena', 1);
      insert into public.leads (id, company_id, source_id, contact_name, phone) values ('$(le $k)', '$CO', '1a000000-0000-0000-0000-000000000001', 'T5118 race $k', '+132355842$k');
      insert into public.visits (id, company_id, lead_id, property_id, kind, starts_at) values ('$(vi $k)', '$CO', '$(le $k)', '$(pr 11)', 'inspection', now() + interval '1 day');
      update public.leads set status = 'inspection_scheduled' where id = '$(le $k)';"
  done
  # …and a lead with its own place, where the visit goes to
  echo "insert into public.leads (id, company_id, source_id, contact_name, phone, customer_id, property_id)
    values ('$(le 95)', '$CO', '1a000000-0000-0000-0000-000000000001', 'T5118 race 95', '+13235584295', '$(cu 94)', '$(pr 94)');"
  # T789: a lead at the client 1xx with a draft and a planned visit; it moves to the client 2xx
  for k in 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17; do
    for c in 1 2; do
      echo "insert into public.customers (id, company_id, display_name, status, created_at) values ('$(mc $c$k)', '$CO', 'T789 race $c$k', 'active', now() - interval '9 days');
        insert into public.contacts (id, company_id, customer_id, name, is_primary, phone) values ('$(mp $c$k)', '$CO', '$(mc $c$k)', 'T789 race $c$k', true, '+1323556$c$k${c}');
        insert into public.properties (id, company_id, customer_id, address_line1, address_city, stories, created_at) values ('$(ma $c$k)', '$CO', '$(mc $c$k)', '$c$k Move St', 'Pasadena', 1, now() - interval '9 days');"
    done
    echo "insert into public.leads (id, company_id, source_id, contact_name, phone) values ('$(ml $k)', '$CO', '1a000000-0000-0000-0000-000000000001', 'T789 race $k', '+13235580$k${k:1}');
      update public.leads set customer_id = '$(mc 1$k)', property_id = '$(ma 1$k)' where id = '$(ml $k)';
      insert into public.estimates (id, company_id, customer_id, property_id, lead_id, title) values ('$(me $k)', '$CO', '$(mc 1$k)', '$(ma 1$k)', '$(ml $k)', 'move$k');
      insert into public.estimate_versions (id, company_id, estimate_id, version_no, deposit_rule, created_by) values ('$(me $k)', '$CO', '$(me $k)', 1, '{\"kind\":\"none\"}', '$OWNER');  -- written last by who saves it below (#5249)
      update public.estimates set current_version_id = id where id = '$(me $k)';
      insert into public.visits (id, company_id, lead_id, property_id, kind, starts_at) values ('$(mv_id $k)', '$CO', '$(ml $k)', '$(ma 1$k)', 'inspection', now() + interval '1 day');"
  done
  # the lead 05 is at the second client of 04: two moves the opposite ways between the same two
  echo "delete from public.visits where id = '$(mv_id 05)'; delete from app.lead_client_links where lead_id = '$(ml 05)'; set session_replication_role = replica;
    update public.leads set customer_id = '$(mc 204)', property_id = '$(ma 204)' where id = '$(ml 05)'; update public.estimates set customer_id = '$(mc 204)', property_id = '$(ma 204)' where id = '$(me 05)'; set session_replication_role = origin;"
  # two open visits of one lead; a job whose visit names the lead too
  echo "insert into public.visits (id, company_id, lead_id, property_id, kind, starts_at) values ('$(vi 99)', '$CO', '$(le 97)', '$(pr 11)', 'inspection', now() + interval '2 days');
    insert into public.jobs (id, company_id, title, customer_id, property_id, status) values ('$(vi 80)', '$CO', 'T5118 race 98', '$(cu 98)', '$(pr 98)', 'draft');
    set session_replication_role = replica; update public.visits set job_id = '$(vi 80)' where id = '$(vi 98)'; update public.jobs set status = 'scheduled' where id = '$(vi 80)'; set session_replication_role = origin;"
  # T802 (#5330): a change order signed on site, no link yet
  echo "reset role; reset request.jwt.claim.sub; select tst.co_fix('897', true, 200000); select tst.co_as('897', '12'); set role authenticated;
    select public.change_order_save(tst.co_id('897', 'a1'), tst.co_id('897', '31'), tst.co_doc(tst.co_line('a', '1', 500)), null, 500);
    select public.change_order_approve(tst.co_id('897', 'a1'), 'on_site', '<svg>s</svg>', true, 500); reset role; reset request.jwt.claim.sub;"
  # T843 (#5594): a webhook a race, each of its own company — the lock of the intake is the company's
  for k in 843 943 844 944 845 945; do
    echo "select tst.co_fix('$k', false, 0);
      insert into public.lead_sources (id, company_id, name, kind) values (tst.co_id('$k', '71'), tst.co_id('$k', '01'), 'T843 Thumbtack', 'marketplace');
      insert into public.intake_endpoints (company_id, kind, token_hash, token_hint, source_id) values (tst.co_id('$k', '01'), 'webhook', app.sha256_hex('T$k'), 'hint', tst.co_id('$k', '71'));"
  done
  # …a message that is held, a lead of a message, a link just changed
  cat <<'SQL'
update public.intake_endpoints set daily_limit = 1 where token_hash = app.sha256_hex('T944');
select public.intake_submit('webhook', app.sha256_hex('T944'), 'e:tt:x944', app.sha256_hex('x944'), null, '{"name":"X","phone":"(747) 555-0199","provider":"thumbtack","provider_ref":"x944"}', '{}');
select public.intake_message(app.sha256_hex('T' || k), jsonb_build_object('negotiationID', 't' || k, 'messageID', 'a', 'from', 'Customer', 'text', 'a', 'customer', '{"displayName":"Race P."}'::jsonb)) from unnest(array['944', '845']) k;
update public.intake_endpoints set prev_token_hash = app.sha256_hex('T945old'), prev_valid_until = now() + interval '30 days', rotated_at = now() where token_hash = app.sha256_hex('T945');
SQL
  # T836 (#5588): a webhook whose link «K1» was changed to «K2», the old one is kept
  cat <<'SQL'
insert into public.intake_endpoints (id, company_id, kind, token_hash, token_hint, source_id, prev_token_hash, prev_valid_until, rotated_at)
values ('e8360000-0000-4000-8000-000000000001', 'ca000000-0000-0000-0000-000000000000', 'webhook', app.sha256_hex('T836K2'), 'hint', '1a000000-0000-0000-0000-000000000001', app.sha256_hex('T836K1'), now() + interval '30 days', now()),
       ('e8360000-0000-4000-8000-000000000002', 'ca000000-0000-0000-0000-000000000000', 'webhook', app.sha256_hex('T836M2'), 'hint', '1a000000-0000-0000-0000-000000000001', app.sha256_hex('T836M1'), now() + interval '30 days', now());
create function tst.t836_hit(p_token text, p_ref text, p_cost int) returns text language sql security definer set search_path = '' as $$
  select public.intake_submit('webhook', app.sha256_hex(p_token), 'e:tt:' || p_ref, app.sha256_hex(p_ref), null,
    jsonb_build_object('name', 'Maria Lopez', 'phone', '(747) 555-8360', 'provider', 'thumbtack', 'provider_ref', p_ref, 'cost_cents', p_cost), '{}') ->> 'status';
$$;
SQL
  # T840 (#5651): a company a race (the intake of one waits for itself), two services, a lead by hand with a price
  cat <<'SQL'
create function tst.t840_hit(p_co text, p_source text, p_phone text, p_cost int) returns text language sql security definer set search_path = '' as $$
  select public.intake_submit('webhook', app.sha256_hex('T840' || p_co || p_source), 'e:1', app.sha256_hex(p_source), null,
    jsonb_build_object('name', 'Maria', 'phone', p_phone, 'provider', 's' || p_source, 'provider_ref', 'r1', 'cost_cents', p_cost), '{}') ->> 'status';
$$;
create function tst.t840_r(p_co text, p_phone text) returns text language sql security definer set search_path = '' as $$
  select string_agg((select string_agg(coalesce(right(r.source_id::text, 2), '-') || ':' || r.cost_cents, ' ' order by r.source_id nulls first) from public.lead_provider_requests r where r.lead_id = l.id)
                    || ' = ' || (select k.cost_cents from public.lead_costs k where k.lead_id = l.id), '; ') from public.leads l where l.company_id = tst.co_id(p_co, '01') and l.phone = p_phone;
$$;
select tst.co_fix(n, false, 0) from unnest(array['840', '940', '740', '640']) n;
insert into public.lead_sources (id, company_id, name, kind) select tst.co_id(n, x), tst.co_id(n, '01'), 'T840 ' || x, 'marketplace' from unnest(array['840', '940', '740', '640']) n, unnest(array['71', '72']) x;
insert into public.intake_endpoints (company_id, kind, token_hash, token_hint, source_id)
select tst.co_id(n, '01'), 'webhook', app.sha256_hex('T840' || n || x), 'hint', tst.co_id(n, x) from unnest(array['840', '940', '740', '640']) n, unnest(array['71', '72']) x;
insert into public.leads (id, company_id, source_id, contact_name, phone) select tst.co_id(n, 'b1'), tst.co_id(n, '01'), tst.co_id(n, '71'), 'T840', '(747) 555-8401' from unnest(array['940', '740', '640']) n;
insert into public.lead_costs (lead_id, company_id, cost_cents) select tst.co_id(n, 'b1'), tst.co_id(n, '01'), 2500 from unnest(array['940', '740', '640']) n;
SQL
  # T811 (#5384): an estimate sent to the client; the company card «A», its license «A», the client «A»
  echo "select tst.co_fix('896', true, 200000); update public.companies set name = 'A', license_number = 'A' where id = tst.co_id('896', '01'); update public.customers set display_name = 'A' where id = tst.co_id('896', '21');
    insert into public.company_licenses (id, company_id, kind, number, on_documents) values (tst.co_id('896', '24'), tst.co_id('896', '01'), 'cslb', 'A', true);
    update public.estimates set current_version_id = tst.co_id('896', '52') where id = tst.co_id('896', '51');
    insert into public.estimate_line_items (company_id, option_id, line_group, name, quantity, unit_price_cents) values (tst.co_id('896', '01'), tst.co_id('896', '53'), 'labor', 'Work', 1, 40000);
    select tst.co_as('896', '11'); set role authenticated; select public.send_estimate(tst.co_id('896', '51'), repeat('9', 44) || '0896');
    select public.change_order_save(tst.co_id('896', 'a1'), tst.co_id('896', '31'), tst.co_doc(tst.co_line('a', '1', 100)), null, 100); reset role; reset request.jwt.claim.sub;"
} | "${P[@]}" >/dev/null

as() { echo "select set_config('request.jwt.claim.sub', '$1', false);"; }
# race <name> <first> <second> <first's outcome> <second's outcome> <what must be true after> [who the second is]
race() {
  local n="$1" a b s want got
  { printf '%s\n' "set application_name = 'race1 $n';" "$(as $OWNER)" 'begin;' "$2" 'commit;' | "${P[@]}" -v VERBOSITY=verbose >/dev/null 2>"$OUT/$n.1" || true; } & a=$!
  { printf '%s\n' "set application_name = 'race2 $n';" "$(as "${7:-$OWNER}")" "select tst.after_hold('$n');" "$3" | "${P[@]}" -v VERBOSITY=verbose >/dev/null 2>"$OUT/$n.2" || true; } & b=$!
  wait "$a" "$b"
  for s in 1 2; do
    want="$4"; [[ $s == 2 ]] && want="$5"
    got="$(grep -m1 -E 'ERROR:|FATAL:|error:' "$OUT/$n.$s" || echo ok)"
    if [[ "$want" == ok && "$got" != ok ]] || [[ "$want" != ok && "$got" != *"$want"* ]]; then
      echo "FAILED: T4841 race «$n», session $s: got «$got», want «$want»" >&2; return 1
    fi
  done
  [[ "$("${P[@]}" -At -c "select $6")" == t ]] || { echo "FAILED: T4841 race «$n»: the rows are not as they should be after" >&2; return 1; }
  echo "T4841 race «$n» ok"
}
link() { echo "select public.link_lead_to_client('$(le "$1")', '$(cu "$2")', '$(pr "$2")', null, true);"; }
sign() { echo "select public.countersign_estimate(id, 'M1 1 L7 7') from public.estimates where title = 'race$1';"; }
hold() { echo "select tst.hold('$1');"; }
hold_through() { echo "select tst.hold_through('$1');"; }
at_write() { echo "set local tst.hold_at = '$1';"; }
signed() { echo "(select l.status = 'won' and c.status = 'active' from public.leads l join public.customers c on c.id = l.customer_id where l.id = '$(le "$1")')"; }

pids=()
# the merge holds both clients, then writes the lead: the link waits for it, and the card is merged
race merge-first "select 1 from public.customers where id in ('$(cu 11)', '$(cu 12)') order by id for update; $(hold merge-first) select public.merge_customers('$(cu 11)', '$(cu 12)');" \
  "$(link 11 12)" ok customer_merged "(select customer_id is null and referred_by_customer_id = '$(cu 11)' from public.leads where id = '$(le 11)')" & pids+=($!)
# …the other way round: the merge waits and takes the linked lead along
race merge-second "$(link 71 71) $(hold merge-second)" "select public.merge_customers('$(cu 72)', '$(cu 71)');" ok ok \
  "(select customer_id = '$(cu 72)' from public.leads where id = '$(le 71)')" & pids+=($!)
# two leads of one client: both write into it
race two-leads "$(at_write two-leads) $(link 21 21)" "$(link 22 21)" ok ok \
  "(select count(*) = 2 from public.leads where customer_id = '$(cu 21)')" & pids+=($!)
# an older app writes the lead itself: the lead, then (t87) its client
race direct-write "$(at_write direct-write) update public.leads set customer_id = '$(cu 31)', property_id = '$(pr 31)' where id = '$(le 31)';" "$(link 31 31)" ok ok \
  "(select customer_id = '$(cu 31)' from public.leads where id = '$(le 31)')" & pids+=($!)
# the signing (the lead, then prospect → active) and the link sent again
race sign-first "$(at_write sign-first) $(sign 41)" "$(link 41 41)" ok ok "$(signed 41)" & pids+=($!)
# the client goes to the Trash meanwhile
race trash-first "update public.customers set deleted_at = now() where id = '$(cu 51)'; $(hold trash-first)" "$(link 51 51)" ok 'client not found' \
  "(select customer_id is null from public.leads where id = '$(le 51)')" & pids+=($!)
# the member is switched off while his call waits: refused, nothing written
race switched-off "select 1 from public.leads where id = '$(le 61)' for update; set local session_replication_role = replica; update public.memberships set status = 'disabled' where user_id = '$SALES'; set local session_replication_role = origin; $(hold switched-off)" \
  "$(link 61 61)" ok 'lead not found or not allowed' "(select customer_id is null from public.leads where id = '$(le 61)')" "$SALES" & pids+=($!)
# another company's owner waits for nothing: refused at once while both rows are held (a wait would be «lock timeout»)
race stranger "select 1 from public.customers where id = '$(cu 81)' for update; select 1 from public.leads where id = '$(le 81)' for update;
    select pg_advisory_xact_lock_shared(4841, hashtext('stranger')); select pg_sleep(3);" \
  "set lock_timeout = '1s'; $(link 81 81)" ok 'lead not found or not allowed' "(select customer_id is null from public.leads where id = '$(le 81)')" "$STRANGER" & pids+=($!)
# T5118: the lead is being written (linked; by an older app directly), then its visit — while the office cancels that visit or the client is
# not there: one order of locks, the second waits, both go through
cancelled() { echo "(select v.status = '$2' and v.property_id = '$(pr "$1")' and l.customer_id = '$(cu "$1")' and l.status = 'contacted' from public.visits v join public.leads l on l.id = v.lead_id where v.id = '$(vi "$1")')"; }
race cancel-second "$(at_write cancel-second) $(link 91 91)" "select public.cancel_visit('$(vi 91)', 'client_cancelled');" ok ok "$(cancelled 91 cancelled)" & pids+=($!)
race no-show-second "$(at_write no-show-second) update public.leads set customer_id = '$(cu 92)', property_id = '$(pr 92)' where id = '$(le 92)';" \
  "select public.visit_no_show('$(vi 92)');" ok ok "$(cancelled 92 no_show)" & pids+=($!)
# …the other way round: the cancel holds, the link waits
race cancel-first "$(at_write cancel-first) select public.cancel_visit('$(vi 93)', 'client_cancelled');" "$(link 93 93)" ok ok "$(cancelled 93 cancelled)" & pids+=($!)
# the visit goes to another lead while the cancel waits for its lead: «again», nothing written
race visit-moved "select 1 from public.leads where id = '$(le 94)' for update; update public.visits set lead_id = '$(le 95)', property_id = '$(pr 94)' where id = '$(vi 94)'; $(hold visit-moved)" \
  "select public.cancel_visit('$(vi 94)', 'client_cancelled');" ok 40001 "(select status = 'scheduled' and lead_id = '$(le 95)' from public.visits where id = '$(vi 94)')" & pids+=($!)
race no-show-moved "select 1 from public.leads where id = '$(le 96)' for update; update public.visits set lead_id = '$(le 95)', property_id = '$(pr 94)' where id = '$(vi 96)'; $(hold no-show-moved)" \
  "select public.visit_no_show('$(vi 96)');" ok 40001 "(select status = 'scheduled' and lead_id = '$(le 95)' from public.visits where id = '$(vi 96)')" & pids+=($!)
# the two last visits of one lead: the second sees the first cancelled and takes the lead back
race last-two "select public.cancel_visit('$(vi 97)', 'client_cancelled'); $(hold last-two)" "select public.cancel_visit('$(vi 99)', 'client_cancelled');" ok ok \
  "(select status = 'contacted' from public.leads where id = '$(le 97)')" & pids+=($!)
# the whole job is cancelled while the same visit of it is: the visit's cancel holds the lead, the job's must not hold the visit meanwhile
race job-and-visit "select 1 from public.leads where id = '$(le 98)' for update; $(hold job-and-visit) select public.cancel_visit('$(vi 98)', 'client_cancelled');" "select public.cancel_job('$(vi 80)', 'T5118');" ok ok \
  "(select j.status = 'cancelled' and v.status = 'cancelled' and l.status = 'contacted' from public.jobs j join public.visits v on v.job_id = j.id join public.leads l on l.id = v.lead_id where j.id = '$(vi 80)')" & pids+=($!)
# T789: the move of a lead against what else writes its rows. «again» (40001) — the phone sends the move once more by itself
move() { echo "select public.move_lead_client('$(ml "$1")', '$(mc "$2")', '$(mc "$3")', '$(ma "$3")');"; }
at() { echo "(select l.customer_id = '$(mc "$2")' and e.customer_id = l.customer_id and e.property_id = l.property_id and (v.id is null or v.property_id = l.property_id) from public.leads l join public.estimates e on e.lead_id = l.id left join public.visits v on v.lead_id = l.id where l.id = '$(ml "$1")')"; }
# #5639 (T839): the history never makes a save wait. The first holds the history of the client (he has an open row, his phone is being changed) and
# writes the client himself next; the second renames the client meanwhile and is done before the first goes on.
# (Two people in one client in the same instant: the first's row may name the second's change too — it reads the client as he is at its end)
"${P[@]}" >/dev/null <<SQL
insert into public.customers (id, company_id, display_name) values ('c8390000-0000-4000-8000-000000000001', '$CO', 'T839 race');
set session_replication_role = replica; update public.customers set created_at = now() - interval '1 day' where id = 'c8390000-0000-4000-8000-000000000001'; set session_replication_role = origin;
insert into public.contacts (id, company_id, customer_id, name, phone, is_primary) values ('c8390000-0000-4000-8000-000000000002', '$CO', 'c8390000-0000-4000-8000-000000000001', 'T839 race', '1', true);
SQL
race history-no-wait "update public.contacts set phone = '2' where id = 'c8390000-0000-4000-8000-000000000002'; select tst.hold_through('history-no-wait'); update public.customers set company_name = 'T839 first' where id = 'c8390000-0000-4000-8000-000000000001';" \
  "update public.customers set display_name = 'T839 second' where id = 'c8390000-0000-4000-8000-000000000001';" ok ok \
  "(select display_name = 'T839 second' and company_name = 'T839 first' from public.customers where id = 'c8390000-0000-4000-8000-000000000001') and (select count(*) filter (where changes ? 'display_name') >= 1 and count(*) filter (where changes ? 'phones') >= 1 and not bool_or(pending) from public.history_entries where entity_id = 'c8390000-0000-4000-8000-000000000001')" & pids+=($!)
# the estimate is being sent: the move does not wait, nothing is written
race move-send-first "select public.send_estimate('$(me 01)'); select tst.hold_through('move-send-first');" "$(move 01 101 201)" ok 40001 "$(at 01 101)" & pids+=($!)
# …the other way round: it goes to the new client
race move-send-second "$(at_write move-send-second) $(move 02 102 202)" "select public.send_estimate('$(me 02)');" ok ok "$(at 02 202) and (select status = 'sent' from public.estimates where id = '$(me 02)')" & pids+=($!)
race move-cancel-first "$(at_write move-cancel-first) update public.leads set status = 'inspection_scheduled' where id = '$(ml 03)'; select public.cancel_visit('$(mv_id 03)', 'client_cancelled');" "$(move 03 103 203)" ok ok \
  "$(at 03 203) and (select status = 'cancelled' from public.visits where id = '$(mv_id 03)')" & pids+=($!)
race move-opposite "$(at_write move-opposite) $(move 04 104 204)" "$(move 05 204 104)" ok ok "$(at 04 204) and $(at 05 104)" & pids+=($!)
race move-cancel-second "$(at_write move-cancel-second) $(move 06 106 206)" "select public.cancel_visit('$(mv_id 06)', 'client_cancelled');" ok ok \
  "$(at 06 206) and (select status = 'cancelled' from public.visits where id = '$(mv_id 06)')" & pids+=($!)
# the first client is merged while the move waits: again (then it finds the kept card)
race move-merge-first "select 1 from public.customers where id in ('$(mc 107)', '$(mc 112)') order by id for update; $(hold move-merge-first) select public.merge_customers('$(mc 112)', '$(mc 107)');" "$(move 07 107 207)" ok 40001 "$(at 07 112)" & pids+=($!)
# the client's people are saved from a card opened before: the save waits and is told, the lead's person is not wiped
race move-people "$(at_write move-people) $(move 08 108 208)" \
  "select public.save_customer_people('$(mc 208)', '[{\"id\":\"$(mp 208)\",\"name\":\"T789 saved\",\"role\":\"main\",\"phones\":[{\"number\":\"+13235562082\",\"primary\":true}],\"emails\":[]}]'::jsonb, app.people_now('$(mc 208)', null));" ok 'the people were changed on another phone' \
  "$(at 08 208) and (select count(*) = 2 from public.contacts where customer_id = '$(mc 208)' and deleted_at is null)" & pids+=($!)
# «do not service» holds the client and takes his estimates
race move-no-service "$(at_write move-no-service) $(move 09 109 209)" "update public.customers set status = 'do_not_service', do_not_service_reason = 'T789' where id = '$(mc 109)';" ok ok "$(at 09 209)" & pids+=($!)
# a draft for the first client made at that very moment: refused, never a deal of two clients
race move-new-draft "$(at_write move-new-draft) $(move 10 110 210)" "set role authenticated; insert into public.estimates (id, company_id, customer_id, property_id, lead_id, title) values ('$(me 99)', '$CO', '$(mc 110)', '$(ma 110)', '$(ml 10)', 'late');" ok 'the lead went to another client' "$(at 10 210)" & pids+=($!)
# two phones move one lead to different clients: the second is told
race move-twice "$(at_write move-twice) $(move 11 111 211)" "$(move 11 111 206)" ok 'the lead has another client now' "$(at 11 211)" & pids+=($!)
# T790 (#5243): the send names the client. The draft is being given to another one: the send waits and is told; the lead is being moved: the same
sendto() { echo "select public.send_estimate_to('$(me "$1")', '$(mc "$2")', gen_random_uuid());"; }
race send-client-changed "update public.estimates set customer_id = '$(mc 213)', property_id = '$(ma 213)' where id = '$(me 13)'; $(hold send-client-changed)" "$(sendto 13 113)" ok 'the estimate has another client now' \
  "(select status = 'draft' and customer_id = '$(mc 213)' from public.estimates where id = '$(me 13)')" & pids+=($!)
race send-lead-moved "$(at_write send-lead-moved) $(move 14 114 214)" "$(sendto 14 114)" ok 'the estimate has another client now' "$(at 14 214) and (select status = 'draft' from public.estimates where id = '$(me 14)')" & pids+=($!)
# T791 (#5245): a save that changes the client names both. The lead is being moved: the save waits and is told, neither the client nor the lines go;
# the other way round — the move does not wait, nothing of it is written
saveto() { echo "select public.save_estimate_for_client('$(me "$1")', gen_random_uuid(), '$(mc "$2")', '$(mc "$3")', '$(ma "$3")', gen_random_uuid(), 'T791 raced', '{\"calc_inputs\":{},\"engine_version\":\"t\",\"tax_enabled\":false,\"tax_mode\":\"added_on_top\"}', '[]', '[]', '[]');"; }
race save-lead-moved "$(at_write save-lead-moved) $(move 15 115 215)" "$(saveto 15 115 201)" ok 'the estimate has another client now' "$(at 15 215) and (select title <> 'T791 raced' from public.estimates where id = '$(me 15)')" & pids+=($!)
# …and against a merge of the chosen client: it holds the clients, the save waits for them BEFORE the estimate (no deadlock) and goes to the kept card
race save-merge "select 1 from public.customers where id in ('$(mc 217)', '$(mc 117)') order by id for update; $(hold save-merge) select public.merge_customers('$(mc 117)', '$(mc 217)');" "$(saveto 17 117 217)" ok ok \
  "(select e.customer_id = '$(mc 117)' and e.title = 'T791 raced' from public.estimates e where e.id = '$(me 17)')" & pids+=($!)
race save-first "$(saveto 16 116 201) select tst.hold_through('save-first');" "$(move 16 116 216)" ok 40001 "(select e.customer_id = '$(mc 201)' and e.title = 'T791 raced' and l.customer_id = '$(mc 116)' from public.estimates e join public.leads l on l.id = e.lead_id where e.id = '$(me 16)')" & pids+=($!)
# T798 (#5161): $30.00 handed over by one invoice's payment while a $60.00 refund by the other's fails: the note counts both
race note-two-refunds "select tst.co_as('898', '11'); set role authenticated; select public.credit_note_refund((tst.cn_of('898')).id, tst.co_id('898', 'd2'), 3000, 'x', 'key-t898-0004'); reset role; $(hold note-two-refunds)" \
  "update public.refunds set status = 'failed' where id = tst.co_id('898', 'e1');" ok ok "(select refunded_cents = 3000 and status = 'open' and pay_back from public.credit_notes where job_id = tst.co_id('898', '31'))" & pids+=($!)
# T799 (#5161 part 4): $300.00 given back in cash while the next invoice is sent: it takes the $200.00 left; the invoice first — it takes all, the
# refund is refused. Never both
give() { echo "select tst.co_as('$1', '11'); set role authenticated; select public.credit_note_refund((tst.cn_of('$1')).id, tst.cn_pay((select id from public.invoices where job_id = tst.co_id('$1', '31') and kind = 'progress')), 30000, 'x', 'key-t799-r$1'); reset role;"; }
send() { echo "select tst.co_as('$1', '11'); set role authenticated; update public.invoices set status = 'sent' where id = tst.co_id('$1', 'b2'); reset role;"; }
race refund-then-invoice "$(give 799) $(hold refund-then-invoice)" "$(send 799)" ok ok \
  "(select (refunded_cents, applied_cents, status) = (30000::bigint, 20000::bigint, 'closed') from public.credit_notes where job_id = tst.co_id('799', '31')) and (select credited_cents = 20000 from public.invoices where id = tst.co_id('799', 'b2'))" & pids+=($!)
# …the office's credit holds the stage and goes for the note: the visit waits for the stage before it takes the note itself (else a deadlock)
race credit-then-visit "select 1 from public.invoices where id = tst.co_id('999', 'b2') for update; $(hold credit-then-visit) select tst.co_as('999', '11'); set role authenticated; select public.credit_note_apply((tst.cn_of('999')).id, tst.co_id('999', 'b2'), 1000); reset role;" \
  "select tst.co_as('999', '13'); select public.record_visit_payment(tst.co_id('999', '41'), tst.co_id('999', 'b1'), tst.co_id('999', 'e1'), 'cash', null, 60000, null, jsonb_build_array(jsonb_build_object('payment_id', tst.co_id('999', 'e2'), 'amount_cents', 30000), jsonb_build_object('payment_id', tst.co_id('999', 'e1'), 'invoice_id', tst.co_id('999', 'b2'), 'amount_cents', 30000)));" ok ok \
  "(select applied_cents = 50000 from public.credit_notes where job_id = tst.co_id('999', '31')) and (select (paid_cents, credited_cents) = (31000::bigint, 1000::bigint) from public.invoices where id = tst.co_id('999', 'b2'))" & pids+=($!)
race invoice-then-refund "$(send 899) $(hold invoice-then-refund)" "$(give 899)" ok credit_note \
  "(select (refunded_cents, applied_cents, status) = (0::bigint, 50000::bigint, 'closed') from public.credit_notes where job_id = tst.co_id('899', '31')) and (select credited_cents = 50000 from public.invoices where id = tst.co_id('899', 'b2'))" & pids+=($!)
# T802 (#5330): two phones ask for the signed copy's first link at one moment: one link, the second waits and gets the same
copylink() { echo "select tst.co_as('897', '$1'); set role authenticated; select public.signed_change_order_link(tst.co_id('897', 'a1'), tst.co_id('897', '21')); reset role;"; }
race copy-link-twice "$(copylink 11) $(hold copy-link-twice)" "$(copylink 12)" ok ok "(select count(*) = 1 from app.change_order_tokens where change_order_id = tst.co_id('897', 'a1'))" & pids+=($!)
# T800 (#5161): the refund first — the credit sees no money; the credit first — the refund is no more than what is left
own() { echo "select tst.co_as('$1', '11'); set role authenticated; $2 reset role;"; }
back() { own "$1" "select public.refund_record(tst.t800_pay('$1'), 300000, 'other', 'x', 'key-t800-r$1');"; }
credit() { own "$1" "select public.credit_note_apply($2, tst.co_id('$1', '$3'), $4);"; }
void() { own "$1" "update public.invoices set status = 'void', void_reason = 'x' where id = tst.co_id('$1', '$2');"; }
race refund-then-credit "$(back 800) $(hold refund-then-credit)" "$(credit 800 "(tst.cn_of('800')).id" b3 50000)" ok credit_note_above_job_money \
  "tst.t800m('800') = 0 and tst.t799n('800') = '(0,50000,open)'" & pids+=($!)
race credit-then-refund "$(credit 801 "(tst.cn_of('801')).id" b3 50000) $(hold credit-then-refund)" "$(back 801)" ok refund_credited_elsewhere \
  "tst.t800m('801') = 250000 and tst.t799n('801') = '(50000,0,closed)'" & pids+=($!)
# two notes of one job into two invoices: together no more than its money
race two-notes "$(credit 804 "(tst.cn_of('804')).id" b3 50000) $(hold two-notes)" "$(credit 804 "tst.t800_second('804')" b4 50000)" ok credit_note_above_job_money \
  "tst.t800m('804') = 10000" & pids+=($!)
# one note is credited while the other is given back: one order of locks, both go through
race credit-and-give-back "$(credit 805 "(tst.cn_of('805')).id" b3 50000) $(hold credit-and-give-back)" \
  "$(own 805 "select public.credit_note_refund(tst.t800_second('805'), tst.t800_pay('805'), 50000, 'x', 'key-t800-r805');")" ok ok \
  "tst.t800m('805') = 200000 and (select bool_and(status = 'closed') from public.credit_notes where job_id = tst.co_id('805', '31'))" & pids+=($!)
# the invoice that brought the credit is voided while the job's own note goes on, and the other way round
race void-then-credit "$(void 806 b5) $(hold void-then-credit)" "$(credit 806 "tst.co_id('806', 'c9')" b6 40000)" ok credit_note_above_job_money \
  "tst.t800m('806', '32') = 0 and tst.t800m('806') = 300000" & pids+=($!)
race credit-then-void "$(credit 807 "tst.co_id('807', 'c9')" b6 40000) $(hold credit-then-void)" "$(void 807 b5)" ok 'already credited elsewhere' \
  "tst.t800m('807', '32') = 10000" & pids+=($!)
# a payment is voided while the job's note is credited to another job, and the other way round: the job's money never goes below nothing
unpay() { own "$1" "update public.payments set status = 'voided', void_reason = 'x' where id = tst.t800_pay('$1');"; }
race pay-void-then-credit "$(unpay 808) $(hold pay-void-then-credit)" "$(credit 808 "(tst.cn_of('808')).id" b3 50000)" ok credit_note_above_job_money \
  "tst.t800m('808') = 0 and tst.t799n('808') = '(0,50000,open)'" & pids+=($!)
race credit-then-pay-void "$(credit 809 "(tst.cn_of('809')).id" b3 50000) $(hold credit-then-pay-void)" "$(unpay 809)" ok payment_credited_elsewhere \
  "tst.t800m('809') = 250000 and tst.t799n('809') = '(50000,0,closed)'" & pids+=($!)
# «to the next invoice» waits for the note while another invoice comes: only the invoices it has locked are credited
race auto-and-new-invoice "select 1 from public.credit_notes where job_id = tst.co_id('810', '31') for update; select tst.t800_inv('810', 'b4', '33', 'standalone', 20000); $(hold auto-and-new-invoice)" \
  "$(own 810 "select public.credit_note_auto((tst.cn_of('810')).id, true);")" ok ok \
  "tst.t799i(tst.co_id('810', 'b3')) = '(20000,20000,20000,0,paid,sent)' and tst.t799i(tst.co_id('810', 'b4')) = '(20000,0,0,20000,unpaid,sent)' and tst.t799n('810') = '(20000,30000,open)'" & pids+=($!)
# T811 С6: the client signs while the office saves the company's card, its license and the client's name: it waits for nothing and sees nothing of what
# is not saved yet; «never half» is the loop after the races
card() { echo "update public.companies set name = '$1', license_number = '$1' where id = tst.co_id('896', '01'); update public.company_licenses set number = '$1' where id = tst.co_id('896', '24'); update public.customers set display_name = '$1' where id = tst.co_id('896', '21');"; }
race sign-while-card-saved "$(card B) select tst.hold_through('sign-while-card-saved');" \
  "set request.jwt.claim.sub = ''; set role anon; select public.portal_accept(repeat('9', 44) || '0896', tst.co_id('896', '53'), '{}', 'x', 'M1 1 L2 2', true);" ok ok \
  "(select concat_ws('', c #>> '{company,name}', c #>> '{company,license}', c #>> '{company,licenses,0,number}', c ->> 'customer_name') = 'AAAA' from (select signed_copy c from public.estimate_approvals where estimate_id = tst.co_id('896', '51') and signature_svg is not null) x)" & pids+=($!)
# T836: two requests of one person at one moment, by the old link and by the new one: one lead, both prices; the old link ends with the new one's first
race hook-two-requests "select tst.t836_hit('T836K1', 't836-a', 4550); $(hold hook-two-requests)" "select tst.t836_hit('T836K2', 't836-b', 3000);" ok ok \
  "(select count(distinct r.lead_id) = 1 and count(*) = 2 and min(k.cost_cents) = 7550 from public.lead_provider_requests r join public.lead_costs k on k.lead_id = r.lead_id where r.provider_ref in ('t836-a', 't836-b')) and app.intake_hook_endpoint(app.sha256_hex('T836K1')) is null" & pids+=($!)
# …and the link is changed while the first request by the new one is being taken: the link just used is the one kept
race hook-rotate "select public.intake_signal(app.sha256_hex('T836M2'), 'message'); $(hold hook-rotate)" \
  "select set_config('request.jwt.claim.sub', '$OWNER', true); set local role authenticated; select public.intake_endpoint_rotate('e8360000-0000-4000-8000-000000000002', false);" ok ok \
  "app.intake_hook_endpoint(app.sha256_hex('T836M2')) is not null and app.intake_hook_endpoint(app.sha256_hex('T836M1')) is null" & pids+=($!)
# T843 (#5594): a message and its request at one moment, whichever is first, and two messages: one lead, both messages in it
msg() { echo "select public.intake_message(app.sha256_hex('T$1'), jsonb_build_object('negotiationID', 't$1', 'messageID', '$2', 'from', 'Customer', 'text', '$2', 'sentAt', now(), 'customer', '{\"displayName\":\"Race P.\"}'::jsonb));"; }
req() { echo "select public.intake_submit('webhook', app.sha256_hex('T$1'), 'e:tt:t$1', app.sha256_hex('$1'), null, '{\"name\":\"Race Person\",\"phone\":\"(747) 555-0$1\",\"provider\":\"thumbtack\",\"provider_ref\":\"t$1\",\"cost_cents\":\"4550\"}', '{}');"; }
one() { echo "(select count(*) = 1 and bool_and(l.status = 'new' and coalesce(l.phone, '-') = '$2') from public.leads l where l.provider_ref = 't$1') and (select count(*) = $3 and count(distinct m.lead_id) = 1 and count(m.lead_id) = $3 from public.lead_messages m where m.provider_ref = 't$1')"; }
race message-then-request "$(msg 843 a) $(hold message-then-request)" "$(req 843)" ok ok "$(one 843 '(747) 555-0843' 1)" & pids+=($!)
race request-then-message "$(req 943) $(hold request-then-message)" "$(msg 943 a)" ok ok "$(one 943 '(747) 555-0943' 1)" & pids+=($!)
# …«Reject» of a held message while its request comes: the company's lock first, then the line — the message is the lead's
lock() { echo "select pg_advisory_xact_lock(hashtextextended('intake:' || tst.co_id('$1', '01'), 0));"; }
race reject-while-request "$(lock 944) $(hold reject-while-request) update public.intake_endpoints set daily_limit = 50 where token_hash = app.sha256_hex('T944'); $(req 944)" \
  "select public.intake_event_decide(id, false) from public.intake_events where event_key = 'm:t944';" ok ok "$(one 944 '(747) 555-0944' 1)" "$("${P[@]}" -At -c "select tst.co_id('944', '11')")" & pids+=($!)
# …a visit is added to the lead and moves it while the request fills it: nobody waits in a circle, nothing of the request is lost
race visit-while-request "insert into public.visits (company_id, lead_id, property_id, kind, starts_at) select l.company_id, l.id, tst.co_id('845', '22'), 'inspection', now() + interval '1 day' from public.leads l where l.provider_ref = 't845'; $(hold_through visit-while-request) update public.leads set service_requested = service_requested where provider_ref = 't845';" \
  "$(req 845)" ok ok "$(one 845 '(747) 555-0845' 1) and (select contact_name = 'Race Person' from public.leads where provider_ref = 't845')" & pids+=($!)
# …a request and a message, the first by a new link: both end the old one
race first-by-new-link "$(lock 945) $(hold first-by-new-link) $(req 945)" "$(msg 945 a)" ok ok "$(one 945 '(747) 555-0945' 1)" & pids+=($!)
race two-messages "$(msg 844 a) $(hold two-messages)" "$(msg 844 b)" ok ok "$(one 844 - 2)" & pids+=($!)
# T840: one person from two services at one moment: one lead, each price on its own channel
race two-services "select tst.t840_hit('840', '71', '(747) 555-8401', 3000); $(hold two-services)" "select tst.t840_hit('840', '72', '747.555.8401', 3500);" ok ok \
  "tst.t840_r('840', '(747) 555-8401') = '71:3000 72:3500 = 6500' and tst.t840_r('840', '747.555.8401') is null" & pids+=($!)
# …a phone writes the lead's price while a service's second request comes: whoever is second counts what the first wrote
typed() { own "$1" "insert into public.lead_costs (lead_id, company_id, cost_cents) values (tst.co_id('$1', 'b1'), tst.co_id('$1', '01'), $2) on conflict (lead_id) do update set lead_id = excluded.lead_id, company_id = excluded.company_id, cost_cents = excluded.cost_cents;"; }
race price-then-request "$(typed 940 4000) $(hold price-then-request)" "select tst.t840_hit('940', '72', '(747) 555-8401', 3000);" ok ok "tst.t840_r('940', '(747) 555-8401') = '71:4000 72:3000 = 7000'" & pids+=($!)
race request-then-price "select tst.t840_hit('740', '72', '(747) 555-8401', 3000); $(hold request-then-price)" "$(typed 740 6000)" ok ok "tst.t840_r('740', '(747) 555-8401') = '71:2500 72:3500 = 6000'" & pids+=($!)
# …and the office puts the source right
race source-then-request "$(own 640 "update public.leads set source_id = null where id = tst.co_id('640', 'b1');") $(hold source-then-request)" "select tst.t840_hit('640', '71', '(747) 555-8401', 3000);" ok ok \
  "tst.t840_r('640', '(747) 555-8401') = '-:2500 71:3000 = 5500'" & pids+=($!)
bad=0; for p in "${pids[@]}"; do wait "$p" || bad=1; done
[[ $bad == 0 ]] || exit 1
# after the others: the same person's first two signatures at one moment would meet each other (member_signatures), not the link
race sign-second "$(link 42 42) $(hold sign-second)" "$(sign 42)" ok ok "$(signed 42)"
# …and with no pause at all: the three cards change together again and again while an estimate and a change order are signed
# (read by two statements, half of the copies were of two moments)
"${P[@]}" >/dev/null <<'SQL'
-- the race above left «B» on three of the cards: all four alike first — on a busy machine a signature comes before the first card is saved
update public.companies set name = 'A' where id = tst.co_id('896', '01');
update public.company_licenses set number = 'A' where id = tst.co_id('896', '24');
update public.customers set display_name = 'A' where id = tst.co_id('896', '21');
update public.jobs set title = 'A' where id = tst.co_id('896', '31');
create procedure tst.t811_cards() language plpgsql as $$
declare i int := 0; n text; t0 timestamptz := clock_timestamp();
begin
  while clock_timestamp() - t0 < interval '2.5 s' loop
    i := i + 1; n := case when i % 2 = 0 then 'A' else 'B' end;
    update public.companies set name = n where id = tst.co_id('896', '01');
    update public.company_licenses set number = n where id = tst.co_id('896', '24');
    update public.customers set display_name = n where id = tst.co_id('896', '21');
    update public.jobs set title = n where id = tst.co_id('896', '31');
    commit;
  end loop;
end $$;
create procedure tst.t811_signs() language plpgsql as $$
declare t0 timestamptz := clock_timestamp();
begin
  while clock_timestamp() - t0 < interval '2 s' loop
    insert into public.estimate_approvals (company_id, estimate_id, version_id, option_id, decision, signer_name, signature_svg, esign_consent, channel)
    values (tst.co_id('896', '01'), tst.co_id('896', '51'), tst.co_id('896', '52'), tst.co_id('896', '53'), 'approved', 't811', 'M1', true, 'portal');
    insert into public.change_order_approvals (company_id, change_order_id, decision, signer_name, signature_svg, esign_consent, channel, amount_cents)
    values (tst.co_id('896', '01'), tst.co_id('896', 'a1'), 'approved', 't811', 'M1', true, 'portal', 100);
    commit;
  end loop;
end $$;
SQL
"${P[@]}" -c "call tst.t811_cards()" & cards=$!
"${P[@]}" -c "call tst.t811_signs()"; wait "$cards"
got="$("${P[@]}" -At -c "select count(*) filter (where c ->> 'customer_name' = 'A') > 5 and count(*) filter (where c ->> 'customer_name' = 'B') > 5
    and bool_and(c #>> '{company,name}' = c ->> 'customer_name' and c #>> '{company,licenses,0,number}' = c ->> 'customer_name')
  from (select signed_copy c from public.estimate_approvals where estimate_id = tst.co_id('896', '51') and signer_name = 't811'
        union all select signed_copy || jsonb_build_object('customer_name', signed_copy -> 'job_title') from public.change_order_approvals where change_order_id = tst.co_id('896', 'a1') and signer_name = 't811') x")"
[[ "$got" == t ]] || { echo "FAILED: T811 С6 a signed copy of two moments of the cards (or the cards did not change)" >&2; exit 1; }
echo "T4841, T5118, T789, T790, T791, T798, T799, T800, T802, T811, T836, T843 the races of a lead, its client, its visits, of a credit note, of a signed copy and its link: no deadlock ok"
echo "T4841, T5118, T789, T790, T791, T798, T799, T800, T802, T811, T836, T840 the races of a lead, its client, its visits, its price, of a credit note, of a signed copy and its link: no deadlock ok"
