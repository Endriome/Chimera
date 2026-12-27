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
4. Deploy, then open the `.onrender.com` address.
## 4. First run (do this right away)
1. Create an account with username `Chimera` and your setup key.
2. Open the Chimera tab and publish the Terms. Other people can now sign up.
## iPhone / iPad bookmark
Open the site in Safari, tap Share, then Add to Home Screen.
## Good to know
- Files live in Neon, so they show on every device. A project can hold 10 files of up to 25 MB each, and free plans have small storage, so check Neon's current limit.
- Free Render services sleep when idle, so the first visit can be slow.
- Phone numbers are checked for a real format for the country. Proving someone owns one needs a paid SMS service.
- Uploads are checked by file extension only. There is no virus scanning.
- There is no "forgot password" yet.
- To update the site, upload changed files to GitHub and Render redeploys.
