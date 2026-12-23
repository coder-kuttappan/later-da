# Article Saver

A Chrome extension that saves the article you're reading as a clean Markdown file, with its pictures, in a folder you choose. No account, no AI.

**Status:** early. Saving Markdown works. The reader, the HTML file and the Internet Archive option aren't built yet.

## Try it

1. `npm install --ignore-scripts && npm run build`
2. Open `chrome://extensions`, turn on Developer mode, choose **Load unpacked** and pick the `dist` folder.
3. Open an article and press the button (or Alt+Shift+S).

`npm test` runs the extension in a throwaway browser. It never touches your files. It uses Playwright's Chromium; set `CHROMIUM` to use another copy.

## How it works

1. `snapshot.js` copies the page when you press the button, and works out the real address of pictures that haven't loaded.
2. `background.js` stores that copy inside Chrome, so nothing is lost if the folder isn't available.
3. `extract.js` finds the article with [Defuddle](https://github.com/kepano/defuddle). [Readability](https://github.com/mozilla/readability) checks the result and takes over if too much text is missing. Only an allowlist of tags survives.
4. `pictures.js` downloads the pictures, and `markdown.js` writes the text.
5. `files.js` saves to the folder. It never writes over a file that you edited or that it didn't make.

Code samples containing `<%`, and inline code starting with `=` or `$=`, get an invisible space, because some Obsidian plugins would otherwise run them as commands.
