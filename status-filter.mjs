export function enhanceStatusFilter(statusSelect) {
  const trigger = document.getElementById('status-trigger');
  const value = document.getElementById('status-value');
  const menu = document.getElementById('status-menu');
  if (typeof menu.showPopover !== 'function') return () => {};

  const options = Array.from(statusSelect.options, (_, index) => {
    const option = document.createElement('div');
    option.id = `status-option-${index}`;
    option.className = 'status-option';
    option.setAttribute('role', 'option');
    option.append(document.createElement('span'));
    menu.append(option);
    return option;
  });
  let active = -1;
  let search = '';
  let lastKey = 0;
  const isOpen = () => menu.matches(':popover-open');

  function sync() {
    const label = statusSelect.getAttribute('aria-label');
    value.textContent = statusSelect.selectedOptions[0]?.label ?? '';
    trigger.setAttribute('aria-label', `${label}: ${value.textContent}`);
    trigger.toggleAttribute('data-filtered', Boolean(statusSelect.value));
    menu.setAttribute('aria-label', label);
    options.forEach((option, index) => {
      const label = statusSelect.options[index].label;
      if (option.firstElementChild.textContent !== label) option.firstElementChild.textContent = label;
      option.setAttribute('aria-selected', String(index === statusSelect.selectedIndex));
    });
  }

  function setActive(index, scroll = true) {
    options[active]?.classList.remove('is-active');
    active = index;
    const option = options[active];
    option.classList.add('is-active');
    trigger.setAttribute('aria-activedescendant', option.id);
    if (scroll) {
      const row = option.getBoundingClientRect();
      const frame = menu.getBoundingClientRect();
      if (row.top < frame.top + 7) menu.scrollTop += row.top - frame.top - 7;
      else if (row.bottom > frame.bottom - 7) menu.scrollTop += row.bottom - frame.bottom + 7;
    }
  }

  function positionMenu() {
    if (!isOpen()) return;
    const anchor = trigger.getBoundingClientRect();
    const {clientWidth, clientHeight} = document.documentElement;
    const gutter = 12;
    const gap = 6;
    const optionHeight = options[0].offsetHeight;
    const insets = menu.offsetHeight - menu.clientHeight + 12;
    const maxHeight = 8 * optionHeight + insets;
    if (anchor.bottom <= 0 || anchor.top >= clientHeight) {
      menu.hidePopover();
      return;
    }
    const below = clientHeight - anchor.bottom - gap - gutter;
    const above = anchor.top - gap - gutter;
    const opensAbove = below < maxHeight && above > below;
    const available = Math.min(maxHeight, opensAbove ? above : below);
    const visibleRows = Math.floor((available - insets) / optionHeight);
    menu.style.maxHeight = `${visibleRows > 0 ? visibleRows * optionHeight + insets : available}px`;
    menu.style.left = `${Math.max(gutter, Math.min(anchor.right - menu.offsetWidth, clientWidth - menu.offsetWidth - gutter))}px`;
    menu.style.top = opensAbove ? '' : `${anchor.bottom + gap}px`;
    menu.style.bottom = opensAbove ? `${clientHeight - anchor.top + gap}px` : '';
  }

  function choose(index) {
    const changed = statusSelect.selectedIndex !== index;
    statusSelect.selectedIndex = index;
    menu.hidePopover();
    trigger.focus({preventScroll: true});
    if (changed) statusSelect.dispatchEvent(new Event('change', {bubbles: true}));
  }

  trigger.addEventListener('click', () => trigger.focus({preventScroll: true}));
  menu.addEventListener('beforetoggle', (event) => {
    const opening = event.newState === 'open';
    trigger.setAttribute('aria-expanded', String(opening));
    if (opening) {
      requestAnimationFrame(() => {
        positionMenu();
        if (!isOpen() || active >= 0) return;
        const selected = Math.max(0, statusSelect.selectedIndex);
        menu.scrollTop = Math.max(0, options[selected].offsetTop - 3 * options[0].offsetHeight - 6);
        setActive(selected);
      });
      return;
    }
    trigger.removeAttribute('aria-activedescendant');
    options[active]?.classList.remove('is-active');
    active = -1;
    search = '';
  });
  menu.addEventListener('click', (event) => {
    const index = options.indexOf(event.target.closest('.status-option'));
    if (index !== -1) choose(index);
  });
  menu.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return;
    const index = options.indexOf(event.target.closest('.status-option'));
    if (index !== -1 && index !== active) setActive(index, false);
  });
  trigger.addEventListener('keydown', (event) => {
    const {key} = event;
    if (key === 'Tab' && isOpen()) {
      menu.hidePopover();
      return;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      if (!isOpen()) trigger.click();
      else setActive(Math.max(0, Math.min(options.length - 1, active + (key === 'ArrowDown' ? 1 : -1))));
    } else if (isOpen() && (key === 'Home' || key === 'End')) {
      setActive(key === 'Home' ? 0 : options.length - 1);
    } else if (isOpen() && (key === 'Enter' || key === ' ')) {
      choose(active < 0 ? statusSelect.selectedIndex : active);
    } else if (isOpen() && key === 'Escape') {
      menu.hidePopover();
    } else if (key.length === 1 && key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.isComposing) {
      if (!isOpen()) trigger.click();
      const now = performance.now();
      search = (now - lastKey < 650 ? search : '') + key.toLocaleLowerCase();
      lastKey = now;
      const match = options.findIndex((option) => option.textContent.toLocaleLowerCase().startsWith(search));
      if (match !== -1) queueMicrotask(() => { if (isOpen()) setActive(match); });
    } else {
      return;
    }
    event.preventDefault();
  });

  window.addEventListener('scroll', positionMenu, {passive: true});
  window.addEventListener('resize', positionMenu);
  new ResizeObserver(positionMenu).observe(document.body);
  statusSelect.addEventListener('change', sync);
  sync();
  statusSelect.parentElement.hidden = true;
  trigger.hidden = false;
  return sync;
}
