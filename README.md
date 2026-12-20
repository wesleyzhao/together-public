# Together

Together brings a shared photo feed, a daily photo pair, conversation cards and workout logs to one iOS 17+ app. Start with the offline sample. It uses fictional profiles and [licensed photography](docs/Sample.md).

## Try it locally

Use Node 24 and npm. No Apple account or album link is needed for the sample.

```sh
npm ci
npm run dev
```

Open [the preview](http://127.0.0.1:3000). For a production web build, run `npm run build` and `npm start`. The preview binds to loopback and has no preset albums. If you paste a Google Photos link, the local Node server uses it to read that album. Activity stays in this browser. Keep the preview local and use sample data when testing changes from others.

This project starts with fresh history and example Apple identifiers. It includes no deployment workflow. For a signed installation you need your own app identifier, iCloud container and provisioning. Read the [data and sharing guide](docs/iCloud.md) before using personal information.

## Start with Photos

Together opens in the photo feed on every launch. Fresh installs show a labeled [sample album](docs/Sample.md) that works offline. Tap the four-square icon at the top right to **Switch apps**. On desktop, use the sidebar. **Edit apps** lets each profile add, remove and reorder bundled apps on this device. New modules register through the [app catalog](docs/Apps.md). Hiding keeps existing data and sharing settings. The back arrow returns to the same feed and slide.

- **Daily** lets you take or choose one photo per local day. Review the crop before posting. Once you both post, you see the pair. Completed days stay in Past pairs.
- **Connect** offers [140 new questions with follow-ups](docs/Connect.md) in ten topics. Answer separately to unlock the daily pair or open **Conversation cards** to talk in person without recording replies. Update both devices to see the same question edition.
- **Workouts** adapts the 16-week, three-day Sprint Football program from Sprint Lift Log. Pick Full or Scaled, track sets, enter your maxes for suggested weights and start a rest timer. Separate logs for each plan and profile stay on the device. **Share progress** posts a summary of completed sets. **Workout backups** saves or restores the current profile’s private log using Files.

The profile name at the top switches the active person across apps. Profiles rely on trust. Either person can switch profiles and read the other’s posts. Sample activity stays local and clears when you connect an album or reset the sample. For connected albums, sharing includes previous and future posts. Read [what gets shared](docs/iCloud.md) before posting.

## On your iPhone

1. In Google Photos, turn on link sharing for each album you want to use.
2. Tap **Connect album** in the sample feed and paste one shared link, or save a plain text file to Files with one shared link per line and tap **Import setup file**. Keep that file private. Anyone who has a link can open the corresponding album.
3. Choose your name. On both iPhones use the same primary album (the first link) and name order. You can change the names in **Profile → Edit profile**.
4. To include another album later, select **Profile → Edit profile → Add album** on each phone. Connect the same albums in the same order. You can remove an additional album without changing the originals in Google Photos.
5. For shared activity, one person starts [iCloud sharing](docs/iCloud.md). Both phones can use the albums independently before pairing.
6. Together starts in dark mode. Select **Profile → Edit profile → Appearance** for Light or System. Stories and full-screen photos keep a black backdrop.
7. Tap **Together** to switch between **For us**, **Latest first**, and **Oldest first**. Tap the shuffle icon for a new mix. On desktop, use the menu above the stories.

Before inviting anyone, try **Switch apps → Try both profiles** for a temporary local session. To test real iCloud storage without sharing your history, use [Profile → Edit profile → Test iCloud sharing](docs/iCloud.md#check-icloud-before-inviting-a-partner) outside practice. With only one device, run the private check and reopen it after restarting the app.

Pull down at the top of Home to check the albums and sync reactions. **For us** leads with a new addition or remixes the feed when nothing has changed. Both chronological modes retain their order. Tapping Home from another tab returns to your place. Tap Home again to scroll to the top or refresh if already there. You can also tap **Together → Refresh feed**.

Pinch a photo to zoom and release to return. Hold a tile in Search, Saved or Profile to preview it. Drag a sheet down by its header to dismiss it. Tap an emoji above the comment box to insert it. A dot on Activity marks unread likes or comments from your partner.

Double-tap to like a post. Swipe a carousel to see the next frame. Use **… → View full photo** to see the uncropped image or **Use as profile photo** to set the avatar on this device. The bookmark saves a post for the active profile on this device. The paper plane shares a temporary photo link through the system share sheet where available.

Tap **LIVE** on a feed photo to play its motion clip. The iPhone app downloads the clip on demand with a 16 MiB limit and removes the temporary file after playback. Stories use still frames. The web preview offers a download if your browser can’t play the clip.

Tap either side of a story to move through it. Hold to pause, swipe sideways to switch stories, or swipe down to exit. A story reaction belongs to the corresponding post. A story leaves the daily selection at local midnight. The original stays in Google Photos.

## How it works

- The app reads link-shared albums through Google Photos’ web interface. This is an undocumented format. A change at Google can break import. Albums requiring sign-in are unsupported. The iOS app contacts Google directly. There is no hosted backend requirement on the phone.
- The app retains the links, a local catalog, and activity on the device. It requests resized images as needed. New photos and full-size media require a connection. On launch or resume, it checks for changes if the last fetch was at least 30 minutes ago. **Refresh album** in Settings rereads all connected albums, including place labels. If a refresh fails for one source, the other albums can still update.
- Copies share one spot in the feed when Google supplies a matching content identifier, or when the filename without its extension, capture timestamp, dimensions and media type all match. The latter is a heuristic. Together keeps the first copy and associates the other IDs with it. It never edits Google Photos.
- Carousels group up to six photos taken close together on the same local day with similar framing. Each post starts with the earliest shot. Both chronological orders sort posts by capture time. **For us** mixes recent additions with older moments every four hours. The first mix favors a portrait sequence in evening light.
- **Explore** and **Search** use Google’s place labels. Labels can describe a region instead of a city. Search also accepts dates such as “June 2025”. The catalog retains place names and discards GPS coordinates.
- Shared activity uses private CloudKit records. See [pairing and privacy](docs/iCloud.md) for deletion behavior and account requirements. The profiles are for attribution between trusted partners. The app has no ads, tracking SDKs, or public feed.

## Verification

```sh
npm test
python3 -B -m unittest discover -s tests -p 'test_*.py'
npm run build
npx playwright install --with-deps chromium webkit
npm run test:e2e
```

The [Checks workflow](.github/workflows/checks.yml) runs on the initial push to a new public main branch, pull requests into main and manual dispatch. The Linux job gates the standard macOS runner. It checks Swift behavior, launches the sample feed in an iPhone simulator, compiles an unsigned arm64 device build and inspects the bundle. Neither the binaries nor screenshots are uploaded. There is no signing step.

To run the native checks on macOS, use Xcode 26 with an iOS simulator. Run `npm run ios:sync` first, then use the commands in Checks with `RUNNER_TEMP` set to an empty temporary directory. Browser tests simulate album and CloudKit responses. They cannot verify a camera, haptics or two-account iCloud sharing.

Read [the security guide](SECURITY.md) before committing changes. Keep personal links, images, logs and credentials out of this project.

## Attribution

The workout schedule adapts Sprint Lift Log. The web and iPhone builds include [third-party notices](public/THIRD_PARTY_NOTICES.txt). The [sample photography](docs/Sample.md) is licensed separately. This copy does not grant a license to redistribute the project.
