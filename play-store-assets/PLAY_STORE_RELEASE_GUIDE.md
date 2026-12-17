# Ricochet Miner — Google Play Store & AdMob Release Guide

## 1. Local Build Commands
- `npm run android:assets` — Regenerates adaptive launcher icons, dark splash screens, `play-store-assets/store_icon_512.png`, and `play-store-assets/feature_graphic_1024x500.png`.
- `npm run android:sync` — Compiles Vite in `--mode android` (`dist/android`, with `AdMobAdapter` active) and syncs web assets + plugins into `android/`.
- `npm run android:apk` — Builds a debug `.apk` (`android/app/build/outputs/apk/debug/app-debug.apk`) for device/emulator testing with Google Test Ads.
- `npm run android:keygen` — Generates your release upload keystore (`android/app/upload-keystore.jks`). Keep this file and its passwords backed up safely outside git!
- `npm run android:aab` — Builds a minified, shrunk `.aab` (`android/app/build/outputs/bundle/release/app-release.aab`) ready for Play Console.

## 2. Live AdMob Configuration (Pre-Configured for Release)
**NEVER use real Ad Unit IDs during local debug/test sessions!** `scripts/build-android.mjs` automatically keeps test IDs (`3940256099942544`) in `npm run android:apk` (`VITE_ADMOB_USE_TEST_UNITS=true`) and bundles the registered production IDs in `npm run android:aab` (`VITE_ADMOB_USE_TEST_UNITS=false`).

Registered AdMob identifiers for **Ricochet Miner** (`Publisher ID: pub-4491880979711157`):
- **Android App ID**: `ca-app-pub-4491880979711157~3601264156` (baked into `android/app/build.gradle` fallback and `android/keystore.properties.example`)
- **Banner (`Ricochet_Banner_Bottom`)**: `ca-app-pub-4491880979711157/8632284894`
- **Interstitial (`Ricochet_Interstitial_Midgame`)**: `ca-app-pub-4491880979711157/6006121554`
- **Rewarded (`Ricochet_Rewarded_Video`)**: `ca-app-pub-4491880979711157/9286891018`
- **Rewarded Interstitial (`Ricochet_Rewarded_Interstitial`)**: `ca-app-pub-4491880979711157/8470447450`

### Google Play Billing (`remove_ads`) & Play Games v2 Cloud Save
- **Remove Ads Non-Consumable IAP (`remove_ads`, `$1.99`)**: Powered natively by Google Play Billing Library `8.3.0` (`PlayBillingPlugin.java`). Removes the bottom AdMob banner and automatic midgame interstitials while **keeping optional Rewarded Video offers active**. In **Play Console -> Monetize -> Products -> In-app products**, create an **Active** managed product with Product ID `remove_ads` priced at `$1.99`.
- **Google Play Games Services (PGS) v2 Cloud Save**: `PlayGamesCloudPlugin.java` uses `SnapshotsClient` (`ricochet_miner_save_v1`) whenever a valid numeric Play Console Project ID (`>= 6` digits) is supplied via `pgsAppId=...` in `android/keystore.properties` (or `VITE_PGS_APP_ID`).
  1. In **Play Console -> Grow users -> Play Games Services -> Setup & management -> Configuration**, link the Android app (`com.ricochetminer.game`) using your release SHA-1 (`E4:42:8E:...`) and Play App Signing SHA-1, and turn **Saved Games** ON.
  2. Add `pgsAppId=<your numeric Project ID>` to `android/keystore.properties` before running `npm run android:aab` / `npm run android:apk`.
  3. Until `pgsAppId` is configured, cold-start safely keeps local storage + `@capacitor/preferences` mirroring active with zero PGS crash risk (`PlayGamesInitProvider` is explicitly disabled in `AndroidManifest.xml`).

### Signing & Legal Status (Completed)
- **Upload Keystore**: Generated at `android/app/upload-keystore.jks` (`alias=ricochet-upload`, RSA 2048-bit, valid 10,000 days) and configured via `android/keystore.properties` (both git-ignored — back up offline safely!).
  - SHA-1: `E4:42:8E:44:7D:C8:A3:16:E5:DF:FD:D8:28:A6:12:EE:60:D4:3F:1E`
  - SHA-256: `41:64:CE:86:96:08:9F:18:42:8E:23:86:6F:E0:E0:86:27:CC:FF:14:9B:93:DD:18:9D:7C:70:83:4C:32:8E:8F`
- **Live Legal & Support URLs** (hosted on `https://psuvraneel-cyber.github.io/`):
  - Store / Support Website: `https://psuvraneel-cyber.github.io/ricochet-miner/`
  - Privacy Policy URL: `https://psuvraneel-cyber.github.io/ricochet-miner/privacy.html`
  - Terms & Conditions URL: `https://psuvraneel-cyber.github.io/ricochet-miner/terms.html`
  - `app-ads.txt`: `https://psuvraneel-cyber.github.io/app-ads.txt` (`google.com, pub-4491880979711157, DIRECT, f08c47fec0942fa0`)
  - Support / Privacy Email: `psuvraneel@gmail.com`

### Remaining Post-Upload AdMob Step
1. Once Ricochet Miner is published on Google Play, open **AdMob -> Apps -> Ricochet Miner -> App settings -> Link app store** to connect the Google Play listing and clear the `Requires review` / `Getting ready` hold.

## 3. Google Play Console Submission Checklist
- Upload `play-store-assets/store_icon_512.png` (512x512) and `play-store-assets/feature_graphic_1024x500.png` (1024x500) plus phone/tablet screenshots.
- Set **Developer Website** to `https://psuvraneel-cyber.github.io/ricochet-miner/` (so Google Play crawls `https://psuvraneel-cyber.github.io/app-ads.txt`).
- Set **Privacy Policy URL** to `https://psuvraneel-cyber.github.io/ricochet-miner/privacy.html` in **App Content -> Privacy Policy** and **Store Settings**.
- Set **Target Audience / Age Rating** to **13+** (Teen / Parental Guidance — matches our Privacy Policy & avoids under-13 Families policy restrictions on AdMob).
- Complete Play Console **App Content -> Ads** ("Yes, my app contains ads") and **Advertising ID** ("Yes — Analytics / Advertising or marketing") + **Data Safety** declarations (`Advertising ID / Device or other IDs`, `Approximate location`, `App interactions`, `Crash logs / Diagnostics` collected transiently/automatically by **Google Mobile Ads SDK**; no developer-collected personal data).
- Upload signed `android/app/build/outputs/bundle/release/app-release.aab` to Internal Testing -> Closed Testing -> Production.
