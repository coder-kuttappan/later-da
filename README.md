# Later, da

**Save it now. Read it later, da.**

[Add to Chrome](https://chromewebstore.google.com/detail/later-da-save-articles-to/aaopdcmlanbilmficoogeakkikehghab) · [Help](https://coderkuttappan.com/later-da/support.html) · [Privacy](https://coderkuttappan.com/later-da/privacy.html)

![An article leaves a web page full of ads and drops into a folder](store/images/marquee-1400x560.png)

Later, da is a free Chrome extension that saves the article you're reading as a file on your computer, with its pictures and without the ads. There's no account and no AI. Remove the extension and your articles are still there.

## How it works

### 1. Press the button on an article

The article is saved and a small card says so. The first time, you choose a folder.

![An article surrounded by ads, with a card in the corner that says Saved](store/images/1-saved.png)

### 2. It becomes a file in your folder

![A folder called Saved Articles with six article files in it](store/images/5-files.jpg)

Pick the kind of file you want. You can change your mind in Settings.

| | Good for | Pictures |
|---|---|---|
| **Web page** | Opening with a double-click, or sending to someone | Inside the file |
| **Markdown** | Obsidian and other notes apps | In `images/Article name/` beside it |

### 3. Press the button on a blank tab to read

| Your list | A clean page |
|---|---|
| ![The reading list, with search and a To read tab](store/images/4-list.png) | ![An article in the reader, with nothing around it](store/images/2-read.png) |

You can change the text size and width, or switch to dark mode.

### 4. Highlight, or delete what you don't want

![Two highlighted sentences, with Highlight and Delete buttons](store/images/3-highlight.png)

Select some words, or double-click for a whole paragraph. Highlights are saved in your own file. Deleted paragraphs can be brought back.

## Privacy

- It reads a page only when you press the button.
- There's no server, so your articles have nowhere to go but your folder.
- Pictures are downloaded from the websites that host them. Those sites see an ordinary picture request.
- Permission to fetch pictures from every site is optional. Chrome describes it as "read and change all your data on all websites". It's used only for pictures in articles you save.

**Check it yourself:** open an article, turn off your Wi-Fi and press the button. The words still save. Only the pictures need the internet.

The [privacy policy](https://coderkuttappan.com/later-da/privacy.html) has the details.

## Good to know

- It saves only what you can see, so a paywalled article may be partial. It tells you when it spots one.
- It never replaces a file you've edited, or one it didn't make.
- Chrome may ask you to allow your folder again, for example after a restart. That's one click.
- You can't save from a phone. You can read your files there if your folder syncs to it.
- Some pages are messy, so check anything you'd hate to lose.

Did an article save badly? [Open an issue](https://github.com/coder-kuttappan/later-da/issues) with its address, or email hello@coderkuttappan.com.

## Run it from the code

You need [Node.js](https://nodejs.org).

1. Run `npm install --ignore-scripts && npm run release`.
2. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the `dist` folder.
3. Open an article and press the button, or Alt+Shift+S.

`npm run build` writes to `dist-next` instead, so unfinished work never reaches the copy you use.

`npm test` runs the real extension in a throwaway browser and never touches your files. It needs Playwright's Chromium (`npx playwright-core install chromium`), which it finds by itself on Apple silicon Macs. Anywhere else, set `CHROMIUM` to the browser's path.

<details>
<summary><strong>What each file does</strong></summary>

| File in `src/` | Job |
|---|---|
| `background.js` | Handles the button |
| `snapshot.js` | Copies the page, finds pictures that haven't loaded yet and spots paywalls |
| `card.js` | The small card on the article |
| `core.js` | Runs the save in a hidden page (`offscreen.html`). The article is stored inside Chrome first, so nothing is lost if the folder isn't available |
| `extract.js` | Finds the article with Defuddle. Readability checks the result and takes over if too much text is missing |
| `clean.js` | The list of HTML that's allowed to survive |
| `pictures.js` | Downloads the pictures |
| `markdown.js`, `webpage.js` | Write the two kinds of file |
| `files.js` | Saves to the folder without replacing your edits |
| `reader.js`, `render.js` | The reader |
| `highlight.js`, `cleanup.js` | Highlighting and deleting. A highlight is written only when the screen and the file match letter for letter |
| `phone.js` | The optional one-file copy for a phone |
| `save.html` | For the few things that need a click, such as choosing a folder |

Code samples containing `<%`, and inline code starting with `=` or `$=`, get an invisible space, because some Obsidian plugins would otherwise run them as commands.

</details>

## Thanks

[Defuddle](https://github.com/kepano/defuddle) and [Readability](https://github.com/mozilla/readability) find the article. [Turndown](https://github.com/mixmark-io/turndown) and [markdown-it](https://github.com/markdown-it/markdown-it) handle the Markdown. The font is [Anek](https://github.com/EkType/Anek).

## Licence

[MIT](LICENSE). Use it, change it and share it. The font has [its own licence](licences/Anek-Latin-OFL.txt).

Built by [Coder Kuttappan](https://coderkuttappan.com).
