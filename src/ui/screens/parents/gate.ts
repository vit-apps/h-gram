/** parent-gate: a small arithmetic check before the parents' area. */
import { HE_PARENT as T } from '../../../i18n/he-parent';
import { checkGateAnswer, createGateQuestion, pushDigit } from './gate-logic';
import { h, parentScreen } from './parent-dom';

export const gateScreen = parentScreen(({ el, ctx, onCleanup }) => {
  let q = createGateQuestion(ctx.rng);
  let typed = '';

  const question = h('div', { class: 'pa-gate-q', dir: 'ltr', 'data-testid': 'gate-question' });
  const display = h('div', { class: 'pa-gate-display', dir: 'ltr', 'data-testid': 'gate-display', role: 'status', 'aria-label': T.gate.answerLabel });
  const msg = h('p', { class: 'pa-gate-msg', role: 'alert', 'data-testid': 'gate-msg' });
  const card = h('div', { class: 'pa-panel pa-gate-card' });

  const paint = () => {
    question.textContent = `${q.a} + ${q.b} + ${q.c} = ?`;
    display.textContent = typed || ' ';
    display.classList.toggle('is-empty', !typed);
  };

  const press = (d: string) => {
    ctx.audio.sfx('key');
    typed = pushDigit(typed, d);
    paint();
  };
  const back = () => {
    ctx.audio.sfx('tap');
    typed = typed.slice(0, -1);
    paint();
  };
  const submit = () => {
    if (checkGateAnswer(q, typed)) {
      ctx.audio.sfx('unlock');
      void ctx.router.go('parent-home');
      return;
    }
    ctx.audio.sfx('wrong');
    msg.textContent = T.gate.wrong;
    card.classList.remove('is-shake');
    void card.offsetWidth; // restart the animation
    card.classList.add('is-shake');
    q = createGateQuestion(ctx.rng);
    typed = '';
    paint();
  };

  const key = (label: string, onClick: () => void, testid: string, extra = '', aria?: string) =>
    h('button', { class: `pa-key ${extra}`, type: 'button', 'data-testid': testid, 'aria-label': aria, onclick: onClick }, label);

  const pad = h('div', { class: 'pa-numpad', dir: 'ltr' },
    ...['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => key(d, () => press(d), `gate-key-${d}`)),
    key('⌫', back, 'gate-back', 'pa-key-alt', T.gate.backspace),
    key('0', () => press('0'), 'gate-key-0'),
    key('✔', submit, 'gate-submit', 'pa-key-ok', T.gate.submit),
  );

  card.append(
    h('h1', { class: 'pa-title pa-gate-title' }, T.gate.title),
    h('p', { class: 'pa-text pa-center' }, T.gate.lead),
    question, display, msg, pad,
  );
  el.append(
    h('div', { class: 'pa-gate' },
      card,
      h('button', { class: 'pa-btn pa-gate-exit', type: 'button', 'data-testid': 'gate-exit', onclick: () => void ctx.router.go('world') }, T.gate.back),
    ),
  );

  const onKey = (ev: KeyboardEvent) => {
    if (/^[0-9]$/.test(ev.key)) press(ev.key);
    else if (ev.key === 'Backspace') back();
    else if (ev.key === 'Enter') submit();
  };
  window.addEventListener('keydown', onKey);
  onCleanup(() => window.removeEventListener('keydown', onKey));
  paint();
});
