/* Packet-by-packet entry stays in the vault; the existing chat and action-review
   services still own photo interpretation, scope checks and confirmed writes. */
window.HydroPipSeedScanner = {
  init({context, preparePhoto, scan}) {
    const trigger = document.querySelector('#proSeedPhotoScan');
    const box = document.createElement('section');
    box.className = 'seed-packet-scanner'; box.hidden = true;
    box.setAttribute('aria-label', 'Scan seed packets');
    box.innerHTML = '<h3>Add your seed packets</h3><p>Take a clear photo of one packet or a few readable labels. Check the details, save, then photograph the next ones.</p><div class="seed-scan-controls"><button type="button" class="btn primary" data-seed-camera>Take photo</button><button type="button" class="btn" data-seed-library>Choose photo</button><button type="button" class="btn" data-seed-done>Done</button></div><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" data-seed-camera-input hidden><input type="file" accept="image/jpeg,image/png,image/webp" data-seed-library-input hidden><p role="status" data-seed-status></p><button class="btn" type="button" data-seed-manual hidden>Add this packet by hand</button><img alt="Seed packet being reviewed" data-seed-preview hidden><div data-seed-review></div>';
    trigger.closest('.profile-actions').after(box);
    const status = box.querySelector('[data-seed-status]'), preview = box.querySelector('img');
    const review = box.querySelector('[data-seed-review]');
    const manual = box.querySelector('[data-seed-manual]');
    manual.onclick = () => {
      if (busy || !matches()) return;
      document.querySelector('#proSeedManual').click();
    };
    const camera = box.querySelector('[data-seed-camera-input]'), library = box.querySelector('[data-seed-library-input]');
    let scope, busy = false, proposalId, saved = 0, generation = 0;
    const key = () => {const c = context(); return c.memberId + ':' + c.projectId;};
    const matches = () => scope === key();
    function controls() {box.querySelectorAll('.seed-scan-controls button').forEach(b => b.disabled = busy);}
    function clear() {manual.hidden = true; review.replaceChildren(); preview.hidden = true; preview.removeAttribute('src'); camera.value = ''; library.value = ''; proposalId = null;}
    function start() {
      if (!context().memberId || !context().projectId) return;
      if (!matches()) {generation++; clear(); saved = 0; scope = key();}
      box.hidden = false; status.textContent = saved ? saved + ' packet(s) saved. Ready for the next photo.' : 'Ready for your first photo.';
      box.scrollIntoView({block:'nearest'});
    }
    function pick(input) {
      if (busy || !matches()) return;
      if (review.childElementCount && !window.confirm('Discard these unsaved packet details and take another photo?')) return;
      input.value = ''; input.click();
    }
    async function read(input) {
      const file = input.files && input.files[0]; if (!file || busy || !matches()) return;
      const started = ++generation; busy = true; controls(); clear(); status.textContent = 'Reading the packet labels…';
      try {
        const photo = await preparePhoto(file);
        if (started !== generation || !matches()) return;
        preview.src = photo.dataUrl; preview.hidden = false;
        const result = await scan(photo,started);
        if (started !== generation || !matches()) return;
        if (!review.childElementCount) {
          status.textContent = result?.message || 'No readable labels. Try a closer photo or add the packet by hand.';
          manual.hidden = false;
        }
      } catch (error) {
        if (started === generation && matches()) {status.textContent = error.message; manual.hidden = false;}
      }
      finally {if (started === generation) {busy = false; controls();}}
    }
    trigger.addEventListener('click', start);
    box.querySelector('[data-seed-camera]').onclick = () => pick(camera);
    box.querySelector('[data-seed-library]').onclick = () => pick(library);
    camera.onchange = () => read(camera); library.onchange = () => read(library);
    box.querySelector('[data-seed-done]').onclick = () => {
      if (review.childElementCount && !window.confirm('Leave without saving the packet details shown here?')) return;
      generation++; clear(); box.hidden = true;
    };
    return {
      accept(node, action, projectId, scanToken) {
        if (!busy || scanToken !== generation || !matches() || projectId !== context().projectId) return false;
        proposalId = action.proposalId; review.replaceChildren(node);
        status.textContent = 'Check the packet details below, then review and save.';
        return true;
      },
      saved(action) {
        if (!matches() || !proposalId || action?.proposalId !== proposalId) return false;
        saved += (action.items || []).reduce((n, item) => n + Number(item.packsOnHand || 0), 0);
        clear(); box.querySelector('[data-seed-camera]').textContent = 'Take next photo';
        status.textContent = saved + ' packet(s) saved. Move those packets aside and take the next photo.';
        return true;
      },
      reset() {generation++; busy = false; scope = null; clear(); box.hidden = true; controls();}
    };
  }
};
