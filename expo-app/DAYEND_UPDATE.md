# PACS Day End — source update (09 December 2026)

## Source baseline
This is the earlier source package `pacs-day-end(1).zip` (saved 8 December), updated in place. The supplied `app-release-7.apk` is a newer compiled Android binary and was inspected to identify the existing Day End popup/monitor scripts. The APK was not modified or rebuilt; this source is not guaranteed to include every intermediate change present in that binary. If you have a newer local project, use the changed files as a patch reference and reconcile the newer login/navigation implementation before deploying.

## Changes
- Manual workflow in `src/erp/ErpProvider.tsx`: validates a fresh ERP snapshot, checks authenticated account/date, clicks original ERP Day End control, clicks only matching visible Yes once, stores submission intent before confirmation, reads and dismisses the next visible matching OK popup, monitors, closes and verifies the new date. An uncertain execution is never submitted again.
- `src/erp/dayEndScripts.ts`, `dayEndSelectors.ts`, `replies.ts`, `types.ts`, `constants.ts`, `monitorRuntime.json`: actual DOM selectors, explicit phase labels, strict date and popup checks, read-only original status-link polling / GET response capture and fallback GET, normal/Hangfire response parsing, 15-minute default timeout.
- `plugins/withDayEndScheduler.js`: canonical generator for the Kotlin foreground service, alarm scheduler, and React Native bridge. Both manual and native auto execution share a durable account/date execution guard. Native test mode is read-only. Generated Kotlin is included under `android/app/src/main/java/com/pacsautomation/dayend/`.
- `src/utils/scheduler.ts`, `schedulerHelpers.ts`, `validation.ts`: shared guard bridge, optional monitoring timeout in milliseconds (60,000–1,800,000, default 900,000), strict pending counts and no fabricated zero values.
- `app/settings.tsx`, `app/dayend.tsx`, `src/i18n.tsx`: made Test Day End read-only, displayed progress/error/verification status in existing controls. No UI redesign. Recheck can resume a persisted submission; it cannot send a second Yes.
- Minimal pre-existing TypeScript compatibility changes to `app/_layout.tsx`, `src/theme.ts`, `src/erp/ErpWebView.tsx`, and `tsconfig.json`. No intended functional change.
- Tests added to `__tests__/dayend.test.ts`; generator JS syntax check added under `scripts/`. Dependency lockfile included.

## Validation performed (all offline from production ERP)
- npm install: succeeded.
- TypeScript: npm run typecheck succeeded.
- npm test: 33 passed, 0 failed (9 additional mocked/unit tests). Covers voucher/data validation, date mismatch, Yes/OK handling, start/CAMS/success classification, delayed completion, invalid monitor responses, session expiration, network errors, Hangfire response, non-overlap. Lock ordering and safe Settings mode are source-level assertions, not Android integration tests.
- Expo prebuild: succeeded, generating native project and Kotlin.
- Expo Android export: succeeded (Hermes bundle).
- Kotlin syntax parsed for all 8 generated Kotlin files; no parser errors. This was grammar validation, not a Kotlin compiler/Android link test.
- Generated native WebView JS syntax check: succeeded.
- Android Gradle compilation: attempted; Gradle wrapper download failed with Network is unreachable. Android SDK/build tools are not available here. No new signed APK was produced.
- No real ERP login or Day End transaction was performed.

## Build APK (Windows; use the existing Android SDK and signing configuration)
Extract the ZIP into a new directory and open Command Prompt in the included `expo-app` directory. Use Node 24 LTS and the JDK/Android SDK versions required by the project's Expo/React Native/Gradle toolchain.

```bat
npm ci
npm run typecheck
npm test
npx expo prebuild --platform android --no-install
node scripts/check-generated-native.cjs
cd android
gradlew.bat :app:assembleRelease
```

Output: `android\app\build\outputs\apk\release\app-release.apk` (relative to expo-app). With an existing native project backed by the original generator, keep your production signing configuration. An APK signed with a different certificate cannot update the installed app in place. Never uninstall without first backing up saved settings and handling any outstanding ERP operation.

## Production verification and limitations
1. First use Settings > Test Day End (Read-only) to verify live account authentication, navigation, data readiness and endpoint availability. It does not click the execute/Yes button.
2. Test the UI using the existing fixture/test mode. Then validate the native background service, live message formats and Hangfire date formatting in a non-production ERP environment before enabling automatic scheduled execution.
3. The exact ERP message and account markup can vary. Unrecognized responses are treated conservatively; verified success requires the actual ERP date to advance for the same authenticated account. A lost response or server-side error after submission intentionally retains the durable submission record rather than retrying blindly.
4. Native WebView attempts re-authentication using its existing credentials on session expiration. Manual mode may need the existing login UI before resuming verification. Neither path replays a submitted Day End.
5. Full Android compile, installation, screen-off scheduling, restart scenarios and actual ERP integration have not yet been validated on a device. The persistent execution guard is per app installation/process and does not prevent execution initiated on another phone or directly in ERP.
6. A persistent record may require administrative reconciliation if ERP never advances the date; do not clear app data or delete the record merely to force another Day End. 
7. Explicit state labels are used for execution tracking; the dashboard keeps the existing legacy display statuses and native navigation substates. 
