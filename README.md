# Putting Chimera online
## 1. Neon (database and file storage)
1. Sign in at neon.com and create a project.
2. Click Connect and copy the connection string (starts with `postgresql://`). Keep it secret.
## 2. GitHub (code)
1. Unzip chimera.zip.
2. On github.com click New repository, name it `chimera`, and create it.
3. Click "uploading an existing file", then drag in everything **inside** the chimera folder, including the `public` folder. `package.json` must be at the top level. Commit.
## 3. Render (website)
1. At render.com choose New > Web Service and connect the repository.
2. Language: Node. Build command: `npm install`. Start command: `npm start`.
3. Add environment variables:
   - `DATABASE_URL`: your Neon connection string
   - `CHIMERA_SETUP_KEY`: a long secret you invent
   - `NODE_ENV`: `production`
   - `SECRETS_KEY` (optional): a long secret that locks project settings. If you leave it out, `CHIMERA_SETUP_KEY` is used. If you ever change it, saved project settings have to be added again.
4. Deploy, then open the `.onrender.com` address.
## 4. First run (do this right away)
1. Create an account with username `Chimera` and your setup key.
2. Open the Chimera tab and publish the Terms. Other people can now sign up.
## GitHub sign-in and imports (optional)
1. On github.com open Settings, Developer settings, OAuth Apps, New OAuth App.
2. Homepage URL: your site, like `https://your-site.onrender.com`. Authorization callback URL: the same address plus `/api/github/callback`.
3. Press Register, then Generate a new client secret.
4. On Render add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. Keep the secret private. The GitHub buttons appear after Render restarts.
Chimera only asks for a name and email. It can copy a person's own public repositories and cannot change anything on GitHub.
## Game servers (no second Render site)
A game can bring its own server: a .zip (or GitHub repository) with a `package.json` and a file like `server.js`.
1. Upload it to Games. In Your Projects, add its secrets under Environment, such as `DATABASE_URL` from a **new** Neon project.
2. Press Turn on under Game server. Projects owned by the Chimera account run right away. Others wait in the Chimera tab for approval, and need it again after any change.
3. The server must listen on `process.env.PORT`. It can use `pg`, `ws` and `express`. It cannot write files, so save data in Neon.
Servers sleep after 10 minutes without players. Two run at once by default. `MAX_SERVERS` and `SERVER_MEMORY` (in MB) on Render change that.
Only approve code you trust. Each server is locked away from Chimera's files, secrets and logins, but no lock is perfect.
## Projects with a database
Web projects in Games (an .html file, or a .zip with index.html) get a Play in browser button, and an Environment section in Your Projects.
1. Make a **new** project at neon.com. Never use the one Chimera runs on.
2. Paste its link as `DATABASE_URL=...` under Environment, then press Test connection.
3. Create your tables under Set up tables, then save named queries.
4. In the page, call `await Chimera.query('name', [values])`. Public settings are in `Chimera.env`.
## Windows app
On a Windows PC, open the site in Edge or Chrome and press Get the app. It needs the https address, so it works on Render but may not on a plain http one.
## iPhone / iPad bookmark
Open the site in Safari, tap Share, then Add to Home Screen.
## Good to know
- Files live in Neon, so they show on every device. A project can hold 10 files of up to 25 MB each, and free plans have small storage, so check Neon's current limit.
- Free Render services sleep when idle, so the first visit can be slow.
- Phone numbers are checked for a real format for the country. Proving someone owns one needs a paid SMS service.
- Uploads are checked by file extension only. There is no virus scanning.
- There is no "forgot password" yet.
- To update the site, upload changed files to GitHub and Render redeploys.
