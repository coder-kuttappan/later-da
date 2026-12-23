# Chrome Web Store: what to paste where

## Store listing

**Title:** Article Saver (comes from the upload)

**Summary:** comes from the upload: "Save the article you're reading as a web page or Markdown file, with its pictures, in a folder you choose."

**Category:** Tools (or the closest one offered)
**Language:** English

**Description:**

Keeps the article. Loses everything around it.

Press the button on any article. Article Saver leaves out the adverts, pop-ups and menus, and saves the rest as a normal file in a folder you choose. You own it, even if the website changes or disappears.

SAVE
• One press. A small card says it's saved. Read now, or leave it and it goes away.
• Save as a web page: one file, pictures inside, opens with a double-click.
• Or save as Markdown, for Obsidian and notes apps, with pictures in a folder for each article.
• You're asked once, and can change it in Settings.
• It never replaces a file you've edited or one it didn't make.

READ
• Press the button on a blank tab and your articles open in a clean reader.
• A To read list, search, dark mode, and text that goes properly large.
• Select text to highlight it, or double-click a paragraph and drag the ends. Highlights are saved inside your own file.
• Delete a paragraph or a box you don't want. Undo, or bring it back later.
• A wide view in the reader, and a properly dark mode.

TAKE IT WITH YOU
• Turn an article into one file with the pictures inside, to send to someone or read elsewhere.
• With Markdown, it can also save that kind of copy automatically into a folder that reaches your phone.

PRIVATE
• No account, no AI, no adverts and no tracking.
• It reads a page only when you press the button.
• Articles go to your own folder, not to us. We have no server to send them to.

GOOD TO KNOW
• Chrome may ask you to allow your folder again, for example after a restart. That's one click.
• Picture access is optional. Chrome describes it as "read and change all your data on all websites". It's used only to download the pictures in articles you save.
• Some pages are messy. If something looks wrong, have a look at the file before you rely on it.

Built by Coder Kuttappan.

**Pictures to upload (store/images):** store-icon-128.png, small-tile-440x280.png, then screenshots 1 to 5 in order.

## Privacy tab

**Single purpose:** Save the web article the user is viewing as a file in a folder they choose, and let them read those saved files.

**activeTab:** When the user presses the button, the extension reads that one page to find the article. It has no access to pages where the button wasn't pressed.

**scripting:** Runs the code that copies the article from the page after the button is pressed, shows the small "Saved" card, and fetches the article's own pictures.

**offscreen:** Extracting an article needs to parse HTML, and writing files needs a document. A service worker can do neither, so a hidden extension page does both.

**unlimitedStorage:** Keeps a local copy of saved articles and pictures, so that a save can finish later if the folder isn't available. Pictures can exceed the normal limit.

**Host permissions (optional, https://*/* and http://*/*):** Not granted at install. An article's pictures are often hosted on a different domain from the article, and that can't be known in advance. If the user agrees, this is used only to download the pictures in articles they save. Saving text works without it, access can be granted for one article's picture sites instead, and it can be turned off in Settings.

**Remote code:** No, I am not using remote code. Everything is inside the package.

**Data use:** Tick **Website content**. It's handled on the user's device to save the article, and is never sent to the developer. Read the dashboard's own wording for the other boxes. The extension also stores the address of each saved article, so tick **Web history** if its description covers that. Then confirm the three statements about not selling data, not using it for unrelated purposes, and not using it for credit decisions. All three are true.

**Privacy policy address:** the public address of privacy.html, once it's online.

## Distribution

**Visibility:** Unlisted for the first round. **Price:** free. **Regions:** all.

## Note to the reviewer (if there's a box for it)

To test: open any news article and press the toolbar button. The first time, choose a folder. Press the button on a blank tab to open the reader. No account is needed.
