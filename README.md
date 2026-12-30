# DominoDesigner

A graphical **domino build planner** to help design and color domino builds.

My long-term goal is to create a full-scale, open source planner usable by the
domino community to design complete build plans made of many domino elements, with nested
tools for choosing colors, mapping images onto domino colors, animating domino pacing (possibly), and
more.

This version has:
- Fields, circle-bombs, Heck walls, and fall walls
- Editing domino colors
    -  With many fun tools :-)
- Mapping images to dominoes (for all element types)
- Printing build plans and sort plans for on-site IRL building
- Managing domino inventory with upload/download and color matching
- 3-D viewing and rotation
- Import / export of build and element designs
- Save to the browser with automated save
- Undo/Redo
- Cut & Paste of domino colors (even across elements)

Future plans:
- More flat element types (spirals, lines, curves, triangles, etc.)
- Designing and building with three-dimensional structures
    - Including patterns for variable-sized structures

BIG NOTE:  SAVE IS TO THE BROWSER ONLY
-  If you delete browser data, then your designs will be lost.

See the help in [Help](frontend/src/help/content/home.md) for a complete list of features with descriptions.

## Limitations

These are current limitations, and may exist forever.

-  Designed for desktops with a mouse
    -  Is not tested or intended for ipads, phones, etc
-  Only tested with Google Chrome
    -  May work on other browsers, but this is not guaranteed

Why?  Because I only have limited hours in the day and I can't build and test every possible variation. Maybe, if there's enough community support, others can step in.

## Conventions

-  Units internally are all millimeters, this includes the three.js units.
-  0,0 of the build plane is the lower-left hand corner.
-  The build plane is XY. Vertical objects (such as towers) grow up into the Z dimension.
-  The build plane is at z = 0.

## Stack

- **Frontend:** [Vite](https://vite.dev/) + React + TypeScript
    -  [react-three-fiber](https://r3f.docs.pmnd.rs/) / [drei](https://github.com/pmndrs/drei)
    -  [three.js](https://threejs.org/)
    -  [Zustand](https://zustand.docs.pmnd.rs/) for state
    -  [Remix Icon](https://remixicon.com/) for icons
        -  Alongside a few hand-drawn SVGs inlined by [vite-plugin-svgr](https://github.com/pd4d10/vite-plugin-svgr). 
    - Styling via CSS Modules.
- **Backend:** [FastAPI](https://fastapi.tiangolo.com/) — a thin static-file server for the
  built frontend. No API endpoints in v1.
- **Save:** To IndexDB on the browser

NOTE:  Backend is UNUSED right now. My intention is to someday use it for saving, sharing and real-time collaboration. It could go away. TBD. Deployments currently only need the front-end. No calls are made to the backend at all.

## Prerequisites

- **Node.js 18+** (includes npm) — for the frontend.
- **Python 3.9+** — for the FastAPI server.

## Develop (with hot-reload)

```
cd frontend
npm install
npm run dev
```

Open the URL Vite prints (default http://localhost:5173). Editing files hot-reloads the page.

## Run the deployable build (served by FastAPI)

(see notes above about use of backend)

```
cd frontend
npm run build          # outputs frontend/dist

cd ../server
pip install -r requirements.txt
python -m uvicorn main:app --reload      # or server.bat, from the repo root
```

Then browse to http://127.0.0.1:8000. The server just serves `frontend/dist`; rebuild the
frontend (`npm run build`) after changing frontend code.

## Deploying

This project's own deployment is the static build published to Firebase Hosting at
https://domino-designer.web.app. Nothing server-side goes with it — `server/` exists for running
the built frontend locally, not in the cloud. It needs the Firebase CLI
(`npm install -g firebase-tools`) and a one-time `firebase login`.

```
deploy.bat                            # the live site; refuses if the working tree is dirty
deploy.bat preview                    # a temporary URL, expiring in 7 days
deploy.bat preview -Project my-proj   # ...to your own Google Cloud project instead
```

`.firebaserc` names the project published to; `-Project` overrides it, so a fork never has to edit
a tracked file. Any other host can serve this build just as well, and needs the same three things
`firebase.json` asks for: serve `frontend/dist` at the site root, send `index.html` with
`Cache-Control: no-cache`, and send `/assets/**` as immutable — those filenames carry a content
hash, so a given one never changes meaning, while a cached `index.html` would go on asking for a
bundle that no longer exists.

## License

MIT — see [LICENSE](LICENSE). Use it, change it, build with it; just keep the copyright notice.

