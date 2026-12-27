const S = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const ICON = {
  tour: S('<path d="M4 18l5-9 5 6 6-11"/><circle cx="9" cy="9" r="1.6"/><circle cx="14" cy="15" r="1.6"/>'),
  index: S('<path d="M4 7h16M4 12h16M4 17h10"/>'),
  history: S('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.4l3.6 2.1"/>'),
  present: S('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'),
  camera: S(
    '<rect x="3.5" y="7" width="17" height="12" rx="1.5"/><path d="M9 7l1.4-2.5h3.2L15 7"/><circle cx="12" cy="13" r="3.4"/>',
  ),
  view: S('<path d="M12 3.5l7.5 4.2v8.6L12 20.5l-7.5-4.2V7.7z"/><path d="M4.5 7.7L12 12l7.5-4.3M12 12v8.5"/>'),
  data: S('<path d="M12 4v11M7.5 11L12 15.5 16.5 11M4.5 19.5h15"/>'),
  more: S('<circle cx="5.5" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="18.5" cy="12" r=".9"/>'),
  close: S('<path d="M6 6l12 12M18 6L6 18"/>'),
  fold: S('<path d="M9 5l7 7-7 7"/>'),
  play: S('<path d="M8 5.5v13l11-6.5z"/>'),
  pause: S('<path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/>'),
  step: S('<path d="M5 5.5v13l9-6.5zM16 5.5h3v13h-3z"/>'),
  back: S('<path d="M19 5.5v13l-9-6.5zM5 5.5h3v13H5z"/>'),
  reset: S('<path d="M12 5a7 7 0 1 1-6.6 4.7l1.9.7A5 5 0 1 0 12 7v3L7.5 6 12 2z"/>'),
};
/** Glyphs for what a drawn particle stands for: filled, ringed, dotted, dashed. */
export const KIND = {
  molecule: '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="#eef4fa"/></svg>',
  simulator:
    '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="3.4" fill="#eef4fa"/><circle cx="11" cy="11" r="8.6" fill="none" stroke="#eef4fa" stroke-width="1.3"/></svg>',
  dot: '<svg viewBox="0 0 22 22" aria-hidden="true"><g fill="#eef4fa"><circle cx="11" cy="4" r="1.5"/><circle cx="17" cy="7.5" r="1.5"/><circle cx="17" cy="14.5" r="1.5"/><circle cx="11" cy="18" r="1.5"/><circle cx="5" cy="14.5" r="1.5"/><circle cx="5" cy="7.5" r="1.5"/><circle cx="11" cy="11" r="1.5"/></g></svg>',
  illustration:
    '<svg viewBox="0 0 22 22" aria-hidden="true"><circle cx="11" cy="11" r="7.6" fill="none" stroke="#eef4fa" stroke-width="1.4" stroke-dasharray="3 3"/></svg>',
  room: '<svg viewBox="0 0 22 22" aria-hidden="true"><path d="M4 9l7-5 7 5v9H4z" fill="none" stroke="#eef4fa" stroke-width="1.4"/></svg>',
};
