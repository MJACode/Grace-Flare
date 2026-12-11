#!/usr/bin/env bash
# Role-by-role checks for 20261210120000_future_fund_redesign.sql. Runs after
# checks.sh on the same DB (reuses its users and partner rows; uses new children).
D=/var/tmp/gf-pg
q() { psql -h $D -p 54329 -U postgres -d t -v ON_ERROR_STOP=1 -qtAX "$@"; }
A=aaaaaaaa-0000-4000-8000-000000000001   # owner, Flare+
B=bbbbbbbb-0000-4000-8000-000000000002   # other family, Flare+
C=cccccccc-0000-4000-8000-000000000003   # A's co-parent
K=dddddddd-0000-4000-8000-000000000004   # A's caregiver
F=eeeeeeee-0000-4000-8000-000000000005   # free owner
a2=a2a2a2a2-0000-4000-8000-0000000000a2
a3=a3a3a3a3-0000-4000-8000-0000000000a3
b2=b2b2b2b2-0000-4000-8000-0000000000b2
f2=f2f2f2f2-0000-4000-8000-0000000000f2
pass=0; fail=0
as() { # as <role> <uid|-> <sql>
  local role=$1 uid=$2 sql=$3 claims
  if [ "$uid" = "-" ]; then claims="{\"role\":\"$role\"}"; else claims="{\"sub\":\"$uid\",\"role\":\"$role\"}"; fi
  q -c "BEGIN; SET LOCAL ROLE $role; SELECT set_config('request.jwt.claims', '$claims', true); $sql; COMMIT;" 2>&1 | tail -n +2
}
expect() { # expect <name> <expected substring> <actual>
  if [[ "$3" == *"$2"* ]]; then pass=$((pass+1)); echo "PASS $1"; else fail=$((fail+1)); echo "FAIL $1 -- expected [$2] got [$3]"; fi
}

q -c "
UPDATE public.subscriptions SET tier='plus', status='active' WHERE user_id='$A';
INSERT INTO public.children VALUES ('$a2','$A','Lulu'),('$a3','$A','Max'),('$b2','$B','Bo'),('$f2','$F','Fern');"

