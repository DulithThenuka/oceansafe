(() => {
  const get = id => document.getElementById(id);
  const root = document.documentElement;
  const form = document.querySelector('form');
  const user = get('user'), pass = get('pass'), reveal = get('reveal');
  const systemDay = matchMedia('(prefers-color-scheme: light)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const key = 'oceansafe:login:display';
  let mode, paused = false;
  try {
    const settings = JSON.parse(localStorage.getItem(key) || '{}');
    if (['day', 'night'].includes(settings.mode)) mode = settings.mode;
    paused = settings.paused === true;
  } catch {}
  function label(button, text) {
    button.title = text;
    button.setAttribute('aria-label', text);
  }
  function render() {
    const day = mode ? mode === 'day' : systemDay.matches;
    root.classList.toggle('day', day);
    root.classList.toggle('paused', paused || reduced.matches);
    root.classList.toggle('moving', !paused && !reduced.matches);
    get('motion').hidden = reduced.matches;
    label(get('mode'), day ? 'Switch to night mode' : 'Switch to day mode');
    label(get('motion'), paused ? 'Play animation' : 'Pause animation');
    document.querySelector('meta[name="theme-color"]').content = day ? '#e6f4ef' : '#071911';
  }
  function save() {
    render();
    try { localStorage.setItem(key, JSON.stringify({mode, paused})); } catch {}
  }
  get('mode').onclick = () => {
    mode = root.classList.contains('day') ? 'night' : 'day';
    save();
  };
  get('motion').onclick = () => { paused = !paused; save(); };
  systemDay.addEventListener('change', render);
  reduced.addEventListener('change', render);
  render();
  document.querySelector('.tools').hidden = false;
  const time = document.querySelector('time');
  function clock() {
    time.textContent = new Date().toISOString().slice(11, 16) + ' UTC';
    time.hidden = false;
  }
  clock();
  setInterval(clock, 10000);

  function visible(show) {
    pass.type = show ? 'text' : 'password';
    label(reveal, show ? 'Hide password' : 'Show password');
  }
  reveal.hidden = false;
  reveal.onclick = () => visible(pass.type === 'password');
  document.addEventListener('visibilitychange', () => { if (document.hidden) visible(false); });
  function caps(event) {
    get('caps').textContent = event.getModifierState('CapsLock') ? 'Caps Lock is on.' : '';
  }
  pass.addEventListener('keydown', caps);
  pass.addEventListener('keyup', caps);
  pass.addEventListener('blur', () => { get('caps').textContent = ''; });
  function validate(input) {
    const missing = input === user ? !user.value.trim() : !pass.value;
    input.setAttribute('aria-invalid', String(missing));
    get(input.id + 'Error').hidden = !missing;
    return !missing;
  }
  for (const input of [user, pass]) {
    input.addEventListener('input', () => {
      if (input.hasAttribute('aria-invalid')) validate(input);
    });
  }
  const submit = form.querySelector('.submit');
  let pending = false, timer;
  function reset() {
    clearTimeout(timer);
    pending = false;
    visible(false);
    submit.removeAttribute('aria-disabled');
    submit.querySelector('span').textContent = 'Sign in';
    get('progress').textContent = '';
  }
  window.addEventListener('pageshow', reset);
  form.addEventListener('submit', event => {
    if (pending) { event.preventDefault(); return; }
    const validUser = validate(user), validPass = validate(pass);
    if (!validUser || !validPass) {
      event.preventDefault();
      (validUser ? pass : user).focus();
      return;
    }
    visible(false);
    pending = true;
    submit.setAttribute('aria-disabled','true');
    submit.querySelector('span').textContent = 'Signing in…';
    get('progress').textContent = 'Opening your workspace…';
    timer = setTimeout(() => {
      reset();
      get('progress').textContent = 'Still waiting for a response. Check your connection before trying again.';
    }, 15000);
  });
  form.noValidate = true;
  const alert = form.querySelector('[role=alert]');
  if (alert) { alert.tabIndex = -1; alert.focus(); }
})();
