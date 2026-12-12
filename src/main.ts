import './font/font.css';
import './ui/styles.css';
import { boot } from './app/boot';
import { HE_APP } from './i18n/he';

boot().catch((e) => {
  console.error(e);
  const el = document.getElementById('boot');
  if (el) el.textContent = HE_APP.bootError;
});
