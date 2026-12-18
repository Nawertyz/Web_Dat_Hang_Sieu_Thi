/**
 * Accessible modal form for the back office, replacing chains of window.prompt().
 * adminForm({ title, submitLabel, fields, onSubmit }) shows labelled inputs with validation;
 * onSubmit(values) runs the API call, and its error message is shown inside the dialog so the
 * entered values are kept. Resolves true when saved, false when cancelled.
 */
(function () {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]);

  function fieldHtml(f, i) {
    const id = `af-${i}`;
    const req = f.required ? ' required aria-required="true"' : '';
    const hint = f.hint ? `<div class="af-hint" id="${id}-hint">${esc(f.hint)}</div>` : '';
    const described = f.hint ? ` aria-describedby="${id}-hint"` : '';
    let control;
    if (f.type === 'select') {
      control = `<select id="${id}" name="${f.name}"${req}${described}>${f.options.map((o) => `<option value="${esc(o.value)}"${String(o.value) === String(f.value ?? '') ? ' selected' : ''}>${esc(o.label)}</option>`).join('')}</select>`;
    } else if (f.type === 'textarea') {
      control = `<textarea id="${id}" name="${f.name}" rows="3"${req}${described} maxlength="${f.maxLength ?? 2000}">${esc(f.value ?? '')}</textarea>`;
    } else {
      const extra = f.type === 'number' ? ` min="${f.min ?? 0}" step="${f.step ?? 1}"` : '';
      control = `<input id="${id}" name="${f.name}" type="${f.type ?? 'text'}" value="${esc(f.value ?? '')}"${extra}${req}${described} autocomplete="${f.autocomplete ?? 'off'}"${f.maxLength ? ` maxlength="${f.maxLength}"` : ''}>`;
    }
    return `<div class="af-field"><label for="${id}">${esc(f.label)}${f.required ? ' <span aria-hidden="true">*</span>' : ''}</label>${control}${hint}</div>`;
  }

  window.adminForm = function ({ title, submitLabel = 'Lưu', fields, onSubmit }) {
    return new Promise((resolve) => {
      const previous = document.activeElement;
      const backdrop = document.createElement('div');
      backdrop.className = 'af-backdrop';
      backdrop.innerHTML = `<form class="af-dialog" role="dialog" aria-modal="true" aria-labelledby="af-title" novalidate>
        <h2 id="af-title">${esc(title)}</h2>
        <div class="af-body">${fields.map(fieldHtml).join('')}</div>
        <div class="af-error" role="alert" hidden></div>
        <div class="af-actions"><button type="button" class="af-cancel">Hủy</button><button type="submit" class="af-submit">${esc(submitLabel)}</button></div>
      </form>`;
      document.body.appendChild(backdrop);
      const form = backdrop.querySelector('form');
      const error = backdrop.querySelector('.af-error');
      const submit = backdrop.querySelector('.af-submit');
      const close = (result) => { backdrop.remove(); document.removeEventListener('keydown', onKey); previous?.focus?.(); resolve(result); };
      const onKey = (e) => { if (e.key === 'Escape') close(false); };
      document.addEventListener('keydown', onKey);
      backdrop.querySelector('.af-cancel').addEventListener('click', () => close(false));
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        error.hidden = true;
        if (!form.checkValidity()) {
          const bad = form.querySelector(':invalid');
          error.textContent = `Vui lòng kiểm tra trường "${bad?.closest('.af-field')?.querySelector('label')?.textContent.replace('*', '').trim()}".`;
          error.hidden = false;
          bad?.focus();
          return;
        }
        const values = Object.fromEntries(fields.map((f) => {
          const raw = form.elements[f.name].value;
          return [f.name, f.type === 'number' ? Number(raw) : raw.trim()];
        }));
        submit.disabled = true;
        submit.textContent = 'Đang lưu…';
        try {
          await onSubmit(values);
          close(true);
        } catch (err) {
          error.textContent = err?.message || 'Không lưu được, vui lòng thử lại.';
          error.hidden = false;
          submit.disabled = false;
          submit.textContent = submitLabel;
        }
      });
      form.querySelector('input, select, textarea')?.focus();
    });
  };
})();
