import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import './Dropdown.css';

export interface DropdownOption {
  value: string;
  label: string;
  kind?: 'default' | 'action';
}

interface DropdownProps {
  value: string;
  options: DropdownOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  className?: string;
  menuLabel?: string;
  align?: 'start' | 'end';
  leadingIcon?: ReactNode;
  disabled?: boolean;
  title?: string;
}

interface Anchor {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
}

interface MenuPosition {
  left: number;
  top: number;
}

const VIEWPORT_MARGIN = 8;
const MENU_GAP = 6;

function ChevronIcon() {
  return (
    <svg
      className="dropdown-trigger__chevron"
      viewBox="0 0 12 12"
      width="10"
      height="10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M2.5 4.25 6 7.75l3.5-3.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      className="dropdown-option__check"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m3.2 8.3 3.1 3.1 6.5-6.8" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg
      className="dropdown-option__plus"
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d="M8 3.2v9.6M3.2 8h9.6" />
    </svg>
  );
}

/**
 * Custom accessible dropdown that renders its menu in a portal, so it is never
 * clipped by virtualized cards or scroll containers and can use the brand style
 * instead of the browser's native select popup.
 */
export function Dropdown({
  value,
  options,
  onChange,
  ariaLabel,
  className,
  menuLabel,
  align = 'start',
  leadingIcon,
  disabled = false,
  title,
}: DropdownProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [position, setPosition] = useState<MenuPosition | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId().replace(/:/g, '');

  const selectedIndex = options.findIndex((option) => option.value === value);
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : options[0];

  const closeMenu = useCallback(() => {
    setOpen(false);
    setPosition(null);
  }, []);

  const openMenu = useCallback(() => {
    if (disabled || !triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    setAnchor({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width });
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : 0);
    setPosition(null);
    setOpen(true);
  }, [disabled, selectedIndex]);

  const choose = useCallback(
    (option: DropdownOption) => {
      closeMenu();
      triggerRef.current?.focus();
      if (option.kind !== 'action' && option.value === value) return;
      onChange(option.value);
    },
    [closeMenu, onChange, value],
  );

  // Measure the portal menu once it is mounted, then place it below the trigger
  // or flip above when there is not enough viewport space.
  useLayoutEffect(() => {
    if (!open || !anchor || !menuRef.current) return;
    const menu = menuRef.current.getBoundingClientRect();
    const width = Math.max(menu.width, anchor.width);
    const rawLeft = align === 'end' ? anchor.right - width : anchor.left;
    const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
    const left = Math.min(Math.max(VIEWPORT_MARGIN, rawLeft), maxLeft);

    const belowTop = anchor.bottom + MENU_GAP;
    const aboveTop = anchor.top - MENU_GAP - menu.height;
    const fitsBelow = belowTop + menu.height <= window.innerHeight - VIEWPORT_MARGIN;
    const fitsAbove = aboveTop >= VIEWPORT_MARGIN;
    let top: number;
    if (fitsBelow) top = belowTop;
    else if (fitsAbove) top = aboveTop;
    else top = Math.max(VIEWPORT_MARGIN, window.innerHeight - menu.height - VIEWPORT_MARGIN);

    setPosition((previous) =>
      previous && previous.left === left && previous.top === top ? previous : { left, top },
    );
  }, [open, anchor, align, options.length]);

  useEffect(() => {
    if (!open || !menuRef.current) return;
    const active = menuRef.current.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`);
    active?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    };
    const onFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    };
    const onScroll = (event: Event) => {
      const target = event.target as Node | null;
      if (target && menuRef.current?.contains(target)) return;
      // A long post can scroll the trigger into view just before the click.
      // Ignore a queued scroll event if the menu still lines up with it.
      const rect = triggerRef.current?.getBoundingClientRect();
      if (rect && anchor && rect.top === anchor.top && rect.left === anchor.left) return;
      closeMenu();
    };
    const onResize = () => closeMenu();

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('focusin', onFocusIn);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open, anchor, closeMenu]);

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    const lastIndex = options.length - 1;
    if (!open) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp' || event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openMenu();
      }
      return;
    }
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((index) => (index >= lastIndex ? 0 : index + 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((index) => (index <= 0 ? lastIndex : index - 1));
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(lastIndex);
        break;
      case 'Enter':
      case ' ': {
        event.preventDefault();
        const option = options[activeIndex];
        if (option) choose(option);
        break;
      }
      case 'Escape':
        event.preventDefault();
        closeMenu();
        break;
      case 'Tab':
        closeMenu();
        break;
      default:
        break;
    }
  };

  const menuStyle: CSSProperties = {
    left: position?.left ?? anchor?.left ?? 0,
    top: position?.top ?? (anchor ? anchor.bottom + MENU_GAP : 0),
    minWidth: anchor?.width,
    visibility: position ? 'visible' : 'hidden',
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={`dropdown-trigger${className ? ` ${className}` : ''}`}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${menuId}-menu` : undefined}
        aria-activedescendant={open ? `${menuId}-opt-${activeIndex}` : undefined}
        disabled={disabled}
        title={title}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={handleKeyDown}
      >
        {leadingIcon && <span className="dropdown-trigger__icon">{leadingIcon}</span>}
        <span className="dropdown-trigger__label">{selectedOption?.label ?? ''}</span>
        <ChevronIcon />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={`${menuId}-menu`}
            className="dropdown-menu"
            role="listbox"
            aria-label={menuLabel ? undefined : ariaLabel}
            aria-labelledby={menuLabel ? `${menuId}-label` : undefined}
            style={menuStyle}
          >
            {menuLabel && (
              <div id={`${menuId}-label`} className="dropdown-menu__label">
                {menuLabel}
              </div>
            )}
            {options.map((option, index) => {
              const selected = option.kind !== 'action' && option.value === value;
              const active = index === activeIndex;
              const isAction = option.kind === 'action';
              const showDivider = isAction && index > 0;
              return (
                <div key={option.value}>
                  {showDivider && <div className="dropdown-divider" role="separator" />}
                  <button
                    id={`${menuId}-opt-${index}`}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    tabIndex={-1}
                    data-index={index}
                    className={`dropdown-option${selected ? ' is-selected' : ''}${active ? ' is-active' : ''}${isAction ? ' dropdown-option--action' : ''}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => choose(option)}
                  >
                    {isAction ? <PlusIcon /> : <CheckIcon />}
                    <span className="dropdown-option__label">{option.label}</span>
                  </button>
                </div>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