# ---- Ways to give -----------------------------------------------------------
way() { as authenticated $A "SELECT 'ok' FROM public.upsert_gift_page('$a2','Lulu',null,'$1'::jsonb)"; }
expect "cashapp tag accepted" "ok" "$(way '[{"type":"cashapp","value":"lulu_fund"}]')"
expect "cashapp 1-char tag accepted" "ok" "$(way '[{"type":"cashapp","value":"L"}]')"
expect "cashapp with \$ rejected" "invalid_ways_to_give" "$(way '[{"type":"cashapp","value":"$lulu"}]')"
expect "cashapp starting with digit rejected" "invalid_ways_to_give" "$(way '[{"type":"cashapp","value":"1lulu"}]')"
expect "cashapp 21 chars rejected" "invalid_ways_to_give" "$(way '[{"type":"cashapp","value":"abcdefghijklmnopqrstu"}]')"
expect "cashapp dash rejected" "invalid_ways_to_give" "$(way '[{"type":"cashapp","value":"lu-lu"}]')"
expect "zelle 10-digit phone accepted" "ok" "$(way '[{"type":"zelle","value":"5551234567"}]')"
expect "zelle email accepted" "ok" "$(way '[{"type":"zelle","value":"lulu.mom@example.com"}]')"
expect "zelle formatted phone rejected" "invalid_ways_to_give" "$(way '[{"type":"zelle","value":"555-123-4567"}]')"
expect "zelle +1 phone rejected" "invalid_ways_to_give" "$(way '[{"type":"zelle","value":"+15551234567"}]')"
expect "zelle 9 digits rejected" "invalid_ways_to_give" "$(way '[{"type":"zelle","value":"555123456"}]')"
expect "zelle junk rejected" "invalid_ways_to_give" "$(way '[{"type":"zelle","value":"not an email"}]')"
LONG=$(printf 'a%.0s' $(seq 1 250))
expect "zelle email over 254 rejected" "invalid_ways_to_give" "$(way "[{\"type\":\"zelle\",\"value\":\"$LONG@example.com\"}]")"
expect "zelle missing value rejected" "invalid_ways_to_give" "$(way '[{"type":"zelle"}]')"
SIX='[{"type":"ugift","value":"AB12-CD34","label":"NY 529"},{"type":"venmo","value":"@grace-fam"},{"type":"paypal","value":"grace"},{"type":"cashapp","value":"grace"},{"type":"zelle","value":"5551234567"},{"type":"ask"}]'
expect "all six ways at once accepted" "ok" "$(way "$SIX")"
expect "duplicate cashapp rejected" "invalid_ways_to_give" "$(way '[{"type":"cashapp","value":"a"},{"type":"cashapp","value":"b"}]')"
expect "unknown type still rejected" "invalid_ways_to_give" "$(way '[{"type":"crypto","value":"x"}]')"

# ---- Account status ---------------------------------------------------------
r=$(as authenticated $A "INSERT INTO public.child_account_status (child_id, account_key) VALUES ('$a2','trump') RETURNING status")
expect "new row defaults to opened" "opened" "$r"
r=$(as authenticated $A "INSERT INTO public.child_account_status (child_id, account_key, status) VALUES ('$a2','esa','skipped') RETURNING status")
expect "owner marks account skipped" "skipped" "$r"
r=$(as authenticated $A "INSERT INTO public.child_account_status (child_id, account_key, status) VALUES ('$a2','hysa','maybe')")
expect "unknown status rejected" "child_account_status_status_check" "$r"
r=$(as authenticated $A "INSERT INTO public.child_account_status (child_id, account_key) VALUES ('$a2','529') ON CONFLICT (child_id, account_key) DO UPDATE SET status='opened' RETURNING 'ok'")
expect "owner upserts 529 opened" "ok" "$r"
r=$(as authenticated $A "UPDATE public.child_account_status SET plan_name='NY 529 Direct', gift_code='AB12-CD34', contribution_url='https://www.ugift529.com/x?c=1' WHERE child_id='$a2' AND account_key='529' RETURNING 'ok'")
expect "owner saves account details" "ok" "$r"
r=$(as authenticated $C "UPDATE public.child_account_status SET plan_name='NY 529' WHERE child_id='$a2' AND account_key='529' RETURNING 'ok'")
expect "co-parent updates account details" "ok" "$r"
r=$(as authenticated $C "UPDATE public.child_account_status SET status='opened' WHERE child_id='$a2' AND account_key='esa' RETURNING 'ok'")
expect "co-parent restores a skipped account" "ok" "$r"
r=$(as authenticated $K "UPDATE public.child_account_status SET plan_name='hijack' WHERE child_id='$a2' RETURNING 'changed'")
expect "caregiver can't update account status (0 rows)" "" "$r"
r=$(as authenticated $K "INSERT INTO public.child_account_status (child_id, account_key, status) VALUES ('$a2','hysa','skipped')")
expect "caregiver can't insert account status" "row-level security" "$r"
r=$(as authenticated $B "UPDATE public.child_account_status SET status='skipped' WHERE child_id='$a2' RETURNING 'changed'")
expect "other family can't update account status (0 rows)" "" "$r"
r=$(as authenticated $B "SELECT count(*) FROM public.child_account_status WHERE child_id='$a2'")
expect "other family reads no account status" "0" "$r"
r=$(q -c "SELECT plan_name||'|'||status FROM public.child_account_status WHERE child_id='$a2' AND account_key='529'")
expect "blocked updates left the row alone" "NY 529|opened" "$r"
r=$(as authenticated $A "UPDATE public.child_account_status SET contribution_url='http://example.com' WHERE child_id='$a2' AND account_key='529'")
expect "http contribution_url rejected" "contribution_url_check" "$r"
r=$(as authenticated $A "UPDATE public.child_account_status SET contribution_url='https://a b' WHERE child_id='$a2' AND account_key='529'")
expect "contribution_url with a space rejected" "contribution_url_check" "$r"
r=$(as authenticated $A "UPDATE public.child_account_status SET contribution_url='https://'||repeat('a',493) WHERE child_id='$a2' AND account_key='529'")
expect "contribution_url over 500 rejected" "contribution_url_check" "$r"
r=$(as authenticated $A "UPDATE public.child_account_status SET gift_code='AB 12' WHERE child_id='$a2' AND account_key='529'")
expect "bad gift_code rejected" "gift_code_check" "$r"
r=$(as authenticated $A "UPDATE public.child_account_status SET plan_name='  ' WHERE child_id='$a2' AND account_key='529'")
expect "blank plan_name rejected" "plan_name_check" "$r"
r=$(as authenticated $A "UPDATE public.child_account_status SET plan_name=repeat('x',61) WHERE child_id='$a2' AND account_key='529'")
expect "61-char plan_name rejected" "plan_name_check" "$r"
r=$(as authenticated $A "UPDATE public.child_account_status SET plan_name=NULL, gift_code=NULL, contribution_url=NULL WHERE child_id='$a2' AND account_key='529' RETURNING 'ok'")
expect "owner clears account details" "ok" "$r"

# ---- Finder -------------------------------------------------------------------
r=$(as authenticated $A "INSERT INTO public.child_finance_finder (child_id, goal, family_contributes, control_ok) VALUES ('$a2','education',true,false) RETURNING 'control_ok='||control_ok::text")
expect "finder saves the new answer" "control_ok=false" "$r"
r=$(as authenticated $A "INSERT INTO public.child_finance_finder (child_id, goal, family_contributes) VALUES ('$a3','anything',false) RETURNING 'control_ok='||coalesce(control_ok::text,'null')")
expect "old three-question row still valid" "control_ok=null" "$r"
r=$(q -c "SELECT 'n='||count(*) FROM information_schema.columns WHERE table_schema='public' AND table_name='child_finance_finder' AND column_name='citizen_ssn'")
expect "citizenship answer is not stored (no citizen_ssn column)" "n=0" "$r"

# ---- gift_events --------------------------------------------------------------
E1=e1e1e1e1-0000-4000-8000-0000000000e1
E2=e2e2e2e2-0000-4000-8000-0000000000e2
EB=ebebebeb-0000-4000-8000-0000000000eb
EM=e3e3e3e3-0000-4000-8000-0000000000e3
r=$(as authenticated $A "INSERT INTO public.gift_events (id, child_id, parent_id, occasion, name, event_date, goal_cents, show_progress, account_key, closes_on, created_at) VALUES ('$E1','$a2','$B','birthday','Lulu turns 1','2026-12-20',50000,true,'529','2027-01-19','2020-01-01') RETURNING parent_id||'|'||(created_at > now() - interval '1 minute')")
expect "owner creates event; parent_id stamped to owner, created_at server-set" "$A|true" "$r"
r=$(as authenticated $C "INSERT INTO public.gift_events (id, child_id, occasion, name) VALUES ('$E2','$a2','holiday','Holidays') RETURNING parent_id")
expect "co-parent creates event, owned by child's owner" "$A" "$r"
r=$(as authenticated $C "SELECT count(*) FROM public.gift_events WHERE child_id='$a2'"); expect "co-parent reads events" "2" "$r"
r=$(as authenticated $C "UPDATE public.gift_events SET closed_at=now() WHERE id='$E2' RETURNING 'ok'"); expect "co-parent closes an event" "ok" "$r"
r=$(as authenticated $K "SELECT count(*) FROM public.gift_events"); expect "caregiver reads no events" "0" "$r"
r=$(as authenticated $K "INSERT INTO public.gift_events (child_id, occasion, name) VALUES ('$a2','other','x')")
expect "caregiver can't create event" "row-level security" "$r"
r=$(as authenticated $K "UPDATE public.gift_events SET name='x' RETURNING 'changed'"); expect "caregiver can't update event (0 rows)" "" "$r"
r=$(as authenticated $K "DELETE FROM public.gift_events RETURNING 'deleted'"); expect "caregiver can't delete event (0 rows)" "" "$r"
r=$(as authenticated $B "SELECT count(*) FROM public.gift_events WHERE child_id='$a2'"); expect "other family reads no events" "0" "$r"
r=$(as authenticated $B "INSERT INTO public.gift_events (child_id, occasion, name) VALUES ('$a2','other','x')")
expect "other family can't create event on A's child" "row-level security" "$r"
r=$(as authenticated $B "INSERT INTO public.gift_events (id, child_id, occasion, name) VALUES ('$EB','$b2','birthday','Bo 2') RETURNING 'ok'")
expect "other family creates event on own child" "ok" "$r"
r=$(as authenticated $F "INSERT INTO public.gift_events (child_id, occasion, name) VALUES ('$f2','birthday','Fern 1')")
expect "free owner can't create event" "row-level security" "$r"
r=$(as anon - "SELECT count(*) FROM public.gift_events"); expect "anon can't read events" "permission denied" "$r"
r=$(as anon - "INSERT INTO public.gift_events (child_id, occasion, name) VALUES ('$a2','other','x')"); expect "anon can't create events" "permission denied" "$r"

r=$(as authenticated $A "INSERT INTO public.gift_events (child_id, occasion, name) VALUES ('$a2','wedding','x')"); expect "unknown occasion rejected" "gift_events_occasion_valid" "$r"
r=$(as authenticated $A "INSERT INTO public.gift_events (child_id, occasion, name) VALUES ('$a2','other',' ')"); expect "blank name rejected" "gift_events_name_len" "$r"
r=$(as authenticated $A "INSERT INTO public.gift_events (child_id, occasion, name, goal_cents) VALUES ('$a2','other','x',0)"); expect "zero goal rejected" "gift_events_goal_range" "$r"
r=$(as authenticated $A "INSERT INTO public.gift_events (child_id, occasion, name, goal_cents) VALUES ('$a2','other','x',10000001)"); expect "goal over \$100k rejected" "gift_events_goal_range" "$r"
r=$(as authenticated $A "INSERT INTO public.gift_events (child_id, occasion, name, account_key) VALUES ('$a2','other','x','crypto')"); expect "unknown account_key rejected" "gift_events_account_key_valid" "$r"
r=$(as authenticated $A "UPDATE public.gift_events SET child_id='$a3' WHERE id='$E1'"); expect "event can't move to another child" "gift_event_field_immutable" "$r"
r=$(as authenticated $A "UPDATE public.gift_events SET parent_id='$B' WHERE id='$E1'"); expect "event owner can't change" "gift_event_field_immutable" "$r"
r=$(as authenticated $A "UPDATE public.gift_events SET closed_at=NULL, closes_on=NULL, show_progress=false WHERE id='$E2' RETURNING 'ok'")
expect "owner reopens an event" "ok" "$r"

# ---- gifts.event_id ------------------------------------------------------------
G3=33333333-3333-4333-8333-333333333333
G4=44444444-4444-4444-8444-444444444444
r=$(as service_role - "INSERT INTO public.gifts (id,child_id,parent_id,source,giver_name,amount_cents,event_id,received) VALUES ('$G3','$a2','$A','page','Nana',2500,'$E1',true) RETURNING 'ok'")
expect "service_role inserts gift on event of same child" "ok" "$r"
r=$(as service_role - "INSERT INTO public.gifts (child_id,parent_id,source,giver_name,event_id) VALUES ('$a3','$A','page','Nana','$E1')")
expect "gift on event of another child rejected (same owner)" "gifts_event_same_child_fkey" "$r"
r=$(as authenticated $A "INSERT INTO public.gifts (id,child_id,parent_id,source,giver_name,event_id) VALUES ('$G4','$a2','$A','manual','Uncle Al','$E2') RETURNING 'ok'")
expect "owner adds manual gift on own event" "ok" "$r"
r=$(as authenticated $A "INSERT INTO public.gifts (child_id,parent_id,source,giver_name,event_id) VALUES ('$a2','$A','manual','x','$EB')")
expect "owner can't attach gift to another family's event" "gifts_event_same_child_fkey" "$r"
r=$(as authenticated $A "UPDATE public.gifts SET event_id='$EB' WHERE id='$G3'")
expect "owner can't move gift to another family's event" "gifts_event_same_child_fkey" "$r"
r=$(as authenticated $C "UPDATE public.gifts SET event_id='$E2' WHERE id='$G3' RETURNING event_id")
expect "co-parent moves a gift between the child's events" "$E2" "$r"
r=$(as authenticated $A "UPDATE public.gifts SET event_id=NULL WHERE id='$G3' RETURNING coalesce(event_id::text,'null')")
expect "owner unlinks a gift from its event" "null" "$r"
q -c "UPDATE public.gifts SET event_id='$E1' WHERE id='$G3'"
r=$(as authenticated $A "DELETE FROM public.gift_events WHERE id='$E1' RETURNING 'deleted'")
expect "owner deletes an event that has gifts (client claims)" "deleted" "$r"
r=$(q -c "SELECT count(*)||':'||count(event_id) FROM public.gifts WHERE id='$G3'")
expect "gift survives event delete, unlinked" "1:0" "$r"

# Lapsed owner: reads and deletes events, can't create or edit.
q -c "UPDATE public.subscriptions SET tier='free', status='inactive' WHERE user_id='$A'"
r=$(as authenticated $A "SELECT count(*) FROM public.gift_events WHERE child_id='$a2'"); expect "lapsed owner still reads events" "1" "$r"
r=$(as authenticated $A "UPDATE public.gift_events SET name='x' RETURNING 'changed'"); expect "lapsed owner can't edit events (0 rows)" "" "$r"
r=$(as authenticated $A "INSERT INTO public.gift_events (child_id, occasion, name) VALUES ('$a2','other','x')"); expect "lapsed owner can't create events" "row-level security" "$r"
r=$(as authenticated $A "INSERT INTO public.gift_events (id, child_id, occasion, name) VALUES ('$EM','$a3','other','x')"); expect "lapsed owner can't create events (2)" "row-level security" "$r"
q -c "UPDATE public.subscriptions SET tier='plus', status='active' WHERE user_id='$A'"

# ---- Deletion cascades ----------------------------------------------------------
q -c "DELETE FROM public.children WHERE id='$a2'"
r=$(q -c "SELECT (SELECT count(*) FROM public.gift_events WHERE child_id='$a2')||','||(SELECT count(*) FROM public.gifts WHERE child_id='$a2')||','||(SELECT count(*) FROM public.child_account_status WHERE child_id='$a2')||','||(SELECT count(*) FROM public.child_finance_finder WHERE child_id='$a2')")
expect "child delete removes events, gifts, account status, finder" "0,0,0,0" "$r"
q -c "DELETE FROM auth.users WHERE id='$B'"
r=$(q -c "SELECT count(*) FROM public.gift_events WHERE id='$EB'")
expect "account delete (auth.users) removes events" "0" "$r"

echo "---- $pass passed, $fail failed"
[ "$fail" -eq 0 ]
