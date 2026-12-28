// Runs the game rules from public/index.html on the server, without a screen.
// There is one copy of the rules, so the server and the page can never disagree.
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const code = html.slice(html.lastIndexOf('\n<script>\n') + 10, html.lastIndexOf('</script>'));

const px = (w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h * 4)), width: w, height: h });
const ctx = () => new Proxy({}, {
  get: (t, k) => k in t ? t[k] : k === 'getImageData' ? (x, y, w, h) => px(w, h) : k === 'createImageData' ? px
    : /Gradient$/.test(k) ? () => ({ addColorStop() {} }) : () => {},
  set: (t, k, v) => { t[k] = v; return true; }
});
const el = () => {
  const c = ctx();
  const base = { style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, width: 1, height: 1,
    children: [], getContext: () => c, append() {}, setAttribute() {}, addEventListener() {}, querySelector: () => el(), querySelectorAll: () => [] };
  return new Proxy(base, { get: (t, k) => k in t ? t[k] : k === 'firstChild' || k === 'lastChild' ? (t[k] = el()) : undefined, set: (t, k, v) => { t[k] = v; return true; } });
};
const win = { SERVER: true };
const doc = { getElementById: el, createElement: el, querySelectorAll: () => [], addEventListener() {}, body: el(), hidden: false };
new Function('window', 'document', 'matchMedia', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'addEventListener', 'requestAnimationFrame', 'localStorage', 'sessionStorage', 'location', code)(
  win, doc, () => ({ matches: false }), 800, 400, 1, () => {}, () => {}, { getItem: () => null, setItem() {} }, { getItem: () => null, setItem() {} }, { hash: '' });
module.exports = win.SIM;
