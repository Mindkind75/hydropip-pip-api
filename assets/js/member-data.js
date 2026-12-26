// Only send the member identifier after a confirmed server deletion.
// Each tab has its own sessionStorage, including tabs showing another member.
(function () {
  const signal = 'hydropip:member-data-cleared';
  const handlers = [];
  let channel;
  try { channel = new BroadcastChannel(signal); } catch {}

  function tokenOwner(token) {
    try {
      const parts = token.split('.');
      return JSON.parse(atob(parts[parts.length === 2 ? 0 : 1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
    } catch { return null; }
  }

  function belongsTo(key, member) {
    const encoded = encodeURIComponent(member);
    const draft = key.match(/^hydropip:(?:note|seed|garden)Draft:(.+)$/);
    if (draft) {
      try { return JSON.parse(draft[1])[0] === member; } catch { return false; }
    }
    // The original conversation format concatenates two IDs with underscores.
    if (key.startsWith('hydropipPipConversation_')) {
      const split = key.lastIndexOf('_proj_');
      return split > 0 && key.slice(0, split) === 'hydropipPipConversation_' + member;
    }
    return key === 'hydropipPipProjects_' + member ||
      key === 'hydropipProTab:' + member ||
      key.startsWith('hydropipProfileDraft:' + encoded + ':') ||
      key.startsWith('hydropipNutrientDraftV1:' + encoded + ':') ||
      key === 'hydropipBuildSyncV3:' + encoded ||
      key.startsWith('hydropipBuildSyncV3:' + encoded + ':grow:') ||
      key === 'hydropipBuildCompletionCelebratedV2:' + member ||
      key.startsWith('hydropipBuildCompletionCelebratedV2:' + member + ':grow:') ||
      key.startsWith('hydropipMemberSessionSeen_' + member + '_');
  }

  function clear(member) {
    if (typeof member !== 'string' || !member) return;
    let active = false, incomplete = false;
    for (const handler of handlers) {
      try { if (handler(member, belongsTo)) active = true; } catch { incomplete = true; }
    }
    for (const type of ['localStorage', 'sessionStorage']) {
      try {
        const store = window[type];
        for (const key of Object.keys(store)) {
          if (belongsTo(key, member) ||
              (key === 'hydropipToolSession' && tokenOwner(store.getItem(key)) === member)) {
            store.removeItem(key);
          }
        }
      } catch { incomplete = true; }
    }
    if (!active) return;
    // Unload the workspace, including form controls, outstanding callbacks and chat state.
    const destination = '/pip-cleared.html' + (incomplete ? '?storage=unavailable' : '');
    const message = document.createElement('p');
    message.textContent = 'Your saved Pip data has been deleted. Your Wix account and subscription are unchanged.' +
      (incomplete ? ' Browser storage was unavailable. Clear site data on this device.' : '');
    document.body.replaceChildren(message);
    const leave = () => location.replace(destination);
    if (navigator.onLine) leave();
    else window.addEventListener('online', leave, {once: true});
  }

  window.addEventListener('storage', event => {
    if (event.key === signal && event.newValue) clear(event.newValue);
  });
  if (channel) channel.onmessage = event => clear(event.data);
  window.HydroPipMemberData = {
    onDelete(handler) { handlers.push(handler); },
    deleted(member) {
      try {
        localStorage.setItem(signal, member);
        localStorage.removeItem(signal);
      } catch { channel?.postMessage(member); }
      clear(member);
    }
  };
})();
