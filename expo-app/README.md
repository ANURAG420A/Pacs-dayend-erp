# PACS Day End (Expo / React Native)

Native Android & iOS Expo client for MP Unite ERP PACS Day End (`https://mp.uniteerp.in`).

## Prerequisites

- Node.js 20+ and Yarn or npm
- For local APK builds: JDK 17 + Android Studio / Android SDK (`ANDROID_HOME`)
- Or for cloud APK builds: Expo account + `eas-cli`

## Setup & Run

```bash
cd expo-app
yarn install
npx expo start
```

## Run Unit Tests

```bash
npm test
```

## Build Debug APK Locally (Windows / macOS / Linux)

```bash
npx expo prebuild --platform android --clean
cd android
# Windows:
.\gradlew.bat assembleDebug
# macOS / Linux:
./gradlew assembleDebug
```

Output APK:
`android/app/build/outputs/apk/debug/app-debug.apk`

## Build APK via Expo EAS Cloud (No Android SDK Required)

```bash
npm install -g eas-cli
eas login
eas build -p android --profile preview
```
