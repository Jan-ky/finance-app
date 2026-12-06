import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

// Native <dialog>: it traps focus, closes on Esc and returns focus to the opener by itself.
export function Modal({ open, onClose, title, wide, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (open && !d.open) {
      d.showModal();
      // showModal focuses the close button; the first field is where typing should start.
      // Not on a touch screen: there the keyboard would jump up and hide half the form.
      if (window.matchMedia('(pointer: fine)').matches) d.querySelector('.dlg-in input:not([type=hidden]):not(:disabled), .dlg-in textarea')?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={`dlg${wide ? ' wide' : ''}`}
      aria-labelledby={titleId}
      onClose={onClose}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
    >
      {open && (
        <div className="dlg-in">
          <div className="dlg-h">
            <h2 id={titleId}>{title}</h2>
            <button type="button" className="ib" onClick={onClose} aria-label="Закрыть">
              <X className="i" aria-hidden="true" />
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

export function Confirm({ open, title, text, yes = 'Удалить', onYes, onNo }) {
  return (
    <Modal open={open} onClose={onNo} title={title}>
      <p className="dlg-t">{text}</p>
      <div className="btns end">
        <button type="button" className="btn" onClick={onNo}>Отмена</button>
        <button type="button" className="btn pri danger" onClick={onYes}>{yes}</button>
      </div>
    </Modal>
  );
}

export function Field({ id, label, error, hint, children }) {
  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? <small className="err" id={`${id}-err`}>{error}</small> : hint ? <small className="hint">{hint}</small> : null}
    </div>
  );
}

// What stands where a list has nothing yet: one line of why, one action.
export function Empty({ icon: Icon, title, text, action }) {
  return (
    <div className="empty">
      {Icon && <span className="si"><Icon className="i" aria-hidden="true" /></span>}
      <b>{title}</b>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Toast({ text, onClose }) {
  if (!text) return null;
  return (
    <div className="toast" role="alert">
      <span>{text}</span>
      <button type="button" className="ib" onClick={onClose} aria-label="Скрыть сообщение">
        <X className="i" aria-hidden="true" />
      </button>
    </div>
  );
}
