# Runbook: a giver asks to remove their gift message or video

Privacy § 9 says a giver can ask the family, or use the privacy request form, to have their message or video
removed. This is the support side of that promise (legal-review-log 2026-12-10, PR 2 follow-up 12).

1. **Confirm the request.** Get the giver's name as they typed it, the family or page they gave on (the link, or
   the parent's email), and roughly when. Reply within the Privacy § 9 response window.
2. **Try the family first.** If the parent is reachable, ask them to delete the gift in Baby Future Fund (Gift →
   Delete). That removes the video through the Storage API, then the row. Done.
3. **Otherwise, find the gift** (Supabase SQL editor, read only):
   ```sql
   select g.id, g.video_path, g.created_at
   from public.gifts g
   join public.gift_pages p on p.id = g.gift_page_id
   where p.token = '<token from the link>'          -- or p.parent_id = '<parent uid>'
     and g.source = 'page'
     and g.giver_name ilike '<name>'
   order by g.created_at desc;
   ```
4. **Remove the video first, through the Storage API**, never with SQL (`storage.protect_delete` blocks it, and a
   SQL delete would orphan the file). Dashboard → Storage → `gift-videos` → the `video_path` → Delete, or
   `supabase.storage.from("gift-videos").remove([video_path])` with the service role.
5. **Then delete the row**: `delete from public.gifts where id = '<id>';`
6. **Tell the family** (one line: "A gift message was removed at the giver's request.") and **confirm to the
   giver**. Log the request and date in the privacy-request tracker. Don't record the message content.
