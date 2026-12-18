# Putting this site on IIT Bombay's servers

The site is plain static files (HTML, CSS, JS). Every path is relative, so it works under
`/~your-ldap-id/` without changes.

## Live

Deployed on 18 December 2026 at https://homepages.iitb.ac.in/~24b1033/ (the plain `http://` address redirects to `https://`).
To update later: sign in at BigHome, open `public_html`, and upload the changed file into the same folder
(uploading a file with the same name asks whether to replace it).

## Upload

1. Go to https://bighome.iitb.ac.in and sign in with your LDAP ID and password.
2. In your home directory, create a folder called `public_html`.
3. Upload **the contents** of this folder into `public_html`, so that `index.html` sits directly inside it:

   ```
   public_html/
     index.html
     css/style.css
     js/main.js
     assets/favicon.svg
     assets/me.jpg        <- optional portrait (see below)
   ```

   Do not upload `DEPLOY.md` or the `.claude/` folder (the latter is only for local previews).
   You can also use the ownCloud desktop sync folder instead of the web upload.
4. Open `http://homepages.iitb.ac.in/~YOUR_LDAP_ID` (the CC page also mentions `home.iitb.ac.in`).

Source: https://www.cc.iitb.ac.in/page/personalwebpage — it also lists the content rules
(no unlicensed copyrighted material, no commercial content, no election material). Problems: CC helpline,
extension 2677, or https://help-cc.iitb.ac.in/.

## Preview locally

```powershell
python -m http.server 8765
```

then open http://localhost:8765 (run it from this folder).

## Things to edit

- **Portrait:** `assets/me.jpg` (540 x 675, cropped from your original in Downloads) shows in the About
  section. To swap it, replace that file with another 4:5 portrait; delete it and the frame disappears.
- **"now" and "next"** in the hero (`index.html`, `.nownext`) will go out of date. Update them as things change.
- **Links:** GitHub and LinkedIn are in the Contact section (`.elsewhere`) and in the About fact sheet.
  Add more (Google Scholar, etc.) as extra `<li>` items there.
- **CV download:** not included on purpose, because the current PDF has your phone number and CPI.
  Export a version without them, save it as `assets/cv.pdf`, and link it from the Contact section.
- **Colours and type:** all the design tokens are at the top of `css/style.css`.
