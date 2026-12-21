# Pair two iPhones with iCloud

The Photos feed reads Google Photos. Together uses a private iCloud share for likes, comments, Daily photos, Connect answers and posted workout summaries. You can browse and react on one phone without pairing. The web preview keeps activity in that browser.

## Check iCloud before inviting a partner

Use **Profile → Edit profile → Test iCloud sharing** on a signed iPhone, including from the sample feed. No album setup is needed. This check is separate from **Invite via iCloud**, which shares real history. It is unavailable in practice mode and the browser.

1. With one Apple Account, tap **Run private check**. Together writes five synthetic samples to a new private CloudKit zone and reads them from Apple. A test JPEG, like, comment, answer and workout summary exercise the same record type and sync code as regular posts.
2. Close Together completely and reopen the check. Look for **Verified again after reopening Together**. The app starts a fresh CloudKit read. No invitation is sent.
3. With two installations on the same Apple Account, open the check on the second device, tap **Reply on this device**, then **Refresh results** on the first. This verifies the private database only. Even if an installation is restored or reinstalled it cannot satisfy the partner verification with this reply.
4. To verify private sharing, use a second Apple Account you control on a second installation in the same CloudKit environment. On the first device, expand **Test a second Apple Account** and choose **Open test invitation**. Use Apple’s sheet to invite only that test account with edit access. After inspecting the sender, accept by tapping **Send test reply** on the second device. Apple may show the account identities.
5. Refresh the original device. Only an accepted private share and all five matching replies from a remote creator complete **Two Apple accounts**. If acceptance succeeded but the test was interrupted, reopen the test invitation and retry. A pending invitation alone never passes.
6. **Delete test data → Delete test now** on the original account deletes only that test zone and its share. A regular partner invitation cannot be used to run this check. No test result certifies a real album, camera permissions or recovery from losing an unsynced phone.

TestFlight uses the production container. The tester’s App Store account and the device’s iCloud login serve different purposes. Keep private beta access restricted. Avoid signing out of a primary iCloud account or installing a development build over TestFlight. For a development test use two provisioned installations with the same development container. Only a CloudKit-enabled simulator launched with `-TogetherCloudKitSimulator` can try the development path. CI simulators are unsigned.

## Pending invitations

Once a pending invitation is observed during a sync, the app remembers the iCloud account and zone owner on that device. Posts remain local until a partner accepts. Canceling and inviting again from the same account is possible. An accepted pairing also checks the partner identity. Disconnecting removes the local binding and unsent posts. Stopping a share may leave previous records in the cloud zone. Review the existing history before inviting anyone.

## What survives

| Activity | Where to look | What to keep |
| --- | --- | --- |
| Photos feed | The original Google album and its cached index | Keep the original photos and album access. Together does not upload or back up Google originals. |
| Daily | One cropped, compressed JPEG per person and day | Keep the full-resolution original separately. Paired sync sends the smaller JPEG. |
| Likes, comments, Connect replies and shared summaries | Local activity and the accepted partner share after sync | Before removing an album, check pending changes in Settings and confirm from the other account. |
| Workout weights, notes, maxes and sets | The selected profile on this device | Under **Workouts → Workout backups**, export to a private location in Files. Restore only after checking the profile and preview. The backup is readable JSON. It excludes the rest timer, album links and partner’s log. |
| Saved posts, seen stories and layout | Local profile | These do not follow an iCloud invitation. |
| Practice and spoken conversation cards | Temporary session | Practice is discarded on exit. Spoken answers are never recorded. |

If storage is full, free up space and use **Retry save** before leaving. A backup can include workout edits still in memory. Resolve pending uploads before disconnecting or deleting the app. Reinstalling can erase data that exists only on this device. The system owner of the share controls its membership. Never add another participant to a real share just to test. A changed Apple Account, owner or identifiable partner pauses uploads until the original pairing returns or the old local album is explicitly disconnected.

## Before the first TestFlight build

