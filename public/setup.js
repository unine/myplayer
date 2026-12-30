// First-run setup: Google key, then the shared music folder.

const $ = (id) => document.getElementById(id);
const CHECK_EVERY = 5000;

async function api(method, path, body) {
  const response = await fetch(`/api/setup${path}`, { method, body }).catch(() => null);
  const data = (await response?.json().catch(() => null)) ?? {};
  if (response?.ok) return data;
  throw Object.assign(new Error(data.error ?? 'Could not reach your player. Check your connection.'), { status: response?.status, code: data.code });
}

export function createSetup({ onDone, onSignedOut }) {
  let timer;
  let visit = 0; // goes up whenever the screen changes, so late answers are ignored

  function show(name) {
    visit++;
    clearTimeout(timer);
    for (const section of ['key', 'folder', 'done']) $(`setup-${section}`).hidden = section !== name;
    scrollTo(0, 0);
    $(`setup-${name}`).querySelector('h1').focus({ preventScroll: true });
  }

  function failed(error, target) {
    if (error.status === 401) onSignedOut();
    else target.textContent = error.message;
  }

  function showFolderStep(email) {
    $('helper-email').textContent = email;
    $('shared-folders').replaceChildren();
    $('folder-status').textContent = 'Waiting for your folder…';
    $('drive-off').hidden = true;
    show('folder');
    checkFolders();
  }

  async function checkFolders() {
    const started = visit;
    try {
      const { folders } = await api('GET', '/folders');
      if (started !== visit) return;
      $('drive-off').hidden = true;
      $('folder-status').textContent = folders.length ? 'Tap your music folder to finish.' : 'Waiting for your folder…';
      const shown = [...$('shared-folders').children].map((button) => button.dataset.id).join();
      if (shown !== folders.map(({ id }) => id).join()) {
        $('shared-folders').replaceChildren(...folders.map(({ id, name }) => {
          const button = document.createElement('button');
          Object.assign(button, { type: 'button', className: 'primary', textContent: name });
          button.dataset.id = id;
          button.addEventListener('click', () => choose(id));
          return button;
        }));
      }
    } catch (error) {
      if (started !== visit) return;
      failed(error, $('folder-status'));
      $('drive-off').hidden = error.code !== 'drive_off';
    }
    if (started === visit) timer = setTimeout(checkFolders, CHECK_EVERY);
  }

  async function choose(folder) {
    visit++;
    clearTimeout(timer);
    const started = visit;
    const buttons = $('setup-folder').querySelectorAll('button');
    for (const button of buttons) button.disabled = true;
    $('folder-status').textContent = 'Looking for songs…';
    try {
      const { songs } = await api('PUT', '/folder', JSON.stringify({ folder }));
      if (started !== visit) return;
      $('setup-songs').textContent = `Found ${songs} ${songs === 1 ? 'song' : 'songs'}.`;
      show('done');
    } catch (error) {
      if (started !== visit) return;
      failed(error, $('folder-status'));
      timer = setTimeout(checkFolders, CHECK_EVERY * 2); // leave time to read the message
    } finally {
      for (const button of buttons) button.disabled = false;
    }
  }

  $('key-file').addEventListener('change', async () => {
    const [file] = $('key-file').files;
    if (!file) return;
    $('key-error').textContent = '';
    $('key-label').classList.add('busy');
    try {
      const { email } = await api('PUT', '/key', await file.text());
      showFolderStep(email);
    } catch (error) {
      failed(error, $('key-error'));
    } finally {
      $('key-file').value = ''; // so the same file can be chosen again
      $('key-label').classList.remove('busy');
    }
  });
  $('copy-email').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText($('helper-email').textContent);
      $('copy-email').textContent = 'Copied';
      setTimeout(() => { $('copy-email').textContent = 'Copy'; }, 2000);
    } catch {
      getSelection().selectAllChildren($('helper-email'));
    }
  });
  $('folder-form').addEventListener('submit', (event) => {
    event.preventDefault();
    choose($('folder-link').value.trim());
  });
  $('other-key').addEventListener('click', () => show('key'));
  $('setup-cancel').addEventListener('click', () => { close(); onDone(); });
  $('setup-open').addEventListener('click', () => { close(); onDone(); });

  function close() {
    visit++;
    clearTimeout(timer);
  }

  return {
    close,
    async open({ canCancel = false } = {}) {
      $('setup-cancel').hidden = !canCancel;
      try {
        const { email } = await api('GET', '');
        if (email) showFolderStep(email);
        else show('key');
      } catch (error) {
        show('key');
        failed(error, $('key-error'));
      }
    },
  };
}
