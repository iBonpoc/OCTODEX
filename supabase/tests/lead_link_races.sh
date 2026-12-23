#!/usr/bin/env bash
# #4841 (20261225100000): public.link_lead_to_client against what else writes the same lead and client at the same moment — two real
# sessions, called by run.sh on its database after core_rls.sql (PSQL_CMD — its psql). The first session stops for a second where it
# holds its locks (a test trigger, only when tst.pause is set), the second comes meanwhile. A deadlock (40P01) in either is a failure.
set -euo pipefail
: "${PSQL_CMD:?called by run.sh}"
read -r -a P <<<"$PSQL_CMD"
OUT="$(mktemp -d "${TMPDIR:-/tmp}/lead-races.XXXXXX")"; trap 'rm -rf "$OUT"' EXIT
CO=ca000000-0000-0000-0000-000000000000
cu() { echo "c4842000-0000-4000-8000-0000000000$1"; }; pr() { echo "d4842000-0000-4000-8000-0000000000$1"; }; le() { echo "1e484200-0000-4000-8000-0000000000$1"; }

{
  echo "create or replace function tst.pause_write() returns trigger language plpgsql as \$\$ begin
    perform pg_sleep(coalesce(nullif(current_setting('tst.pause', true), ''), '0')::float); return new; end \$\$;
    create trigger t00_tst_pause before update on public.leads for each row execute function tst.pause_write();"
  for k in 11 12 21 31 41 42 51; do   # the clients have no main person: a link writes into them (t87)
    echo "insert into public.customers (id, company_id, display_name, status) values ('$(cu $k)', '$CO', 'T4841 race $k', '$([[ $k == 4* ]] && echo prospect || echo active)');
      insert into public.properties (id, company_id, customer_id, address_line1, address_city, stories) values ('$(pr $k)', '$CO', '$(cu $k)', '$k Race St', 'Pasadena', 1);"
  done
  for k in 11 21 22 31 41 42 51; do
    echo "insert into public.leads (id, company_id, source_id, contact_name, phone) values ('$(le $k)', '$CO', '1a000000-0000-0000-0000-000000000001', 'T4841 race $k', '+132355842$k');"
  done
  # the merge writes this lead too (referred by the client that goes away)
  echo "update public.leads set referred_by_customer_id = '$(cu 12)' where id = '$(le 11)';"
  # signed by the client, waiting for the company's signature: countersign_estimate runs app.execute_estimate
  for k in 41 42; do
    echo "update public.leads set customer_id = '$(cu $k)', property_id = '$(pr $k)' where id = '$(le $k)';
      select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', false);
      select tst.t37_estimate('$(cu $k)', '$(pr $k)', 'race$k', false) as e \gset
      set session_replication_role = replica; update public.estimates set lead_id = '$(le $k)' where id = :'e'; set session_replication_role = origin;"
  done
} | "${P[@]}" >/dev/null

# race <name> <first: runs and holds> <second: comes 0.5 s later> <first's outcome> <second's outcome> <what must be true after>
race() {
  local n="$1" pre="select set_config('request.jwt.claim.sub', 'a0000000-0000-0000-0000-000000000001', false);" a b
  # the first's transaction stays open a second more: the second really waits
  { printf '%s\n' "$pre" 'begin;' "$2" 'select pg_sleep(1);' 'commit;' | "${P[@]}" -v VERBOSITY=verbose >/dev/null 2>"$OUT/$n.1" || true; } &
  a=$!
  sleep 0.5
  { printf '%s\n' "$pre" "$3" | "${P[@]}" -v VERBOSITY=verbose >/dev/null 2>"$OUT/$n.2" || true; } &
  b=$!
  wait "$a" "$b"
  local s
  for s in 1 2; do
    local want="$4"; [[ $s == 2 ]] && want="$5"
    local got; got="$(grep -m1 'ERROR:' "$OUT/$n.$s" || echo ok)"
    if [[ "$want" == ok && "$got" != ok ]] || [[ "$want" != ok && "$got" != *"$want"* ]]; then
      echo "FAILED: T4841 race «$n», session $s: got «$got», want «$want»" >&2; return 1
    fi
  done
  [[ "$("${P[@]}" -At -c "select $6")" == t ]] || { echo "FAILED: T4841 race «$n»: the rows are not as they should be after" >&2; return 1; }
  echo "T4841 race «$n» ok"
}
link() { echo "select public.link_lead_to_client('$(le "$1")', '$(cu "$2")', '$(pr "$2")', null, true);"; }
sign() { echo "select public.countersign_estimate(id, 'M1 1 L7 7') from public.estimates where title = 'race$1';"; }

pids=()
# the merge holds both clients, then writes the lead: the link waits for it, and the card is merged
race merge-first "select 1 from public.customers where id in ('$(cu 11)', '$(cu 12)') order by id for update; select pg_sleep(1); select public.merge_customers('$(cu 11)', '$(cu 12)');" \
  "$(link 11 12)" ok customer_merged "(select customer_id is null and referred_by_customer_id = '$(cu 11)' from public.leads where id = '$(le 11)')" & pids+=($!)
# two leads of one client: both write into it
race two-leads "set local tst.pause = '1'; $(link 21 21)" "set tst.pause = '1'; $(link 22 21)" ok ok \
  "(select count(*) = 2 from public.leads where customer_id = '$(cu 21)')" & pids+=($!)
# an older app writes the lead itself: the lead, then (t87) its client
race direct-write "set local tst.pause = '1'; update public.leads set customer_id = '$(cu 31)', property_id = '$(pr 31)' where id = '$(le 31)';" "$(link 31 31)" ok ok \
  "(select customer_id = '$(cu 31)' from public.leads where id = '$(le 31)')" & pids+=($!)
# the signing (the lead, then prospect → active) and the link sent again
race sign-first "set local tst.pause = '1'; $(sign 41)" "$(link 41 41)" ok ok \
  "(select l.status = 'won' and c.status = 'active' from public.leads l join public.customers c on c.id = l.customer_id where l.id = '$(le 41)')" & pids+=($!)
# the client goes to the Trash meanwhile
race trash-first "update public.customers set deleted_at = now() where id = '$(cu 51)';" "$(link 51 51)" ok 'client not found' \
  "(select customer_id is null from public.leads where id = '$(le 51)')" & pids+=($!)
bad=0; for p in "${pids[@]}"; do wait "$p" || bad=1; done
[[ $bad == 0 ]] || exit 1
# after the others: the same person's first two signatures at one moment would meet each other (member_signatures), not the link
race sign-second "$(link 42 42)" "$(sign 42)" ok ok \
  "(select l.status = 'won' and c.status = 'active' from public.leads l join public.customers c on c.id = l.customer_id where l.id = '$(le 42)')"
echo 'T4841 the races of link_lead_to_client: no deadlock ok'