1. Create an App ID and a private iCloud container in your own Apple Developer account. Replace the example identifiers throughout the source. Enable CloudKit for the App ID and attach the container.
2. Open [CloudKit Console](https://icloud.developer.apple.com/), select the team and container, and choose the **Development** environment.
3. Under **Schema → Record Types**, create `TogetherEvent` with a single custom field named `payload` of type **String**. Leave the default system fields in place. No query indexes, public access grants or push subscriptions are needed. The app reads zone changes by token. Apple manages the share records.
4. Choose **Deploy Schema Changes**, inspect the changes and deploy to **Production**. Confirm that the record type and field appear there. TestFlight uses Production. A build signed for development uses a separate database.

## Connect your phones

1. Install the same build on both iPhones. Each phone needs its own signed-in Apple Account with iCloud enabled.
2. Use the same setup file or primary Google Photos link on both phones. Add any extra albums on each phone in the same order. Choose different profiles in the same name order.
3. One partner opens **Profile → Edit profile → Invite via iCloud**. In Apple's sheet, choose **Share With More People** or **Add People** if prompted. Invite only your partner's Apple Account and grant permission to make changes. Use a private invitation. Existing and future reactions, comments and posts from all apps will be shared, including activity from before pairing.
4. The other partner opens that invitation on their iPhone. In Together, confirm who sent it and review the history that will sync. Tap **Join and share** only if you recognize your partner. **Cancel** leaves the invitation unaccepted. Both phones should use the same invitation. If you both already sent one, have one person stop their outgoing share before accepting the other's invitation.
5. Reopen Together on both phones. New activity syncs when the app returns to the foreground and periodically while it is visible. Changes made offline wait on the phone for the next successful sync.

Apple controls the people listed in the share sheet. While **Invitation pending** is visible, new activity waits on the sender’s phone. Previously shared records may already be in iCloud. To remove access, reopen sharing and choose **Stop Sharing** as the owner or **Remove Me** as the participant. This leaves the original Google album untouched.

## Privacy and recovery

Together creates one custom record zone per primary album in the owner's private database. The partner accesses it through their shared database. The app sends hashed album and post identifiers, random event IDs, profile positions, timestamps, reactions and comment text. It also sends explicitly posted Daily images, Connect answers and workout summaries with their local calendar dates. Daily re-encodes a small JPEG of the cropped image, without the original metadata, for the 16 KiB record limit. The Google Photos links and media, bookmarks, story views, workout weights, maxes and notes stay out of CloudKit.

Both people can access either profile on a device. The mutual reveal is a display rule. Use this with a trusted partner only. Both phones use their own local dates, so in different time zones the two posts can pair later. If both phones post for the same profile and day while offline, the earliest photo or answer wins, and the latest workout summary wins. Extra copies can remain in iCloud history. Disconnecting deletes local activity including unsynced posts and workout logs. Shared history can return when you reconnect.

Removing an additional album hides activity for photos unique to it and pauses new likes and comments for them. Adding it back restores that activity. Removing a source leaves already shared records in place.

Each change adds an event. Deleting a comment hides it on both phones after sync. Earlier text can remain in the private event history and device caches. Stopping a share prevents future access through that share, but each phone may retain previous activity. Reinviting someone can expose previous history. Only invite someone you trust. Neither profile is a separate security boundary.

If sync pauses, check connectivity, Apple Account sign-in, the owner's available iCloud storage and the share's edit permissions. The app expects one invited partner. Remove any other participants in Apple's sheet. If only TestFlight fails, confirm that both devices use Production and that `TogetherEvent.payload` was deployed. Keep local app data intact until unsynced changes arrive on both devices.

## Verify a signed build

- Start with two test Apple Accounts and a nonpersonal Google album. Confirm each can open the photos before pairing and that a like stays on one phone until a share exists.
- Post a Daily photo and a Connect answer from one device. On the other device, check that the partner sees a prompt to post before the pair is revealed. Reply, then check that both devices show the same two photos and answers. Try the camera and the photo picker, including permission denial.
- Log a workout with a note on one device. Check that the second device sees only the summary after tapping Share progress, with no notes or weights.
- Open an invitation with Together closed and tap **Cancel**. Confirm the sender still sees **Invitation pending** and the recipient gets no history. Reopen it with the app running and tap **Join and share**. Check that one partner's like and the other's comment appear on both phones after foregrounding. Repeat with a fresh invitation to test accepting on cold launch.
- Go offline on one phone, post a comment, and reconnect. Check for exactly one copy on both phones. Unlike a post and delete your own comment. Both should disappear from the activity feed after syncing.
- Save a post and watch a story. Confirm these affect only that local profile. Add an additional album on both phones and check that activity is shared for it. A different primary album should have separate activity.
- Stop sharing, reconnect both devices, and check that subsequent likes stay local. An unsigned simulator build cannot establish live iCloud sharing.
