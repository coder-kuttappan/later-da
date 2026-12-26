# Chrome Web Store: what to paste where

## Store listing

**Title:** comes from the upload: "Later, da: Save articles to your computer to read later"

**Summary:** comes from the upload: "No account needed. Your articles and their pictures are saved as files you keep."

**Category:** Tools (or the closest one offered)
**Language:** English

**Description:**

A read later extension that keeps the article and loses everything around it: adverts, pop-ups, menus.

WHY
Because your computer can save text and HTML files. You shouldn't have to open yet another account just to keep an article on someone's cloud, which goes away someday if you don't pay your mortgage.
Here each article is a file on your computer. Remove the extension and it's still there.

HOW IT WORKS
1. Press the button on an article.
2. Choose a folder, the first time only.
3. Press the button on a blank tab to read what you've saved.

SAVE
• As a web page (HTML): one file, pictures inside, opens with a double-click.
• Or as Markdown, for Obsidian and notes apps, with a folder of pictures for each article.
• Change your choice any time in Settings.
• It never replaces a file you've edited or one it didn't make.

READ
• A clean reader with a To read list and search.
• Bigger text, a wide view and a properly dark mode.
• Highlight a few words or a whole paragraph. Highlights are saved in your own file.
• Delete a box or paragraph you don't want, and bring it back if you change your mind.

PRIVATE
• No account, no AI, no adverts, no tracking.
• It reads a page only when you press the button.
• We have no server to send your articles to.

GOOD TO KNOW
• It works offline once an article and its pictures are saved.
• It saves only what you can see, so a paywalled article may be partial. It tells you when it spots one.
• You can't save from a phone. You can read your files there if your folder syncs to it.
• Chrome may ask you to allow your folder again, for example after a restart. That's one click.
• Picture access is optional. Chrome calls it "read and change all your data on all websites". It's used only to download pictures in articles you save.
• Some pages are messy, so check anything you'd hate to lose.
• It's free.

Built by Coder Kuttappan.

**Pictures to upload (store/images):** store-icon-128.png, small-tile-440x280.png, marquee-1400x560.png (optional; `tiles.mjs` draws both), then screenshots 1 to 5 in order (5-files.jpg is a hand-taken picture of the saved folder; `shots.mjs` makes 1 to 4).

**Homepage URL:** https://coderkuttappan.com · **Support URL:** https://coderkuttappan.com/later-da/support.html

## Privacy tab

**Single purpose:** Save the web article the user is viewing as a file in a folder they choose, and let them read those saved files.

**activeTab:** When the user presses the button, the extension reads that one page to find the article. It has no access to pages where the button wasn't pressed.

**scripting:** Runs the code that copies the article from the page after the button is pressed, shows the small "Saved" card, and fetches the article's own pictures.

**offscreen:** Extracting an article needs to parse HTML, and writing files needs a document. A service worker can do neither, so a hidden extension page does both.

**unlimitedStorage:** Keeps a local copy of saved articles and pictures, so that a save can finish later if the folder isn't available. Pictures can exceed the normal limit.

**Host permissions (optional, https://*/* and http://*/*):** Not granted at install. An article's pictures are often hosted on a different domain from the article, and that can't be known in advance. If the user agrees, this is used only to download the pictures in articles they save. Saving text works without it, access can be granted for one article's picture sites instead, and it can be turned off in Settings.

**Remote code:** No, I am not using remote code. Everything is inside the package.

**Data use:** Tick **Website content**. It's handled on the user's device to save the article, and is never sent to the developer. Read the dashboard's own wording for the other boxes. The extension also stores the address of each saved article, so tick **Web history** if its description covers that. Then confirm the three statements about not selling data, not using it for unrelated purposes, and not using it for credit decisions. All three are true.

**Privacy policy address:** https://coderkuttappan.com/later-da/privacy.html

## Distribution

**Visibility:** Public. **Price:** free. **Regions:** all.

## Note to the reviewer (if there's a box for it)

To test: open any news article and press the toolbar button. The first time, choose a folder. Press the button on a blank tab to open the reader. No account is needed.
