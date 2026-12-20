# Add an app to Together

Photos is the fixed landing screen. The switcher lists bundled modules from [the catalog](../src/catalog.ts). Each profile can add, remove and reorder modules on its device in **Switch apps → Edit apps**. Drag the handle on the right of a row, or use the up and down arrows. Removing a shortcut preserves its data, history and sharing settings. Layouts are scoped to the primary album and profile. Disconnecting clears both layouts.

## Register a module

1. Create a folder under `src` and a React component with a default export taking `SpaceProps` from [spaces.ts](../src/spaces.ts). Import its styles from the component so they load on demand.
2. Add one entry to `apps` in [catalog.ts](../src/catalog.ts). Pick a stable unique lowercase ID, title, short description, square illustration in `public/apps` and lazy import. Set `art` to the bundled path, such as `/apps/daily.svg`. Reserve `photos` for the home feed. Choose `defaultIncluded: false` for an opt-in app. Current profiles will see it in **Edit apps**.
3. For private data, use the supplied `storage` when present. In practice the host gives each module its own temporary store. Scope keys to the app ID, album ID and viewer. Register `forgetLocal(albumId)` to clear both profiles on disconnect and sample reset. Check the Workouts implementation. A local-only module can omit `post`.
4. For one shared entry per profile per day, declare `post` with a validator and `keep` set to `first` or `latest`. Publish through `social.publish(day, text)`. Stay within the 16 KiB serialized record limit. Show a clear disclosure before sharing. A game with many turns would need its own event rules and compatibility tests.
5. Use [feedback](../src/feedback.ts) for deliberate selections or confirmed results. Keep typing, scrolling and automatic updates quiet. Check that the relevant screen is still mounted after asynchronous actions.
6. Add layout, validation and lifecycle tests, then run the [verification checklist](../README.md#verification). Include two independent profiles, interrupted sync, practice and disconnect.

The host supplies the current date, profile names and index, album ID and this app’s journal entries. It binds publishing to the registered ID. This is a code boundary for trusted bundled modules. All modules share the same JavaScript runtime. New code ships in a reviewed app update. There is no remote script loader. Preserve IDs and migrate stored history before dropping a module or tightening its validation rules.
