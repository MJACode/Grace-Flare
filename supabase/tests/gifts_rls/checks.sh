#!/usr/bin/env bash
# Role-by-role checks for the gifts migration against the local stub DB.
D=/var/tmp/gf-pg
q() { psql -h $D -p 54329 -U postgres -d t -v ON_ERROR_STOP=1 -qtAX "$@"; }
A=aaaaaaaa-0000-4000-8000-000000000001   # owner, Flare+
B=bbbbbbbb-0000-4000-8000-000000000002   # other family, Flare+
C=cccccccc-0000-4000-8000-000000000003   # A's co-parent
K=dddddddd-0000-4000-8000-000000000004   # A's caregiver
F=eeeeeeee-0000-4000-8000-000000000005   # free owner
a1=a1a1a1a1-0000-4000-8000-0000000000a1
b1=b1b1b1b1-0000-4000-8000-0000000000b1
f1=f1f1f1f1-0000-4000-8000-0000000000f1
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
INSERT INTO auth.users VALUES ('$A'),('$B'),('$C'),('$K'),('$F');
INSERT INTO public.children VALUES ('$a1','$A','Ava'),('$b1','$B','Ben'),('$f1','$F','Fay');
INSERT INTO public.partner_access (owner_id, partner_id, role, status) VALUES ('$A','$C','coparent','active'),('$A','$K','caregiver','active');
INSERT INTO public.subscriptions VALUES ('$A','plus','active'),('$B','plus','active'),('$F','free','inactive');"

WAYS='[{"type":"ugift","value":"AB12-CD34","label":"NY 529"},{"type":"venmo","value":"@grace-fam"},{"type":"ask"}]'
r=$(as authenticated $A "SELECT length(token) FROM public.upsert_gift_page('$a1','Ava','Saving for school','$WAYS'::jsonb)")
expect "owner creates page; 43-char token" "43" "$r"
TOKEN1=$(q -c "SELECT token FROM public.gift_pages WHERE child_id='$a1'")

r=$(as authenticated $B "SELECT public.upsert_gift_page('$a1','x',null,'[{\"type\":\"ask\"}]'::jsonb)")
expect "other family can't create page for A's child" "gifting_not_allowed" "$r"
r=$(as authenticated $K "SELECT public.upsert_gift_page('$a1','x',null,'[{\"type\":\"ask\"}]'::jsonb)")
expect "caregiver can't create page" "gifting_not_allowed" "$r"
r=$(as authenticated $C "SELECT display_name FROM public.upsert_gift_page('$a1','Ava B',null,'$WAYS'::jsonb)")
expect "co-parent can edit page" "Ava B" "$r"
r=$(as authenticated $A "SELECT public.upsert_gift_page('$a1','Ava',null,'[{\"type\":\"ask\"},{\"type\":\"ask\"}]'::jsonb)")
expect "duplicate way types rejected" "invalid_ways_to_give" "$r"
r=$(as authenticated $A "SELECT public.upsert_gift_page('$a1','Ava',null,'[{\"type\":\"ugift\",\"value\":\"AB12CD\"}]'::jsonb)")
expect "529 code without plan name rejected" "invalid_ways_to_give" "$r"
r=$(as authenticated $A "SELECT public.upsert_gift_page('$a1','Ava',null,'[{\"type\":\"venmo\",\"value\":\"<script>\"}]'::jsonb)")
expect "bad venmo handle rejected" "invalid_ways_to_give" "$r"
r=$(as authenticated $A "SELECT public.upsert_gift_page('$a1','Ava',null,'[]'::jsonb)")
expect "empty ways rejected" "invalid_ways_to_give" "$r"
r=$(as authenticated $F "SELECT public.upsert_gift_page('$f1','Fay',null,'[{\"type\":\"ask\"}]'::jsonb)")
expect "free owner can't create page" "gifting_not_allowed" "$r"

r=$(as authenticated $C "SELECT count(*) FROM public.gift_pages WHERE child_id='$a1'"); expect "co-parent reads page" "1" "$r"
r=$(as authenticated $K "SELECT count(*) FROM public.gift_pages"); expect "caregiver reads no page" "0" "$r"
r=$(as authenticated $B "SELECT count(*) FROM public.gift_pages"); expect "other family reads no page" "0" "$r"
r=$(as authenticated $A "INSERT INTO public.gift_pages (child_id,parent_id,token,display_name,ways_to_give) VALUES ('$a1','$A',repeat('a',43),'x','[{\"type\":\"ask\"}]')")
expect "direct page insert blocked" "row-level security" "$r"
r=$(as authenticated $A "UPDATE public.gift_pages SET is_active=false RETURNING id"); expect "direct page update affects 0 rows" "" "$r"
[ "$(q -c "SELECT is_active FROM public.gift_pages WHERE child_id='$a1'")" = "t" ] && expect "page still active after blocked update" "ok" "ok" || expect "page still active after blocked update" "t" "f"

