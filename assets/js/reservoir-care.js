window.HydroPipReservoirCare = {
  init({scope, save, reload, openCare}) {
    const form = document.querySelector('#reservoirCareForm');
    const entry = document.querySelector('#reservoirCareEntry');
    const status = document.querySelector('#reservoirCareStatus');
    const summary = document.querySelector('#reservoirCareState');
    const fields = form.elements;
    const saving = new Set();
    const cache = new Map();
    const key = () => 'pip-reservoir:' + JSON.stringify(scope());
    const today = () => {
      const date = new Date();
      return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-');
    };
    function read(k) {
      try { return JSON.parse(sessionStorage.getItem(k)) || cache.get(k); }
      catch { return cache.get(k); }
    }
    function write(k, draft) {
      if (draft) cache.set(k, draft); else cache.delete(k);
      try { if (draft) sessionStorage.setItem(k, JSON.stringify(draft)); else sessionStorage.removeItem(k); } catch {}
    }
    function draft() {
      const values = Object.fromEntries(new FormData(form));
      const previous = read(key());
      const saved = {values, id:previous?.id || crypto.randomUUID()};
      write(key(), saved);
      return saved;
    }
    function busy() {
      for (const control of fields) control.disabled = saving.has(key());
    }
    function switchGrow() {
      form.reset();
      fields.date.max = today();
      fields.date.value = today();
      const saved = read(key());
      if (saved) for (const [name,value] of Object.entries(saved.values)) fields[name].value = value;
      entry.open = Boolean(saved);
      summary.textContent = 'Loading your reservoir record…';
      status.textContent = saved ? 'Your unfinished entry is here.' : '';
      busy();
    }
    function refresh(batch) {
      summary.textContent = 'Water level: ' + (batch.currentTankLevel || 'not recorded') + ' · Last refill: ' + (batch.lastRefillDate || 'not recorded') + (batch.expectedRefillWindow ? ' · Expected refill: ' + batch.expectedRefillWindow : '');
    }
    document.querySelector('#todayLogFill').addEventListener('click', () => {
      openCare(); entry.open = true; fields.kind.focus();
    });
    form.addEventListener('input', draft);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const k = key(), project = scope()[1];
      if (!project || saving.has(k) || !form.reportValidity()) return;
      const {values, id} = draft();
      const fill = values.kind === 'fill';
      const reading = {takenAt:values.date, currentTankLevel:values.level,
        note:(fill ? 'Reservoir refilled.' : 'Reservoir level checked.') + (values.note ? ' ' + values.note.trim() : '')};
      if (fill) reading.actualRefillDate = values.date;
      saving.add(k); busy(); status.textContent = 'Saving…';
      try {
        await save(project, {reading, idempotencyKey:id});
        write(k, null);
        if (k !== key()) return;
        form.reset(); fields.date.value = today(); entry.open = false;
        status.textContent = fill ? 'Refill saved in Grow Journal.' : 'Water check saved in Grow Journal.';
        await reload();
      } catch(error) {
        if (k === key()) status.textContent = 'Could not confirm the save. Your entry is here to retry. ' + error.message;
      } finally { saving.delete(k); busy(); }
    });
    switchGrow();
    return {switchGrow,refresh};
  }
};
