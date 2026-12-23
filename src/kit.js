// Coder Kuttappan tool kit: theme, speech bubble, "How do I know?" panel.
// Load it in <head> without defer, so the theme is set before the page paints.
const THEME_KEY = 'kuttappan-theme';
const systemDark = matchMedia('(prefers-color-scheme: dark)');
document.documentElement.classList.toggle('dark', (localStorage.getItem(THEME_KEY) || (systemDark.matches ? 'dark' : 'light')) === 'dark');
systemDark.addEventListener('change', e => {
    if (!localStorage.getItem(THEME_KEY)) document.documentElement.classList.toggle('dark', e.matches);
});


// Makes Kuttappan say something. Lines take turns, so they don't repeat.
const turns = {};
function remark(lines, values = {}) {
    const key = lines[0];
    turns[key] = (turns[key] ?? -1) + 1;
    say(lines[turns[key] % lines.length].replace(/\{(\w+)\}/g, (_, k) => values[k]));
}
function say(text) {
    document.getElementById('remark').textContent = text;
    const bubble = document.querySelector('.bubble');
    bubble.classList.remove('pop');
    void bubble.offsetWidth; // restart the animation
    bubble.classList.add('pop');
}

document.addEventListener('DOMContentLoaded', () => {
    document.querySelector('.theme-toggle').addEventListener('click', () => {
        const dark = document.documentElement.classList.toggle('dark');
        localStorage.setItem(THEME_KEY, dark ? 'dark' : 'light');
    });
    const proof = document.getElementById('proof');
    document.getElementById('how').addEventListener('click', () => proof.showModal());
    proof.addEventListener('click', e => { if (e.target === proof || e.target.closest('[data-close]')) proof.close(); });
});
