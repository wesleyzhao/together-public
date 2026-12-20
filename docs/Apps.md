# Add an app to Together

Photos is the fixed landing screen. The switcher lists bundled modules from [the catalog](../src/catalog.ts). Each profile can add, remove and reorder modules on its device in **Switch apps → Edit apps**. Drag the handle on the right of a row, or use the up and down arrows. Removing a shortcut preserves its data, history and sharing settings. Layouts are scoped to the primary album and profile. Disconnecting clears both layouts.

## Register a module

1. Create a folder under `src` and a React component with a default export taking `SpaceProps` from [spaces.ts](../src/spaces.ts). Import its styles from the component so they load on demand.
2. Add one entry to `apps` in [catalog.ts](../src/catalog.ts). Pick a stable unique lowercase ID, title, short description, square illustration in `public/apps` and lazy import. Set `art` to the bundled path, such as `/apps/daily.svg`. Reserve `photos` for the home feed. Choose `defaultIncluded: false` for an opt-in app. Current profiles will see it in **Edit apps**.
3. For private data, use the supplied `storage` when present. In practice the host gives each module its own temporary store. Scope keys to the app ID, album ID and viewer. Register `forgetLocal(albumId)` to clear both profiles on disconnect and sample reset. Check the Workouts implementation. A local-only module can omit `post`.
4. For shared activity, declare `post` with a validator and a retention rule from the table below. Show what will sync before sharing. Keep the invitation disclosures in Settings and the native sharing sheet current, including which historical entries a future partner can receive.
5. Use [feedback](../src/feedback.ts) for deliberate selections or confirmed results. Keep typing, scrolling and automatic updates quiet. Check that the relevant screen is still mounted after asynchronous actions.
6. Add layout, validation and lifecycle tests, then run the [verification checklist](../README.md#verification). Include two independent profiles, interrupted sync, practice and disconnect.

The host supplies the current date, profile names and index, album ID and this app’s journal entries. It binds publishing to the registered ID. This is a code boundary for trusted bundled modules. All modules share the same JavaScript runtime. New code ships in a reviewed app update. There is no remote script loader. Preserve IDs and migrate stored history before dropping a module or tightening its validation rules.

## Choosing a sharing rule

| `post.keep` | What survives reconciliation | Example |
| --- | --- | --- |
| `first` | Earliest contribution per profile and local calendar day | One answer or photo |
| `latest` | Most recent contribution per profile and local calendar day | Updated workout summary |
| `all` | Every distinct post ID across profiles and days | Several exercise steps or changes to a plan |

Call `social.publish(day, text)` with the day supplied by the host. The journal assigns the app, author, timestamp and immutable post ID. A retry preserves the same ID and serialized payload. A new call creates a new ID, so disable repeated taps while saving. Only show a saved state after the promise resolves. A saved change may still be waiting for the partner to connect.

For a daily reveal, [pairsByDay](../src/pairs.ts) groups the reconciled entries by recorded local day, omits future days and returns only completed days in history. Show only the viewer’s contribution until both have answered. Profiles share a device and can be switched. A reveal is a courtesy between trusted people. Keep sensitive drafts out of the shared journal.

For a module with multiple updates, start with a new app ID and `keep: 'all'`. Put a versioned, validated payload inside `text`. For instance, an event tracker could publish a stable event ID, a change ID, an action and the planned date. A reschedule or cancellation refers to that same event ID. The host day is when the change was written. A planned date may be in the future. For times, distinguish all-day dates from instants with time zones. Cancellation leaves earlier records in shared history.

The module defines how offline edits converge, including duplicate actions and simultaneous changes. Delivery order and device clocks alone cannot establish which edit followed another. A paired exercise can use a session ID and a step ID to group answers independently of the day. See [the test module](../tests/append.test.ts) for multiple updates, retries, and out-of-order delivery. No tracker is registered in the shipped catalog.

### Compatibility and recovery

- Keep the envelope stable. A complete JSON record, including escaped text, must fit in 16 KiB of UTF-8. In `post.validate`, return `true` for a supported payload, `false` for invalid data and `'unsupported'` for a recognized future schema. Unexpected fields in a known version are invalid. Unknown versions and oversized pending records stay on the device while other records sync.
- Keep reading older payloads and question editions. Shared events are immutable. Never repurpose an app ID. If a local journal contains an unavailable app, its entries and pending IDs stay on the device. A compatible build is needed to resume them.
- The host remounts each app for a different album or profile and isolates rendering errors. Use a day key inside a module for drafts that expire at midnight. Handle asynchronous save failures in the module itself.
- Test two independent clients, lost acknowledgements, duplicate delivery, new and old app versions, app switches, changing time zones, practice and disconnect. Inspect the local queue before and after recovery. Test a signed build with two iCloud accounts before relying on live sharing.