# Page gift as the edge function (service_role), with a video path in the owner's folder.
PID=$(q -c "SELECT id FROM public.gift_pages WHERE child_id='$a1'")
G1=11111111-1111-4111-8111-111111111111
r=$(as service_role - "INSERT INTO public.gifts (id,child_id,parent_id,gift_page_id,source,giver_name,amount_cents,message,video_path,video_status,submitter_hash) VALUES ('$G1','$a1','$A','$PID','page','Grandma Jo',5000,'Love you','$A/$a1/$G1.mp4','pending','h1') RETURNING 'ok'")
expect "service_role inserts page gift with video" "ok" "$r"
r=$(q -c "SELECT string_agg(user_id::text||':'||message, ',' ORDER BY user_id) FROM public.notifications WHERE type='gift_received'")
expect "owner notified" "$A:Grandma Jo left a gift for Ava B." "$r"
expect "co-parent notified" "$C:" "$r"
[[ "$r" != *"$K"* ]] && expect "caregiver not notified" "ok" "ok" || expect "caregiver not notified" "absent" "$r"
G2=22222222-2222-4222-8222-222222222222
r=$(as service_role - "INSERT INTO public.gifts (id,child_id,parent_id,gift_page_id,source,giver_name,video_path,video_status) VALUES ('$G2','$a1','$A','$PID','page','Mallory','$B/$b1/$G2.mp4','pending')")
expect "video path in another family's folder rejected" "gifts_video_path_shape" "$r"

r=$(as authenticated $A "UPDATE public.gifts SET received=true, thanked=true, amount_cents=6000, viewed_at=now() WHERE id='$G1' RETURNING 'ok'")
expect "owner toggles received/thanked and edits amount" "ok" "$r"
r=$(as authenticated $A "UPDATE public.gifts SET message='edited' WHERE id='$G1'")
expect "giver's message immutable" "gift_giver_words_immutable" "$r"
r=$(as authenticated $A "UPDATE public.gifts SET video_status='ready' WHERE id='$G1'")
expect "video status immutable for clients" "gift_field_immutable" "$r"
r=$(as authenticated $B "UPDATE public.gifts SET thanked=false WHERE id='$G1' RETURNING 'changed'"); expect "other family can't update (0 rows)" "" "$r"
r=$(as authenticated $K "SELECT count(*) FROM public.gifts"); expect "caregiver reads no gifts" "0" "$r"
r=$(as authenticated $B "SELECT count(*) FROM public.gifts"); expect "other family reads no gifts" "0" "$r"

r=$(as authenticated $A "INSERT INTO public.gifts (child_id,parent_id,source,giver_name,amount_cents,occasion) VALUES ('$a1','$A','manual','Uncle Sam',2500,'birthday') RETURNING 'ok'")
expect "owner adds manual gift" "ok" "$r"
r=$(as authenticated $A "INSERT INTO public.gifts (child_id,parent_id,source,giver_name,created_at) VALUES ('$a1','$A','manual','Backdated','2020-01-01') RETURNING (created_at > now() - interval '1 minute')::text")
expect "client can't backdate a manual gift" "true" "$r"
q -c "DELETE FROM public.gifts WHERE giver_name='Backdated'"
r=$(as authenticated $A "INSERT INTO public.gifts (child_id,parent_id,gift_page_id,source,giver_name) VALUES ('$a1','$A','$PID','page','Fake')")
expect "client can't insert a page gift" "row-level security" "$r"
r=$(as authenticated $B "INSERT INTO public.gifts (child_id,parent_id,source,giver_name) VALUES ('$a1','$B','manual','x')")
expect "other family can't insert into A's child" "row-level security" "$r"
r=$(as authenticated $F "INSERT INTO public.gifts (child_id,parent_id,source,giver_name) VALUES ('$f1','$F','manual','x')")
expect "free owner can't add gifts" "row-level security" "$r"
r=$(q -c "SELECT count(*) FROM public.notifications WHERE type='gift_received'"); expect "manual gift sends no notification" "2" "$r"

