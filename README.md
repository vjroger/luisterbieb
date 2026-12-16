# Luisterbieb

A small personal web app for listening to audio files stored on your own Google Drive. It has search, favourites, and remembers where you stopped. Everything runs in the browser: there is no server, and no data is stored in this repository.

- You sign in with Google using read-only Drive access. Each user only sees their own Drive.
- Audio is streamed straight from Drive by a service worker (`sw.js`).
- The search index (`luisterindex.json.gz`) and the saved state (favourites and positions, kept in the Drive app-data folder) live on the user's own Drive.
- `config.js` contains only the OAuth client ID, which is public by design. The optional client secret is entered in the app and stays on that device.
