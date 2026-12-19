# Poster Studio cloud sync: checks that need a real sign-in

These go with the 28.10.26 fixes, plus the 19.12.26 slow-link fixes (section 5) and photos by hash (section 6). The decision rules are covered by
`npm run selftest` (`public/studio/cloud-sync.js` and the token handling in
`public/studio-shared/cloud.js`). Each path was also run in a local Studio
with the hub faked. What's left needs the real hub, a real Google sign-in and
two machines (or two browser profiles: call them **A** and **B**).

Use a throwaway template ("Sync test") and the Studio's own buttons. Nothing
here touches the hub's API.

## 1. The sign-in running out
1. Sign in on A. Open DevTools → Application → Local Storage →
   `reality-hub-token-v1`, and edit `expiresAt` to about 2 minutes from now.
   Then reload.
2. **Expect** the topbar to show `SIGN-IN ENDS IN 2 MIN · RENEW` straight away.
   Clicking it opens the sign-in popup; after you sign in the chip goes.
3. Set `expiresAt` to about 1 minute from now again and wait.
4. **Expect** that at the minute the account name, → Event and Sign out are
   replaced by `SIGNED OUT` and `SIGN IN AGAIN`. Hover for the reason.
5. Edit the poster while signed out. Then click **Sign in again**.
6. **Expect** the edit to reach the cloud: open B, sign in, and B offers it as
   a newer draft.

## 2. A stale draft must not overwrite the cloud's
1. On A, edit the poster on screen (any change), wait 3s and close the tab.
2. On B, open the Studio **signed in** with an older draft on screen.
3. **Expect** "The cloud has a newer Poster Studio draft…".
   - Open DevTools → Network on B, filter `documents`, and press **Cancel**.
     Wait 5s: there is no PUT (B didn't overwrite A's draft).
   - Make an edit on B. Only now does a PUT for `working` go out.
4. Do it again and press **OK**. B shows A's draft, and Ctrl+Z brings B's old
   copy back.

## 3. Edits to an existing template come down
1. Save "Sync test" with a photo on A. Sign in on B and let it load, so B has
   the template.
2. On A, change the title text and save over "Sync test".
3. Reload B (signed in).
4. **Expect**, on B:
   - "Sync test" has A's text;
   - Recently deleted has B's old copy ("replaced by a newer copy from the
     cloud");
   - if the photo was B's own (B made the template), it is still full size;
   - the console says "kept 1 full-size photo".
5. Reload B again. **Expect** no "Syncing n/m" and no second download.
6. Archive "Sync test" on A and reload B. **Expect** it to be archived on B too.

## 4. Failed pushes show up
1. **Too big:** save a template with several large photos, enough to go over
   5M characters after the 860px re-cut (6+ big PNG photos usually does it).
   **Expect** `NOT IN CLOUD: “<name>”` with the size on hover. Nothing is
   uploaded: the Network tab shows no PUT for it.
2. **Offline:** DevTools → Network → Offline, then save a template.
   **Expect** `SYNC FAILED · RETRY`. Go back online and click the chip:
   the chip goes, and the template is on B after B reloads.
3. **Next load retries:** repeat step 2 but don't click Retry. Go online and
   reload. **Expect** the chip to go once the load's sync has run.

## 5. Slow links (the 19.12.26 fixes)
These cover the venue's ~40 KB/s uplink. The rules are in `npm run selftest`
(`makeDraftGate`'s one-push-at-a-time, `shouldPullOnReturn`, `warnOnLeave`,
`cloudState`'s pull failures, `RCloud.downloadBudgetMs` and `getDoc`'s budget).
Each was also run in a local Studio against a faked hub that answered slowly.
To slow a real hub, use DevTools → Network → throttling → a custom profile of
about 40 KB/s up and 200 KB/s down.
1. **One draft upload at a time:** throttle, then make four edits about a second
   apart. **Expect** in Network (filter `documents`) one PUT for `working`, and a
   second one only when the first has finished, carrying the last edit. Never
   two at once.
2. **Big downloads finish:** on B, with throttling on, reload with a big template
   (1 MB+) changed on A. **Expect** it to come down. Before this fix the GET was
   cut off after 20s and the template was skipped without a word.
3. **A download that fails says so:** on B, set Network → Offline just after
   "Syncing 1/n" shows. **Expect** `SYNC FAILED · RETRY`, with the template named
   on hover ("didn't come down from the cloud"). Go online and click it.
   **Expect** the chip to go and the template to arrive.
4. **Coming back to the tab:** with B open, change a template and the poster on
   A. Wait at least 2 minutes, then click into B's window. **Expect** the
   template to update in B's library, and "The cloud has a newer Poster Studio
   draft…", without a reload. Clicking away and back within 2 minutes does
   nothing (Network shows no new `documents` list).
5. **Closing mid-upload:** throttle, make an edit, and within a few seconds of
   the PUT starting close the tab. **Expect** the browser's "Leave site?" prompt.
   Once the PUT has finished, closing doesn't ask.

## 6. Photos uploaded once, by hash (19.12.26)
Needs the app's `/api/studio/photos` live. It is live when an unauthenticated
`GET https://app.realitydn.com/api/studio/photos/<any 64 hex>` answers 401, not 404.
Until then every push falls back to the old inline way, and nothing here applies.
The rules are in `npm run selftest` (`syncPhotosUp`, `fetchPhotosDown`, `takeCopy`,
`checkPhotos` / `putPhoto` / `getPhoto`). Each path below was also run against a faked
hub, with `localhost` and `127.0.0.1` standing in for the two machines.
1. **A template save sends photos, then a small doc:** on A, DevTools → Network,
   filter `studio`. Save "Sync test" with a new photo. **Expect** one
   `POST …/photos/check`, one `PUT …/photos/<hash>` per new photo (full size, about
   1 MB), then `PUT …/documents` of a few KB. Save again with no new photo:
   **expect** no photo PUT.
2. **The draft too:** edit the poster on A. **Expect** the `working` PUT to be a
   few KB. No photo is sent twice.
3. **The other machine gets full-size photos:** reload B. **Expect** "Sync test"
   with its photo, and `GET …/photos/<hash>` once per photo it lacked. Export from
   B: the photo is as sharp as on A (no 860px cut).
4. **A photo that can't be fetched:** on B, block `*/api/studio/photos/*`
   (DevTools → Network → right-click → Block request URL). Then change "Sync test"
   on A and reload B. **Expect** B to keep its own copy and show
   `SYNC FAILED · RETRY` ("its photos couldn't be fetched"). Unblock and click
   Retry. **Expect** A's copy to arrive.
5. **Old inline docs:** a template pushed before this build still comes down and
   draws on B. Saving it on A converts it: its next `documents` PUT is a few KB.

## Known limits (unchanged by this work)
- Recently deleted holds 10. A pull that replaces more than that in one go
  pushes out the oldest entries, deleted ones included.
- The first signed-in load of this build may download templates whose hub copy
  arrived well after their save (pushed late, e.g. while the sign-in had run
  out), once each, to check them. After that it only downloads real changes.
- A cloud copy still stored inline on the hub (pushed before 19.12.26, or
  while the photo endpoint was down) arrives at 860px, as before. Copies
  pushed with refs arrive full size.
- A Studio tab opened before 19.12.26 draws a refs doc's photos as missing.
  Reload every tab once.