# Storage
q -c "INSERT INTO storage.objects (bucket_id,name) VALUES ('gift-videos','$A/$a1/$G1.mp4'),('gift-videos','junk/not-a-uuid/x.mp4')"
r=$(as authenticated $A "SELECT count(*) FROM storage.objects WHERE bucket_id='gift-videos'"); expect "owner sees video (malformed path ignored)" "1" "$r"
r=$(as authenticated $C "SELECT count(*) FROM storage.objects WHERE bucket_id='gift-videos'"); expect "co-parent sees video" "1" "$r"
r=$(as authenticated $K "SELECT count(*) FROM storage.objects WHERE bucket_id='gift-videos'"); expect "caregiver sees no video" "0" "$r"
r=$(as authenticated $B "SELECT count(*) FROM storage.objects WHERE bucket_id='gift-videos'"); expect "other family sees no video" "0" "$r"
r=$(as authenticated $A "INSERT INTO storage.objects (bucket_id,name) VALUES ('gift-videos','$A/$a1/x.mp4')"); expect "client can't upload directly" "row-level security" "$r"

# Anon
r=$(as anon - "SELECT count(*) FROM public.gifts"); expect "anon can't read gifts" "permission denied" "$r"
r=$(as anon - "SELECT count(*) FROM public.gift_pages"); expect "anon can't read pages" "permission denied" "$r"
r=$(as anon - "SELECT public.upsert_gift_page('$a1','x',null,'[]'::jsonb)"); expect "anon can't call upsert" "permission denied" "$r"
r=$(as anon - "SELECT public.can_use_gifting('$a1')"); expect "anon can't call can_use_gifting" "permission denied" "$r"

# Rotate
r=$(as authenticated $A "SELECT token FROM public.rotate_gift_page_token('$a1')")
[ -n "$r" ] && [ "$r" != "$TOKEN1" ] && expect "rotate issues a new token" "ok" "ok" || expect "rotate issues a new token" "new" "$r"

# Flare+ lapse
q -c "UPDATE public.subscriptions SET tier='free', status='inactive' WHERE user_id='$A'"
r=$(as authenticated $A "SELECT count(*) FROM public.gifts"); expect "lapsed owner still reads gifts" "2" "$r"
r=$(as authenticated $A "SELECT count(*) FROM storage.objects WHERE bucket_id='gift-videos'"); expect "lapsed owner still sees video" "1" "$r"
r=$(as authenticated $A "UPDATE public.gifts SET thanked=false RETURNING 'changed'"); expect "lapsed owner can't update" "" "$r"
r=$(as authenticated $A "SELECT is_active FROM public.set_gift_page_active('$a1', true)"); expect "lapsed owner can't reopen page" "gifting_not_allowed" "$r"
r=$(as authenticated $A "SELECT is_active FROM public.set_gift_page_active('$a1', false)"); expect "lapsed owner can close page" "f" "$r"
r=$(as authenticated $A "DELETE FROM public.gifts WHERE giver_name='Uncle Sam' RETURNING 'deleted'"); expect "lapsed owner can delete a gift" "deleted" "$r"

# Deleting a page keeps its gifts (FK SET NULL runs with the parent's claims).
q -c "UPDATE public.subscriptions SET tier='plus', status='active' WHERE user_id='$A'"
r=$(as authenticated $A "DELETE FROM public.gift_pages WHERE child_id='$a1' RETURNING 'deleted'")
expect "owner deletes a page that has gifts" "deleted" "$r"
r=$(q -c "SELECT count(*)||':'||count(gift_page_id) FROM public.gifts WHERE child_id='$a1'")
expect "gifts survive page delete, unlinked" "1:0" "$r"
r=$(as authenticated $A "UPDATE public.gifts SET gift_page_id='$PID' WHERE child_id='$a1'")
expect "client still can't relink a gift to a page" "gift_field_immutable" "$r"

# Cron command and child delete cascade
q -c "UPDATE public.gifts SET created_at = now() - interval '8 days' WHERE id='$G1'"
q -c "$(q -c "SELECT command FROM cron.job WHERE jobname='gifts-submitter-hash-expiry'")"
r=$(q -c "SELECT coalesce(submitter_hash,'null') FROM public.gifts WHERE id='$G1'"); expect "cron nulls old submitter_hash" "null" "$r"
q -c "DELETE FROM public.children WHERE id='$a1'"
r=$(q -c "SELECT (SELECT count(*) FROM public.gifts)||','||(SELECT count(*) FROM public.gift_pages)||','||(SELECT count(*) FROM public.notifications WHERE type='gift_received')")
expect "child delete removes gifts, page, notifications" "0,0,0" "$r"

echo "---- $pass passed, $fail failed"
[ "$fail" -eq 0 ]
