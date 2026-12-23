# Article Saver

A Chrome extension that saves the article you're reading as a web page or Markdown file, with its pictures, in a folder you choose. No account, no AI.

**Status:** early, and not on the Chrome Web Store yet.

- **Press the button on an article** and it's saved. A small card offers Read now, then gets out of the way.
- **Press it on a blank tab** and it's a reader for that folder, with highlights saved into the same files. Double-click highlights a paragraph, with handles to adjust it, and Delete takes out whole paragraphs (with Undo and Show what was deleted).
- **Web page** (the choice already made for you) is one HTML file with the pictures inside, which opens with a double-click.
- **Markdown** keeps pictures in `images/Article name/`, and can also save a one-file copy for your phone.

## Try it

1. `npm install --ignore-scripts && npm run release`
2. Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the `dist` folder.
3. Open an article and press the button (or Alt+Shift+S).

`npm run build` writes to `dist-next`, so unfinished work never reaches the copy you use. `npm test` runs the extension in a throwaway browser and never touches your files. It uses Playwright's Chromium; set `CHROMIUM` to use another copy.

## How it works

1. `background.js` handles the button. `snapshot.js` copies the page and works out the real address of pictures that haven't loaded. `card.js` is the card.
2. `core.js` runs the save in a hidden page (`offscreen.html`). The copy is stored inside Chrome first, so nothing is lost if the folder isn't available.
3. `extract.js` finds the article with [Defuddle](https://github.com/kepano/defuddle). [Readability](https://github.com/mozilla/readability) checks the result and takes over if too much text is missing. `clean.js` is the allowlist of HTML that survives.
4. `pictures.js` downloads the pictures, `markdown.js` writes the text and `files.js` saves both. It never replaces a file you changed or one it didn't make.
5. `reader.js` is the reader. `render.js` turns a file into a page, and `highlight.js` edits the file only when it can match the screen to it letter for letter.
6. `webpage.js` writes the web page kind. It carries its own Markdown, so the reader and highlighter treat both alike, and a seal, so a page changed by hand is left alone.
7. `phone.js` makes the one-file copy. `save.html` is for the few things that need a click: choosing a folder, Chrome's Allow and picture access.

Code samples containing `<%`, and inline code starting with `=` or `$=`, get an invisible space, because some Obsidian plugins would otherwise run them as commands.
