import { useRef, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

type PinInputProps = {
  value: string;
  onChange: (value: string) => void;
  autoFocus?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  /** Number of boxes: 4 for the profile PIN, 6 for the Gmail OTP code. */
  length?: number;
};

/**
 * Pro code entry: large boxes that auto-advance on type, step back on
 * backspace, distribute a paste across the boxes, and can be
 * revealed/hidden with the eye toggle. Value stays a plain digit
 * string so all existing PIN/OTP logic is unchanged.
 */
export function PinInput({ value, onChange, autoFocus = false, disabled = false, ariaLabel = 'PIN', length = 4 }: PinInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const [show, setShow] = useState(false);
  const safe = value.replace(/\D/g, '').slice(0, length);
  const chars = Array.from({ length }, (_, i) => safe[i] || '');

  const focusBox = (index: number) => {
    const el = refs.current[index];
    if (el) {
      el.focus();
      el.select();
    }
  };

  const handleChange = (index: number, raw: string) => {
    if (raw === '') {
      onChange((safe.slice(0, index) + safe.slice(index + 1)).slice(0, length));
      return;
    }
    const digit = raw.replace(/\D/g, '').slice(-1);
    if (!digit) return;
    onChange((safe.slice(0, index) + digit + safe.slice(index + 1)).slice(0, length));
    if (index < length - 1) focusBox(index + 1);
  };

  const handleKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Backspace' && !chars[index] && index > 0) {
      event.preventDefault();
      onChange((safe.slice(0, index - 1) + safe.slice(index)).slice(0, length));
      focusBox(index - 1);
    } else if (event.key === 'ArrowLeft' && index > 0) {
      event.preventDefault();
      focusBox(index - 1);
    } else if (event.key === 'ArrowRight' && index < length - 1) {
      event.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const text = (event.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, length);
    if (!text) return;
    onChange(text);
    focusBox(Math.min(text.length, length - 1));
  };

  return (
    <div className="pin-input-row">
      <div className="pin-boxes" role="group" aria-label={ariaLabel}>
        {chars.map((ch, i) => (
          <input
            key={i}
            ref={(el) => { refs.current[i] = el; }}
            className={`pin-box${ch ? ' is-filled' : ''}`}
            type={show ? 'text' : 'password'}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            autoFocus={autoFocus && i === 0}
            disabled={disabled}
            value={ch}
            maxLength={2}
            aria-label={`${ariaLabel} digit ${i + 1} of ${length}`}
            onChange={(event) => handleChange(i, event.target.value)}
            onKeyDown={(event) => handleKeyDown(i, event)}
            onPaste={handlePaste}
            onFocus={(event) => event.target.select()}
          />
        ))}
      </div>
      <button
        type="button"
        className="pin-eye"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Hide code' : 'Show code'}
        title={show ? 'Hide code' : 'Show code'}
      >
        {show ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  );
}
