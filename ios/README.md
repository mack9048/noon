# Noon Learn for iPhone and iPad

The Noon Learn web app (https://www.noonlearn.com/login) opened full screen, like the Android app.
Built and uploaded with Expo's cloud service (EAS), so no Mac, Xcode or Transporter is needed.

- Expo organization: `macadz` (account `macadzstudio`).
- Bundle ID: `com.noonlearn.app`.
- The Expo access token is saved as a network secret for `api.expo.dev` on the "Noon Learn" cloud
  environment (Authorization: Bearer). Run the CLI with a dummy `EXPO_TOKEN`; the proxy puts in the real one.

Decision: upload with Expo (EAS Submit). Transporter on the Mac is the backup.
The person uses a Mac and Safari; reply in English and Malayalam.

## Next steps

1. `npm ci`
2. `EXPO_TOKEN=dummy npx eas-cli init --non-interactive --force` with `"owner": "macadz"` in app.json.
3. Apple credentials: an App Store Connect API key (.p8, Admin role), never pasted in chat.
4. `EXPO_TOKEN=dummy npx eas-cli build -p ios --profile production`
5. `EXPO_TOKEN=dummy npx eas-cli submit -p ios --latest`
6. App Store Connect: screenshots, description, App Privacy, age rating 4+, review notes with a demo login,
   then Add for Review.
